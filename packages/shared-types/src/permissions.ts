import type { TenantRole } from './enums';

/**
 * Granular permissions. Roles map to permission sets on the server; the client
 * uses the same map only to hide UI, never as a security boundary.
 */
export const PERMISSIONS = [
  'tenant:manage',
  'tenant:read',
  'team:read',
  'team:manage',
  'contacts:read',
  'contacts:write',
  'contacts:import',
  'contacts:export',
  'inbox:read',
  'inbox:write',
  'inbox:assign',
  'conversations:manage',
  'templates:read',
  'templates:write',
  'templates:sync',
  'campaigns:read',
  'campaigns:write',
  'campaigns:send',
  'automation:read',
  'automation:write',
  'analytics:read',
  'tasks:read',
  'tasks:write',
  'notifications:read',
  'settings:read',
  'settings:manage',
  'whatsapp:read',
  'whatsapp:manage',
  'audit:read',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const OWNER_PERMISSIONS: readonly Permission[] = PERMISSIONS;

const ADMIN_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter(
  (permission) => permission !== 'tenant:manage',
);

const SUPERVISOR_PERMISSIONS: readonly Permission[] = [
  'tenant:read',
  'team:read',
  'contacts:read',
  'contacts:write',
  'contacts:import',
  'contacts:export',
  'inbox:read',
  'inbox:write',
  'inbox:assign',
  'conversations:manage',
  'templates:read',
  'campaigns:read',
  'automation:read',
  'analytics:read',
  'tasks:read',
  'tasks:write',
  'notifications:read',
  'settings:read',
  'whatsapp:read',
  'audit:read',
];

const AGENT_PERMISSIONS: readonly Permission[] = [
  'tenant:read',
  'contacts:read',
  'contacts:write',
  'inbox:read',
  'inbox:write',
  'templates:read',
  'campaigns:read',
  'analytics:read',
  'tasks:read',
  'tasks:write',
  'notifications:read',
  'whatsapp:read',
];

export const ROLE_PERMISSIONS: Record<TenantRole, readonly Permission[]> = {
  OWNER: OWNER_PERMISSIONS,
  ADMIN: ADMIN_PERMISSIONS,
  SUPERVISOR: SUPERVISOR_PERMISSIONS,
  AGENT: AGENT_PERMISSIONS,
};

export function hasPermission(role: TenantRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsForRole(role: TenantRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}
