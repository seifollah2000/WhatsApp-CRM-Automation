'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck } from 'lucide-react';
import type { NotificationDto, Paginated } from '@wa-crm/shared-types';
import { api } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-keys';
import { formatRelative } from '@/lib/format';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

export function NotificationsMenu() {
  const queryClient = useQueryClient();

  const unreadQuery = useQuery({
    queryKey: queryKeys.notifications.unread,
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    refetchInterval: 60_000,
    staleTime: 20_000,
  });

  const listQuery = useQuery({
    queryKey: queryKeys.notifications.list({ pageSize: 6 }),
    queryFn: () =>
      api.get<Paginated<NotificationDto>>('/notifications', { query: { pageSize: 6 } }),
    staleTime: 20_000,
  });

  const markAll = useMutation({
    mutationFn: () => api.post<{ success: boolean; count: number }>('/notifications/read-all'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markOne = useMutation({
    mutationFn: (id: string) => api.patch<NotificationDto>(`/notifications/${id}/read`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const unread = unreadQuery.data?.count ?? 0;
  const items = listQuery.data?.data ?? [];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 rounded-lg text-muted-foreground hover:text-foreground"
          aria-label="Notifications"
        >
          <Bell className="h-4 w-4" />
          {unread > 0 ? (
            <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[9px] font-bold text-gold-foreground">
              {unread > 9 ? '9+' : unread}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between px-4 py-3">
          <DropdownMenuLabel className="p-0 text-sm font-semibold">Notifications</DropdownMenuLabel>
          {unread > 0 ? (
            <button
              type="button"
              onClick={() => markAll.mutate()}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          ) : null}
        </div>
        <DropdownMenuSeparator className="my-0" />
        <div className="max-h-96 overflow-y-auto scrollbar-slim">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              You&apos;re all caught up.
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (!item.readAt) markOne.mutate(item.id);
                }}
                className={cn(
                  'flex w-full gap-3 border-b border-border/50 px-4 py-3 text-left transition hover:bg-muted/60',
                  !item.readAt && 'bg-primary/[0.04]',
                )}
              >
                <span
                  className={cn(
                    'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                    item.readAt ? 'bg-border' : 'bg-gold',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-foreground">
                    {item.title}
                  </span>
                  {item.body ? (
                    <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-muted-foreground">
                      {item.body}
                    </span>
                  ) : null}
                  <span className="mt-1 block text-[10px] text-muted-foreground">
                    {formatRelative(item.createdAt)}
                  </span>
                </span>
                {!item.readAt ? <Check className="mt-1 h-3.5 w-3.5 text-muted-foreground" /> : null}
              </button>
            ))
          )}
        </div>
        <div className="p-2">
          <Button asChild variant="ghost" size="sm" className="w-full text-xs">
            <Link href="/notifications">Open notification centre</Link>
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
