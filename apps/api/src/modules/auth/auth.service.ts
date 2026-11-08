import { BadRequestException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import argon2 from 'argon2';
import type { AuthSession, AuthUser, TenantSummary } from '@wa-crm/shared-types';
import { permissionsForRole, type TenantRole } from '@wa-crm/shared-types';
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from '@wa-crm/validation';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EncryptionService } from '../../infrastructure/crypto/encryption.service';
import { TokenService } from '../../infrastructure/tokens/token.service';
import { MailService } from '../../infrastructure/mail/mail.service';
import { AuditService } from '../audit/audit.service';
import { ApiException } from '../../common/errors/api.exception';
import { env } from '../../config/env';

export interface SessionTokens {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresIn: number;
  sessionId: string;
}

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

const ARGON_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly tokens: TokenService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  async hashPassword(password: string): Promise<string> {
    return (await argon2.hash(password, ARGON_OPTIONS)) as string;
  }

  async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  async register(
    input: RegisterInput,
    meta: RequestMeta,
  ): Promise<{ session: AuthSession; refreshToken: string; refreshTokenExpiresIn: number }> {
    if (!env.ALLOW_REGISTRATION) {
      throw new ApiException(
        'REGISTRATION_DISABLED',
        'Self-service registration is disabled on this instance',
        403,
      );
    }

    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw ApiException.conflict('CONFLICT', 'An account with this email already exists');
    }

    const passwordHash = await this.hashPassword(input.password);
    const slug = await this.uniqueSlug(input.organizationName);

    const { user, tenant } = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: input.email,
          name: input.name,
          passwordHash,
          status: 'PENDING_VERIFICATION',
        },
      });
      const createdTenant = await tx.tenant.create({
        data: { name: input.organizationName, slug },
      });
      await tx.tenantMember.create({
        data: {
          tenantId: createdTenant.id,
          userId: createdUser.id,
          role: 'OWNER',
          status: 'ACTIVE',
          availability: 'ONLINE',
          joinedAt: new Date(),
        },
      });
      return { user: createdUser, tenant: createdTenant };
    });

    await this.issueEmailVerification(user.id, user.email, user.name);
    const tokens = await this.createSession(user.id, tenant.id, meta);
    const session = await this.buildSession(user.id, tenant.id, tokens);
    await this.audit.log({
      tenantId: tenant.id,
      actorId: user.id,
      action: 'auth.registered',
      entityType: 'Tenant',
      entityId: tenant.id,
      metadata: { slug: tenant.slug },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return {
      session,
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresIn: tokens.refreshTokenExpiresIn,
    };
  }

  async login(
    input: LoginInput,
    meta: RequestMeta,
  ): Promise<{ session: AuthSession; refreshToken: string; refreshTokenExpiresIn: number }> {
    const user = await this.prisma.user.findFirst({
      where: { email: input.email, deletedAt: null },
    });
    if (!user) {
      // Equalize timing between unknown accounts and wrong passwords.
      await argon2.hash('invalid-password-placeholder', ARGON_OPTIONS).catch(() => undefined);
      throw new ApiException('INVALID_CREDENTIALS', 'Invalid email or password', 401);
    }
    if (user.status === 'SUSPENDED') {
      throw new ApiException('ACCOUNT_SUSPENDED', 'This account has been suspended', 403);
    }
    const valid = await this.verifyPassword(user.passwordHash, input.password);
    if (!valid) {
      await this.audit.log({
        actorId: user.id,
        action: 'auth.login_failed',
        entityType: 'User',
        entityId: user.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      throw new ApiException('INVALID_CREDENTIALS', 'Invalid email or password', 401);
    }

    const membership = await this.prisma.tenantMember.findFirst({
      where: { userId: user.id, status: 'ACTIVE', tenant: { deletedAt: null, status: 'ACTIVE' } },
      orderBy: { createdAt: 'asc' },
    });
    if (!membership) {
      throw new ApiException(
        'TENANT_NOT_FOUND',
        'No active workspace is associated with this account',
        403,
      );
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.createSession(user.id, membership.tenantId, meta);
    const session = await this.buildSession(user.id, membership.tenantId, tokens);
    await this.audit.log({
      tenantId: membership.tenantId,
      actorId: user.id,
      action: 'auth.login',
      entityType: 'User',
      entityId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return {
      session,
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresIn: tokens.refreshTokenExpiresIn,
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
    meta: RequestMeta,
  ): Promise<{ session: AuthSession; refreshToken: string; refreshTokenExpiresIn: number }> {
    if (!rawRefreshToken) {
      throw new ApiException('UNAUTHENTICATED', 'Refresh token missing', 401);
    }
    let payload;
    try {
      payload = this.tokens.verifyRefresh(rawRefreshToken);
    } catch (error) {
      if (error instanceof ApiException) throw error;
      throw new ApiException('TOKEN_INVALID', 'Invalid refresh token', 401);
    }

    const tokenHash = this.encryption.hashToken(rawRefreshToken);
    const session = await this.prisma.refreshSession.findUnique({ where: { id: payload.sid } });
    if (!session || session.userId !== payload.sub) {
      throw new ApiException('TOKEN_INVALID', 'Session not found', 401);
    }
    if (session.revokedAt) {
      // Token reuse after rotation: revoke the whole family and require a new login.
      await this.prisma.refreshSession.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.log({
        actorId: session.userId,
        action: 'auth.refresh_reuse_detected',
        entityType: 'RefreshSession',
        entityId: session.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      throw new ApiException(
        'REFRESH_REUSE_DETECTED',
        'Session is no longer valid. Please sign in again.',
        401,
      );
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new ApiException('TOKEN_EXPIRED', 'Refresh session expired', 401);
    }
    if (!this.encryption.safeEqual(tokenHash, session.tokenHash)) {
      throw new ApiException('TOKEN_INVALID', 'Refresh token mismatch', 401);
    }

    const user = await this.prisma.user.findFirst({
      where: { id: session.userId, deletedAt: null },
    });
    if (!user || user.status === 'SUSPENDED') {
      throw new ApiException('ACCOUNT_SUSPENDED', 'Account is not active', 403);
    }

    const newSessionId = crypto.randomUUID();
    const refresh = this.tokens.signRefresh(user.id, newSessionId, session.familyId);
    const access = this.tokens.signAccess(user.id, user.email, newSessionId);
    const expiresAt = new Date(Date.now() + refresh.expiresIn * 1000);

    await this.prisma.$transaction([
      this.prisma.refreshSession.create({
        data: {
          id: newSessionId,
          userId: user.id,
          tenantId: session.tenantId,
          tokenHash: this.encryption.hashToken(refresh.token),
          familyId: session.familyId,
          expiresAt,
          ip: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
          lastUsedAt: new Date(),
        },
      }),
      this.prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date(), replacedBySessionId: newSessionId, lastUsedAt: new Date() },
      }),
    ]);

    const sessionData = await this.buildSession(user.id, session.tenantId, {
      accessToken: access.token,
      accessTokenExpiresIn: access.expiresIn,
      sessionId: newSessionId,
    });
    return {
      session: sessionData,
      refreshToken: refresh.token,
      refreshTokenExpiresIn: refresh.expiresIn,
    };
  }

  async logout(rawRefreshToken: string | undefined, meta: RequestMeta): Promise<void> {
    if (!rawRefreshToken) return;
    try {
      const payload = this.tokens.verifyRefresh(rawRefreshToken);
      await this.prisma.refreshSession.updateMany({
        where: { id: payload.sid, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.log({
        actorId: payload.sub,
        action: 'auth.logout',
        entityType: 'RefreshSession',
        entityId: payload.sid,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    } catch {
      // Logout is idempotent; an invalid or expired cookie is simply cleared.
    }
  }

  async forgotPassword(input: ForgotPasswordInput, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { email: input.email, deletedAt: null },
    });
    if (!user) return;

    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    const token = this.encryption.randomToken(32);
    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: this.encryption.hashToken(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    await this.safeSendMail(() => this.mail.sendPasswordReset(user.email, user.name, token));
    await this.audit.log({
      actorId: user.id,
      action: 'auth.password_reset_requested',
      entityType: 'User',
      entityId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  async resetPassword(input: ResetPasswordInput, meta: RequestMeta): Promise<void> {
    const tokenHash = this.encryption.hashToken(input.token);
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
      throw new ApiException('TOKEN_INVALID', 'This reset link is invalid or has expired', 400);
    }
    const passwordHash = await this.hashPassword(input.password);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.refreshSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.log({
      actorId: record.userId,
      action: 'auth.password_reset_completed',
      entityType: 'User',
      entityId: record.userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  async verifyEmail(token: string, meta: RequestMeta): Promise<void> {
    const tokenHash = this.encryption.hashToken(token);
    const record = await this.prisma.emailVerificationToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
      throw new ApiException(
        'TOKEN_INVALID',
        'This verification link is invalid or has expired',
        400,
      );
    }
    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: record.userId },
        data: {
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      }),
    ]);
    await this.audit.log({
      actorId: record.userId,
      action: 'auth.email_verified',
      entityType: 'User',
      entityId: record.userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  async resendVerification(userId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!user) throw ApiException.notFound('User not found');
    if (user.emailVerifiedAt) {
      throw new ApiException('CONFLICT', 'Email is already verified', 409);
    }
    await this.prisma.emailVerificationToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    await this.issueEmailVerification(user.id, user.email, user.name);
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentSessionId: string,
    meta: RequestMeta,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiException.notFound('User not found');
    const valid = await this.verifyPassword(user.passwordHash, currentPassword);
    if (!valid) {
      throw new ApiException('INVALID_CREDENTIALS', 'Current password is incorrect', 400);
    }
    const passwordHash = await this.hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.refreshSession.updateMany({
        where: { userId, revokedAt: null, id: { not: currentSessionId } },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit.log({
      actorId: userId,
      action: 'auth.password_changed',
      entityType: 'User',
      entityId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  async acceptInvitation(
    token: string,
    name: string | undefined,
    password: string | undefined,
    meta: RequestMeta,
  ): Promise<{ session: AuthSession; refreshToken: string; refreshTokenExpiresIn: number }> {
    const tokenHash = this.encryption.hashToken(token);
    const invitation = await this.prisma.tenantInvitation.findUnique({
      where: { tokenHash },
      include: { tenant: true },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.expiresAt.getTime() <= Date.now() ||
      invitation.tenant.deletedAt
    ) {
      throw new ApiException('TOKEN_INVALID', 'This invitation is invalid or has expired', 400);
    }

    let user = await this.prisma.user.findFirst({ where: { email: invitation.email } });
    if (!user) {
      if (!password || !name) {
        throw new ApiException(
          'VALIDATION_ERROR',
          'Name and password are required to create your account',
          422,
          [
            { field: 'password', message: 'Password is required for a new account' },
            { field: 'name', message: 'Name is required for a new account' },
          ],
        );
      }
      const passwordHash = await this.hashPassword(password);
      user = await this.prisma.user.create({
        data: {
          email: invitation.email,
          name,
          passwordHash,
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
        },
      });
    }

    const existingMembership = await this.prisma.tenantMember.findUnique({
      where: { tenantId_userId: { tenantId: invitation.tenantId, userId: user.id } },
    });
    await this.prisma.$transaction(async (tx) => {
      if (existingMembership) {
        await tx.tenantMember.update({
          where: { id: existingMembership.id },
          data: { status: 'ACTIVE', role: invitation.role, joinedAt: new Date() },
        });
      } else {
        await tx.tenantMember.create({
          data: {
            tenantId: invitation.tenantId,
            userId: user.id,
            role: invitation.role,
            status: 'ACTIVE',
            availability: 'OFFLINE',
            joinedAt: new Date(),
          },
        });
      }
      await tx.tenantInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      });
    });

    const tokens = await this.createSession(user.id, invitation.tenantId, meta);
    const session = await this.buildSession(user.id, invitation.tenantId, tokens);
    await this.audit.log({
      tenantId: invitation.tenantId,
      actorId: user.id,
      action: 'team.invitation_accepted',
      entityType: 'TenantInvitation',
      entityId: invitation.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return {
      session,
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresIn: tokens.refreshTokenExpiresIn,
    };
  }

  async getMe(userId: string, requestedTenantId?: string): Promise<AuthSession> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: {
        memberships: {
          where: { status: 'ACTIVE', tenant: { deletedAt: null, status: 'ACTIVE' } },
          include: { tenant: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!user) throw ApiException.notFound('User not found');
    const activeMembership =
      user.memberships.find((membership) => membership.tenantId === requestedTenantId) ??
      user.memberships[0];
    return {
      accessToken: '',
      accessTokenExpiresIn: 0,
      user: this.toAuthUser(user),
      tenants: user.memberships.map((membership) => this.toTenantSummary(membership)),
      activeTenant: activeMembership ? this.toTenantSummary(activeMembership) : null,
    };
  }

  async listSessions(userId: string, currentSessionId: string) {
    const sessions = await this.prisma.refreshSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        ip: true,
        userAgent: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
      },
    });
    return sessions.map((session) => ({
      ...session,
      current: session.id === currentSessionId,
    }));
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const session = await this.prisma.refreshSession.findFirst({
      where: { id: sessionId, userId },
    });
    if (!session) throw ApiException.notFound('Session not found');
    await this.prisma.refreshSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllOtherSessions(userId: string, currentSessionId: string): Promise<void> {
    await this.prisma.refreshSession.updateMany({
      where: { userId, revokedAt: null, id: { not: currentSessionId } },
      data: { revokedAt: new Date() },
    });
  }

  async listTenants(userId: string): Promise<TenantSummary[]> {
    const memberships = await this.prisma.tenantMember.findMany({
      where: { userId, status: 'ACTIVE', tenant: { status: 'ACTIVE', deletedAt: null } },
      include: { tenant: true },
      orderBy: { createdAt: 'asc' },
    });
    return memberships.map((membership) => this.toTenantSummary(membership));
  }

  async assertUserActive(userId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { status: true },
    });
    if (!user) throw new UnauthorizedException('User not found');
    if (user.status === 'SUSPENDED') {
      throw new ApiException('ACCOUNT_SUSPENDED', 'Account suspended', 403);
    }
  }

  private async createSession(
    userId: string,
    tenantId: string | null,
    meta: RequestMeta,
  ): Promise<SessionTokens> {
    const sessionId = crypto.randomUUID();
    const familyId = crypto.randomUUID();
    const refresh = this.tokens.signRefresh(userId, sessionId, familyId);
    const access = this.tokens.signAccess(userId, await this.emailFor(userId), sessionId);
    const expiresAt = new Date(Date.now() + refresh.expiresIn * 1000);

    await this.prisma.refreshSession.create({
      data: {
        id: sessionId,
        userId,
        tenantId,
        tokenHash: this.encryption.hashToken(refresh.token),
        familyId,
        expiresAt,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
        lastUsedAt: new Date(),
      },
    });

    return {
      accessToken: access.token,
      accessTokenExpiresIn: access.expiresIn,
      refreshToken: refresh.token,
      refreshTokenExpiresIn: refresh.expiresIn,
      sessionId,
    };
  }

  private async buildSession(
    userId: string,
    activeTenantId: string | null,
    tokens: { accessToken: string; accessTokenExpiresIn: number; sessionId: string },
  ): Promise<AuthSession> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: {
        memberships: {
          where: { status: 'ACTIVE', tenant: { deletedAt: null, status: 'ACTIVE' } },
          include: { tenant: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!user) throw ApiException.notFound('User not found');
    const tenants = user.memberships.map((membership) => this.toTenantSummary(membership));
    const activeTenant =
      tenants.find((tenant) => tenant.id === activeTenantId) ?? tenants[0] ?? null;
    return {
      accessToken: tokens.accessToken,
      accessTokenExpiresIn: tokens.accessTokenExpiresIn,
      user: this.toAuthUser(user),
      tenants,
      activeTenant: activeTenant ?? null,
    };
  }

  private toAuthUser(user: {
    id: string;
    email: string;
    name: string;
    avatarUrl: string | null;
    status: string;
    emailVerifiedAt: Date | null;
    locale: string;
    timezone: string;
    createdAt: Date | string | null;
    lastLoginAt?: Date | string | null;
  }): AuthUser {
    // Safe conversion handling for Date and string types
    const createdAtStr =
      typeof user.createdAt === 'string' ? user.createdAt : (user.createdAt as Date).toISOString();
    const lastLoginAtStr = user.lastLoginAt
      ? typeof user.lastLoginAt === 'string'
        ? user.lastLoginAt
        : user.lastLoginAt.toISOString()
      : null;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      status: user.status as AuthUser['status'],
      emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
      locale: user.locale,
      timezone: user.timezone,
      createdAt: createdAtStr,
      lastLoginAt: lastLoginAtStr,
    };
  }

  private toTenantSummary(membership: {
    role: TenantRole;
    tenant: {
      id: string;
      name: string;
      slug: string;
      timezone: string;
      locale: string;
      status: string;
      logoUrl: string | null;
    };
  }): TenantSummary {
    return {
      id: membership.tenant.id,
      name: membership.tenant.name,
      slug: membership.tenant.slug,
      role: membership.role,
      timezone: membership.tenant.timezone,
      locale: membership.tenant.locale,
      status: membership.tenant.status,
      logoUrl: membership.tenant.logoUrl,
      permissions: [...permissionsForRole(membership.role)],
    };
  }

  private async emailFor(userId: string): Promise<string> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    return user.email;
  }

  private async issueEmailVerification(userId: string, email: string, name: string): Promise<void> {
    const token = this.encryption.randomToken(32);
    await this.prisma.emailVerificationToken.create({
      data: {
        userId,
        tokenHash: this.encryption.hashToken(token),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    await this.safeSendMail(() => this.mail.sendEmailVerification(email, name, token));
  }

  private async safeSendMail(send: () => Promise<void>): Promise<void> {
    try {
      await send();
    } catch (error) {
      this.logger.error(`Failed to send email: ${(error as Error).message}`);
    }
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base =
      name
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'workspace';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const suffix = attempt === 0 ? '' : `-${Math.random().toString(36).slice(2, 8)}`;
      const candidate = `${base}${suffix}`;
      const exists = await this.prisma.tenant.findUnique({ where: { slug: candidate } });
      if (!exists) return candidate;
    }
    throw new BadRequestException('Unable to generate a unique workspace slug');
  }

  isUniqueConstraintError(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }
}
