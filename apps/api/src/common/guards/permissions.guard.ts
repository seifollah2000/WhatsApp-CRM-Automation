import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission, type Permission, type TenantRole } from '@wa-crm/shared-types';
import { ApiException } from '../errors/api.exception';
import { PERMISSIONS_KEY } from '../decorators/metadata.decorators';
import type { AuthenticatedRequest } from '../types/authenticated-request';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const role = request.membership?.role as TenantRole | undefined;
    if (!role) {
      throw ApiException.forbidden('No active workspace membership');
    }
    const missing = required.filter((permission) => !hasPermission(role, permission));
    if (missing.length > 0) {
      throw new ApiException(
        'FORBIDDEN',
        'Your role does not allow this action',
        403,
        missing.map((permission) => ({ message: `Missing permission: ${permission}` })),
      );
    }
    return true;
  }
}
