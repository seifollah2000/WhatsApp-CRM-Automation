import { Injectable } from '@nestjs/common';
import type { TenantMemberDto } from '@wa-crm/shared-types';
import type { TenantRole } from '@wa-crm/shared-types';
import type { TeamInviteInput, TeamUpdateInput } from '@wa-crm/validation';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EncryptionService } from '../../infrastructure/crypto/encryption.service';
import { MailService } from '../../infrastructure/mail/mail.service';
import { AuditService } from '../audit/audit.service';
import { ApiException } from '../../common/errors/api.exception';

@Injectable()
export class TeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string): Promise<TenantMemberDto[]> {
    const members = await this.prisma.tenantMember.findMany({
      where: { tenantId },
      include: { user: true },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });
    const workload = await this.prisma.conversation.groupBy({
      by: ['assignedToId'],
      where: {
        tenantId,
        deletedAt: null,
        status: { in: ['OPEN', 'PENDING'] },
        assignedToId: { not: null },
      },
      _count: { _all: true },
    });
    const workloadMap = new Map(
      workload
        .filter((row) => row.assignedToId)
        .map((row) => [row.assignedToId as string, row._count._all]),
    );

    return members.map((member) => ({
      id: member.id,
      userId: member.userId,
      name: member.user.name,
      email: member.user.email,
      avatarUrl: member.user.avatarUrl,
      role: member.role,
      status: member.status,
      availability: member.availability,
      maxConcurrentConversations: member.maxConcurrentConversations,
      openConversations: workloadMap.get(member.userId) ?? 0,
      joinedAt: member.joinedAt?.toISOString() ?? null,
      lastActiveAt: member.lastActiveAt?.toISOString() ?? null,
    }));
  }

  async invite(
    tenantId: string,
    actorId: string,
    actorRole: TenantRole,
    input: TeamInviteInput,
  ): Promise<{ id: string; email: string; expiresAt: string }> {
    if (actorRole !== 'OWNER' && input.role === 'ADMIN') {
      throw ApiException.forbidden('Only the workspace owner can invite administrators');
    }
    if (actorRole === 'AGENT' || actorRole === 'SUPERVISOR') {
      throw ApiException.forbidden('Your role cannot invite team members');
    }

    const tenant = await this.prisma.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
      select: { name: true },
    });
    if (!tenant) throw ApiException.notFound('Workspace not found');

    const existingUser = await this.prisma.user.findFirst({
      where: { email: input.email, deletedAt: null },
      include: {
        memberships: { where: { tenantId } },
      },
    });
    if (existingUser?.memberships.some((membership) => membership.status === 'ACTIVE')) {
      throw ApiException.conflict('CONFLICT', 'This user is already a member of the workspace');
    }

    await this.prisma.tenantInvitation.updateMany({
      where: { tenantId, email: input.email, acceptedAt: null },
      data: { acceptedAt: new Date() },
    });

    const token = this.encryption.randomToken(32);
    const invitation = await this.prisma.tenantInvitation.create({
      data: {
        tenantId,
        email: input.email,
        name: input.name,
        role: input.role,
        tokenHash: this.encryption.hashToken(token),
        invitedById: actorId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const inviter = await this.prisma.user.findUniqueOrThrow({
      where: { id: actorId },
      select: { name: true },
    });
    await this.mail
      .sendTeamInvitation(input.email, inviter.name, tenant.name, token)
      .catch(() => undefined);

    await this.audit.log({
      tenantId,
      actorId,
      action: 'team.invitation_sent',
      entityType: 'TenantInvitation',
      entityId: invitation.id,
      metadata: { role: input.role },
    });
    return {
      id: invitation.id,
      email: invitation.email,
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }

  async listInvitations(tenantId: string) {
    const invitations = await this.prisma.tenantInvitation.findMany({
      where: { tenantId, acceptedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        expiresAt: true,
        createdAt: true,
      },
    });
    return invitations.map((invitation) => ({
      ...invitation,
      expiresAt: invitation.expiresAt.toISOString(),
      createdAt: invitation.createdAt.toISOString(),
    }));
  }

  async revokeInvitation(tenantId: string, actorId: string, invitationId: string): Promise<void> {
    const invitation = await this.prisma.tenantInvitation.findFirst({
      where: { id: invitationId, tenantId, acceptedAt: null },
    });
    if (!invitation) throw ApiException.notFound('Invitation not found');
    await this.prisma.tenantInvitation.update({
      where: { id: invitationId },
      data: { acceptedAt: new Date() },
    });
    await this.audit.log({
      tenantId,
      actorId,
      action: 'team.invitation_revoked',
      entityType: 'TenantInvitation',
      entityId: invitationId,
    });
  }

  async updateMember(
    tenantId: string,
    actorId: string,
    actorRole: TenantRole,
    memberId: string,
    input: TeamUpdateInput,
  ): Promise<void> {
    const member = await this.prisma.tenantMember.findFirst({
      where: { id: memberId, tenantId },
      include: { user: true },
    });
    if (!member) throw ApiException.notFound('Team member not found');

    if (member.userId === actorId && input.role) {
      throw ApiException.forbidden('You cannot change your own role');
    }
    if (member.role === 'OWNER') {
      throw ApiException.forbidden('The workspace owner cannot be modified through this endpoint');
    }
    if (member.role === 'ADMIN' && actorRole !== 'OWNER') {
      throw ApiException.forbidden('Only the owner can modify administrators');
    }
    if (input.role === 'ADMIN' && actorRole !== 'OWNER') {
      throw ApiException.forbidden('Only the owner can promote an administrator');
    }
    if (input.status === 'SUSPENDED' && member.userId === actorId) {
      throw ApiException.forbidden('You cannot suspend yourself');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.tenantMember.update({
        where: { id: memberId },
        data: {
          ...(input.role ? { role: input.role } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.availability ? { availability: input.availability } : {}),
          ...(input.maxConcurrentConversations !== undefined
            ? { maxConcurrentConversations: input.maxConcurrentConversations }
            : {}),
        },
      });
      if (input.status === 'SUSPENDED') {
        await tx.conversation.updateMany({
          where: { tenantId, assignedToId: member.userId, status: { in: ['OPEN', 'PENDING'] } },
          data: { assignedToId: null },
        });
      }
    });

    await this.audit.log({
      tenantId,
      actorId,
      action: 'team.member_updated',
      entityType: 'TenantMember',
      entityId: memberId,
      metadata: {
        changes: Object.keys(input),
        role: input.role ?? null,
        status: input.status ?? null,
      },
    });
  }

  async suspendMember(
    tenantId: string,
    actorId: string,
    actorRole: TenantRole,
    memberId: string,
  ): Promise<void> {
    await this.updateMember(tenantId, actorId, actorRole, memberId, { status: 'SUSPENDED' });
  }

  async setOwnAvailability(
    tenantId: string,
    userId: string,
    availability: 'ONLINE' | 'AWAY' | 'OFFLINE',
  ): Promise<void> {
    await this.prisma.tenantMember.updateMany({
      where: { tenantId, userId },
      data: { availability },
    });
  }

  async markActive(tenantId: string, userId: string): Promise<void> {
    await this.prisma.tenantMember.updateMany({
      where: { tenantId, userId },
      data: { lastActiveAt: new Date() },
    });
  }
}
