'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Command, Menu, Search } from 'lucide-react';
import { useActiveTenant } from '@/lib/auth-store';
import { cn } from '@/lib/utils';
import { BrandMark } from './brand';
import { NotificationsMenu } from './notifications-menu';
import { ThemeToggle } from './theme-toggle';
import { UserMenu } from './user-menu';
import { NavProgress } from './nav-progress';

const ROUTE_LABELS: Array<{ prefix: string; label: string }> = [
  { prefix: '/dashboard', label: 'Dashboard' },
  { prefix: '/inbox', label: 'Inbox' },
  { prefix: '/contacts', label: 'Contacts' },
  { prefix: '/campaigns', label: 'Campaigns' },
  { prefix: '/templates', label: 'Templates' },
  { prefix: '/automation', label: 'Automation' },
  { prefix: '/tasks', label: 'Tasks' },
  { prefix: '/analytics', label: 'Analytics' },
  { prefix: '/team', label: 'Team' },
  { prefix: '/settings', label: 'Settings' },
  { prefix: '/notifications', label: 'Notifications' },
];

export function Topbar({
  onMenu,
  onSearch,
}: {
  onMenu: () => void;
  onSearch: () => void;
}) {
  const pathname = usePathname();
  const tenant = useActiveTenant();
  const current = ROUTE_LABELS.find(
    (route) => pathname === route.prefix || pathname.startsWith(`${route.prefix}/`),
  );

  return (
    <header className="sticky top-0 z-40 flex h-16 shrink-0 items-center gap-3 border-b border-border/70 bg-background/80 px-4 backdrop-blur-xl md:px-6">
      <NavProgress />
      <button
        type="button"
        onClick={onMenu}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>

      <Link href="/dashboard" className="lg:hidden">
        <BrandMark size="sm" />
      </Link>

      <div className="hidden min-w-0 items-center gap-2 text-xs md:flex">
        <span className="max-w-40 truncate font-medium text-muted-foreground">
          {tenant?.name ?? 'Workspace'}
        </span>
        <span className="text-border">/</span>
        <span className="font-semibold text-foreground">{current?.label ?? 'Workspace'}</span>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={onSearch}
          className={cn(
            'group mr-1 flex h-9 items-center gap-2 rounded-lg border border-border/80 bg-muted/40 px-3 text-xs text-muted-foreground transition',
            'hover:border-border hover:bg-muted hover:text-foreground',
          )}
          aria-label="Open command palette"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Search anything</span>
          <kbd className="ml-2 hidden items-center gap-0.5 rounded border border-border bg-background/70 px-1 py-0.5 font-mono text-[9px] text-muted-foreground sm:flex">
            <Command className="h-2.5 w-2.5" />K
          </kbd>
        </button>

        <ThemeToggle />
        <NotificationsMenu />
        <div className="mx-1 h-6 w-px bg-border/80" />
        <UserMenu />
      </div>
    </header>
  );
}
