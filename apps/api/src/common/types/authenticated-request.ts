import type { Request } from 'express';
import type { Permission, TenantRole } from '@wa-crm/shared-types';

export interface AuthContext {
  userId: string;
  email: string;
  sessionId: string;
}

export interface TenantContext {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  locale: string;
  status: string;
  role: TenantRole;
  permissions: Permission[];
}

export interface MembershipContext {
  id: string;
  tenantId: string;
  userId: string;
  role: TenantRole;
}

export interface AuthenticatedRequest extends Request {
  id?: string;
  rawBody?: Buffer;
  auth?: AuthContext;
  tenant?: TenantContext;
  membership?: MembershipContext;
  requestStartedAt?: number;
}
