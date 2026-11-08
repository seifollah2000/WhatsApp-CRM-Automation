import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type {
  AuthContext,
  AuthenticatedRequest,
  MembershipContext,
  TenantContext,
} from '../types/authenticated-request';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext | undefined => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.auth;
  },
);

export const CurrentTenant = createParamDecorator(
  (_data: unknown, context: ExecutionContext): TenantContext | undefined => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.tenant;
  },
);

export const CurrentMembership = createParamDecorator(
  (_data: unknown, context: ExecutionContext): MembershipContext | undefined => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.membership;
  },
);
