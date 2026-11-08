/**
 * Centralised React Query keys so invalidation stays predictable across pages.
 */
export const queryKeys = {
  me: ['auth', 'me'] as const,
  notifications: {
    list: (params?: Record<string, unknown>) => ['notifications', 'list', params ?? {}] as const,
    unread: ['notifications', 'unread'] as const,
  },
  dashboard: (days: number) => ['analytics', 'dashboard', days] as const,
  analytics: (days: number) => ['analytics', 'overview', days] as const,
  conversations: {
    list: (params?: Record<string, unknown>) => ['conversations', 'list', params ?? {}] as const,
    detail: (id: string) => ['conversations', 'detail', id] as const,
  },
  contacts: {
    list: (params?: Record<string, unknown>) => ['contacts', 'list', params ?? {}] as const,
    detail: (id: string) => ['contacts', 'detail', id] as const,
    timeline: (id: string) => ['contacts', 'timeline', id] as const,
    tags: ['contacts', 'tags'] as const,
  },
  campaigns: {
    list: (params?: Record<string, unknown>) => ['campaigns', 'list', params ?? {}] as const,
    detail: (id: string) => ['campaigns', 'detail', id] as const,
    recipients: (id: string, page: number) => ['campaigns', 'recipients', id, page] as const,
  },
  templates: {
    list: (params?: Record<string, unknown>) => ['templates', 'list', params ?? {}] as const,
  },
  workflows: {
    list: (params?: Record<string, unknown>) => ['automation', 'list', params ?? {}] as const,
    detail: (id: string) => ['automation', 'detail', id] as const,
    executions: (params?: Record<string, unknown>) =>
      ['automation', 'executions', params ?? {}] as const,
  },
  team: {
    members: ['team', 'members'] as const,
    invitations: ['team', 'invitations'] as const,
  },
  tasks: {
    list: (params?: Record<string, unknown>) => ['tasks', 'list', params ?? {}] as const,
  },
  whatsapp: {
    accounts: ['whatsapp', 'accounts'] as const,
  },
  settings: {
    general: ['settings', 'general'] as const,
    profile: ['settings', 'profile'] as const,
  },
  sessions: ['auth', 'sessions'] as const,
  audit: (params?: Record<string, unknown>) => ['audit', params ?? {}] as const,
} as const;
