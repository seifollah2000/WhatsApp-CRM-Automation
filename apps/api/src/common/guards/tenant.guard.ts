import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { permissionsForRole, type TenantRole } from '@wa-crm/shared-types';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ApiException } from '../errors/api.exception';
import { IS_PUBLIC_KEY, NO_TENANT_KEY } from '../decorators/metadata.decorators';
import type { AuthenticatedRequest } from '../types/authenticated-request';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const noTenant = this.reflector.getAllAndOverride<boolean>(NO_TENANT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic || noTenant) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const auth = request.auth;
    if (!auth) throw ApiException.unauthorized();

    const headerValue = request.headers['x-tenant-id'];
    const requestedTenantId = Array.isArray(headerValue) ? headerValue[0] : headerValue;

    if (requestedTenantId) {
      const membership = await this.prisma.tenantMember.findFirst({
        where: {
          userId: auth.userId,
          tenantId: requestedTenantId,
          status: 'ACTIVE',
          tenant: { status: 'ACTIVE', deletedAt: null },
        },
        include: { tenant: true },
      });
      if (!membership) {
        throw new ApiException('TENANT_NOT_FOUND', 'Tenant not found or access denied', 403);
      }
      this.attach(request, membership);
      return true;
    }

    const memberships = await this.prisma.tenantMember.findMany({
      where: {
        userId: auth.userId,
        status: 'ACTIVE',
        tenant: { status: 'ACTIVE', deletedAt: null },
      },
      include: { tenant: true },
      orderBy: { createdAt: 'asc' },
    });

    if (memberships.length === 0) {
      throw new ApiException('TENANT_NOT_FOUND', 'You are not a member of any workspace', 403);
    }
    if (memberships.length > 1) {
      throw new ApiException(
        'TENANT_REQUIRED',
        'X-Tenant-Id header is required when you belong to multiple workspaces',
        400,
      );
    }
    const onlyMembership = memberships[0];
    if (!onlyMembership) {
      throw new ApiException('TENANT_NOT_FOUND', 'You are not a member of any workspace', 403);
    }
    this.attach(request, onlyMembership);
    return true;
  }

  private attach(
    request: AuthenticatedRequest,
    membership: {
      id: string;
      tenantId: string;
      userId: string;
      role: TenantRole;
      tenant: {
        id: string;
        name: string;
        slug: string;
        timezone: string;
        locale: string;
        status: string;
      };
    },
  ): void {
    request.membership = {
      id: membership.id,
      tenantId: membership.tenantId,
      userId: membership.userId,
      role: membership.role,
    };
    request.tenant = {
      id: membership.tenantId,
      name: membership.tenant.name,
      slug: membership.tenant.slug,
      timezone: membership.tenant.timezone,
      locale: membership.tenant.locale,
      status: membership.tenant.status,
      role: membership.role,
      permissions: [...permissionsForRole(membership.role)],
    };
  }
}
