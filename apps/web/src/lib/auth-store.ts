import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthSession, AuthUser, Permission, TenantSummary } from '@wa-crm/shared-types';

export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  tenants: TenantSummary[];
  activeTenantId: string | null;
  accessToken: string | null;
  lastError: string | null;

  setSession: (session: AuthSession) => void;
  setLoading: () => void;
  setActiveTenant: (tenantId: string) => void;
  setAccessToken: (token: string | null) => void;
  clearSession: () => void;
  activeTenant: () => TenantSummary | null;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      status: 'idle',
      user: null,
      tenants: [],
      activeTenantId: null,
      accessToken: null,
      lastError: null,

      setSession: (session) => {
        const previousTenantId = get().activeTenantId;
        const stillMember = session.tenants.some((tenant) => tenant.id === previousTenantId);
        const activeTenantId =
          session.activeTenant?.id ??
          (stillMember ? previousTenantId : (session.tenants[0]?.id ?? null));

        set({
          status: 'authenticated',
          user: session.user,
          tenants: session.tenants,
          activeTenantId,
          accessToken: session.accessToken || get().accessToken,
          lastError: null,
        });
      },

      setLoading: () => set({ status: 'loading', lastError: null }),

      setActiveTenant: (tenantId) => {
        if (!get().tenants.some((tenant) => tenant.id === tenantId)) return;
        set({ activeTenantId: tenantId });
      },

      setAccessToken: (token) => set({ accessToken: token }),

      clearSession: () =>
        set({
          status: 'unauthenticated',
          user: null,
          tenants: [],
          activeTenantId: null,
          accessToken: null,
        }),

      activeTenant: () => {
        const { tenants, activeTenantId } = get();
        return tenants.find((tenant) => tenant.id === activeTenantId) ?? tenants[0] ?? null;
      },
    }),
    {
      name: 'noir.auth',
      partialize: (state) => ({
        user: state.user,
        tenants: state.tenants,
        activeTenantId: state.activeTenantId,
      }),
      onRehydrateStorage: () => (state) => {
        if (state?.tenants?.length && state.status === 'idle') {
          state.status = 'idle';
        }
      },
    },
  ),
);

export function useActiveTenant(): TenantSummary | null {
  return useAuthStore((state) => {
    return state.tenants.find((tenant) => tenant.id === state.activeTenantId) ?? null;
  });
}

export function usePermissions() {
  const tenant = useActiveTenant();
  const permissions = tenant?.permissions ?? [];

  return {
    role: tenant?.role ?? null,
    permissions,
    can: (permission: Permission) => permissions.includes(permission),
    canAny: (candidate: Permission[]) => candidate.some((permission) => permissions.includes(permission)),
    canAll: (candidate: Permission[]) => candidate.every((permission) => permissions.includes(permission)),
  };
}
