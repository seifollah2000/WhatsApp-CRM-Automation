import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@wa-crm/shared-types';

export const IS_PUBLIC_KEY = 'isPublic';
export const NO_TENANT_KEY = 'noTenant';
export const PERMISSIONS_KEY = 'requiredPermissions';
export const RATE_LIMIT_KEY = 'rateLimit';

/** Marks a route as unauthenticated. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);

/** Requires authentication but no active tenant context (e.g. /auth/me). */
export const NoTenant = (): MethodDecorator & ClassDecorator => SetMetadata(NO_TENANT_KEY, true);

/** Requires every listed permission within the active tenant. */
export const RequirePermissions = (
  ...permissions: Permission[]
): MethodDecorator & ClassDecorator => SetMetadata(PERMISSIONS_KEY, permissions);

export interface RateLimitOptions {
  points: number;
  windowSeconds: number;
  scope?: string;
}

/** Overrides the default Redis-backed API rate limit for a route. */
export const RateLimit = (options: RateLimitOptions): MethodDecorator & ClassDecorator =>
  SetMetadata(RATE_LIMIT_KEY, options);
