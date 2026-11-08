'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, X } from 'lucide-react';
import { usePermissions } from '@/lib/auth-store';
import { cn } from '@/lib/utils';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Brand } from './brand';
import { NAV_GROUPS } from './nav-config';
import { WorkspaceSwitcher } from './workspace-switcher';

export function MobileNav({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const { can } = usePermissions();

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 lg:hidden" />
        <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 flex w-[300px] flex-col border-r border-sidebar-border bg-sidebar p-4 shadow-2xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left lg:hidden">
          <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
          <div className="flex items-center justify-between">
            <Brand />
            <DialogPrimitive.Close className="rounded-md p-1.5 text-muted-foreground hover:bg-muted">
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="mt-4">
            <WorkspaceSwitcher />
          </div>
          <nav className="mt-5 flex-1 space-y-5 overflow-y-auto scrollbar-slim">
            {NAV_GROUPS.map((group) => {
              const items = group.items.filter(
                (item) => !item.permissions || item.permissions.some((permission) => can(permission)),
              );
              if (items.length === 0) return null;
              return (
                <div key={group.label} className="space-y-1">
                  <p className="px-2.5 text-[9px] font-semibold uppercase tracking-[0.28em] text-muted-foreground/70">
                    {group.label}
                  </p>
                  {items.map((item) => {
                    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => onOpenChange(false)}
                        className={cn(
                          'flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-medium transition',
                          active
                            ? 'bg-sidebar-accent text-foreground'
                            : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground',
                        )}
                      >
                        <item.icon className={cn('h-[18px] w-[18px]', active && 'text-primary')} />
                        {item.label}
                        {active ? <ChevronRight className="ml-auto h-4 w-4 text-gold" /> : null}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </nav>
          <p className="border-t border-sidebar-border pt-3 text-[10px] text-muted-foreground">
            Noir CRM · Meta WhatsApp Cloud API
          </p>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
