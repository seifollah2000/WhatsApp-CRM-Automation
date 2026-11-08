'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Radio, Sparkles } from 'lucide-react';
import type { Paginated, ConversationSummaryDto, TaskDto, WhatsappAccountDto } from '@wa-crm/shared-types';
import { api } from '@/lib/api-client';
import { usePermissions } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { Brand } from './brand';
import { NAV_GROUPS } from './nav-config';
import { WorkspaceSwitcher } from './workspace-switcher';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export function Sidebar({
  collapsed,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { can } = usePermissions();

  const inboxCount = useQuery({
    queryKey: queryKeys.conversations.list({ status: 'OPEN', pageSize: 1 }),
    queryFn: () =>
      api.get<Paginated<ConversationSummaryDto>>('/conversations', {
        query: { status: 'OPEN', pageSize: 1 },
      }),
    enabled: can('inbox:read'),
    staleTime: 60_000,
    select: (data) => data.meta.total,
  });

  const overdueTasks = useQuery({
    queryKey: queryKeys.tasks.list({ due: 'overdue', pageSize: 1 }),
    queryFn: () => api.get<Paginated<TaskDto>>('/tasks', { query: { due: 'overdue', pageSize: 1 } }),
    enabled: can('tasks:read'),
    staleTime: 60_000,
    select: (data) => data.meta.total,
  });

  const accounts = useQuery({
    queryKey: queryKeys.whatsapp.accounts,
    queryFn: () => api.get<WhatsappAccountDto[]>('/whatsapp/accounts'),
    enabled: can('whatsapp:read'),
    staleTime: 120_000,
  });

  const connected = accounts.data?.some((account) => account.status === 'CONNECTED') ?? false;
  const badges: Record<string, number> = {
    inbox: inboxCount.data ?? 0,
    tasks: overdueTasks.data ?? 0,
  };

  return (
    <aside
      className={cn(
        'hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-300 lg:flex',
        collapsed ? 'w-[84px]' : 'w-[272px]',
      )}
    >
      <div className={cn('flex h-16 items-center border-b border-sidebar-border/80 px-4', collapsed && 'justify-center px-2')}>
        <Brand compact={collapsed} />
      </div>

      <div className={cn('px-3 py-4', collapsed && 'px-2')}>
        <WorkspaceSwitcher collapsed={collapsed} />
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4 scrollbar-slim">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter(
            (item) => !item.permissions || item.permissions.some((permission) => can(permission)),
          );
          if (items.length === 0) return null;

          return (
            <div key={group.label} className="space-y-1">
              {!collapsed ? (
                <p className="px-2.5 pb-1 text-[9px] font-semibold uppercase tracking-[0.28em] text-muted-foreground/70">
                  {group.label}
                </p>
              ) : (
                <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" />
              )}
              {items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const badge = item.badgeKey ? (badges[item.badgeKey] ?? 0) : 0;

                const link = (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      'group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-all duration-200',
                      active
                        ? 'bg-sidebar-accent text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]'
                        : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground',
                      collapsed && 'justify-center px-0',
                    )}
                  >
                    {active ? (
                      <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-gold" />
                    ) : null}
                    <item.icon
                      className={cn(
                        'h-[18px] w-[18px] shrink-0 transition-colors',
                        active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                      )}
                      strokeWidth={1.7}
                    />
                    {!collapsed ? (
                      <>
                        <span className="flex-1 truncate">{item.label}</span>
                        {badge > 0 ? (
                          <span className="rounded-full bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            {badge > 99 ? '99+' : badge}
                          </span>
                        ) : null}
                      </>
                    ) : badge > 0 ? (
                      <span className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-gold" />
                    ) : null}
                  </Link>
                );

                return collapsed ? (
                  <Tooltip key={item.href}>
                    <TooltipTrigger asChild>{link}</TooltipTrigger>
                    <TooltipContent side="right">{item.label}</TooltipContent>
                  </Tooltip>
                ) : (
                  link
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className={cn('space-y-3 border-t border-sidebar-border/80 p-3', collapsed && 'px-2')}>
        {!collapsed ? (
          <div className="relative overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-br from-primary/12 via-transparent to-gold/10 p-3">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
              <Radio className="h-3.5 w-3.5" />
              Meta Cloud
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              {connected
                ? 'A verified number is live and receiving messages.'
                : 'Connect your WhatsApp Business number to go live.'}
            </p>
            <Link
              href="/settings?tab=whatsapp"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-foreground hover:text-primary"
            >
              {connected ? 'Manage connection' : 'Connect now'}
              <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
        ) : (
          <div className="mx-auto h-2 w-2 rounded-full bg-gold" />
        )}

        <Button
          variant="ghost"
          size="sm"
          onClick={onToggle}
          className={cn(
            'w-full justify-start gap-2 text-[11px] text-muted-foreground hover:text-foreground',
            collapsed && 'justify-center px-0',
          )}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4" />
              Collapse
              <Sparkles className="ml-auto h-3.5 w-3.5 text-gold/70" />
            </>
          )}
        </Button>
      </div>
    </aside>
  );
}
