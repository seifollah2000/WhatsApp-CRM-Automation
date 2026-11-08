'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuthStore, useActiveTenant } from '@/lib/auth-store';
import { initials, titleCase } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function WorkspaceSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const tenants = useAuthStore((state) => state.tenants);
  const activeTenant = useActiveTenant();
  const setActiveTenant = useAuthStore((state) => state.setActiveTenant);
  const queryClient = useQueryClient();
  const router = useRouter();

  const switchTenant = (tenantId: string) => {
    if (tenantId === activeTenant?.id) return;
    setActiveTenant(tenantId);
    queryClient.clear();
    router.refresh();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            'group flex w-full items-center gap-3 rounded-xl border border-sidebar-border bg-sidebar-accent/40 p-2.5 text-left transition hover:border-primary/30 hover:bg-sidebar-accent',
            collapsed && 'justify-center',
          )}
          aria-label="Switch workspace"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-gold/90 to-gold/60 text-[11px] font-bold text-gold-foreground">
            {initials(activeTenant?.name ?? 'N')}
          </span>
          {!collapsed ? (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-foreground">
                  {activeTenant?.name ?? 'No workspace'}
                </span>
                <span className="block truncate text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  {activeTenant ? titleCase(activeTenant.role) : '—'}
                </span>
              </span>
              <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
            </>
          ) : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          Workspaces
        </DropdownMenuLabel>
        {tenants.map((tenant) => (
          <DropdownMenuItem
            key={tenant.id}
            onSelect={() => switchTenant(tenant.id)}
            className="gap-2"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-muted text-[10px] font-semibold">
              {initials(tenant.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{tenant.name}</span>
              <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">
                {titleCase(tenant.role)}
              </span>
            </span>
            {tenant.id === activeTenant?.id ? <Check className="h-4 w-4 text-primary" /> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <a href="/register" className="text-sm">
            <Plus className="h-4 w-4" />
            Create a workspace
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
