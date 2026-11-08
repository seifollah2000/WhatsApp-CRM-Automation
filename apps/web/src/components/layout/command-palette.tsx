'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import {
  ArrowRight,
  Search,
  MessageSquarePlus,
  Users,
  Send,
  ChartNoAxesCombined,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { usePermissions } from '@/lib/auth-store';
import { QUICK_LINKS } from './nav-config';
import type { Permission } from '@wa-crm/shared-types';

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { can } = usePermissions();

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const allowed = QUICK_LINKS.filter(
    (item) => !item.permissions || item.permissions.some((permission: Permission) => can(permission)),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <Command
          loop
          className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.2em] [&_[cmdk-group-heading]]:text-muted-foreground"
        >
          <div className="flex items-center gap-2 border-b border-border/70 px-4">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Command.Input
              autoFocus
              placeholder="Search pages, actions and people…"
              className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
              ESC
            </kbd>
          </div>
          <Command.List className="max-h-96 overflow-y-auto p-2 scrollbar-slim">
            <Command.Empty className="px-4 py-10 text-center text-sm text-muted-foreground">
              Nothing matched that search.
            </Command.Empty>
            <Command.Group heading="Navigate">
              {allowed.map((item) => (
                <Command.Item
                  key={item.href}
                  value={`${item.label} ${item.href}`}
                  onSelect={() => go(item.href)}
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-foreground data-[selected=true]:bg-muted"
                >
                  <item.icon className="h-4 w-4 text-muted-foreground" />
                  {item.label}
                  <ArrowRight className="ml-auto h-3.5 w-3.5 opacity-0 transition-opacity group-data-[selected=true]:opacity-100" />
                </Command.Item>
              ))}
            </Command.Group>
            <Command.Group heading="Create">
              {can('inbox:read') ? (
                <Command.Item
                  value="open inbox"
                  onSelect={() => go('/inbox')}
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm data-[selected=true]:bg-muted"
                >
                  <MessageSquarePlus className="h-4 w-4 text-muted-foreground" />
                  Open shared inbox
                </Command.Item>
              ) : null}
              {can('contacts:write') ? (
                <Command.Item
                  value="add contact new"
                  onSelect={() => go('/contacts?new=1')}
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm data-[selected=true]:bg-muted"
                >
                  <Users className="h-4 w-4 text-muted-foreground" />
                  Add a contact
                </Command.Item>
              ) : null}
              {can('campaigns:write') ? (
                <Command.Item
                  value="new campaign"
                  onSelect={() => go('/campaigns?new=1')}
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm data-[selected=true]:bg-muted"
                >
                  <Send className="h-4 w-4 text-muted-foreground" />
                  Launch a campaign
                </Command.Item>
              ) : null}
              {can('analytics:read') ? (
                <Command.Item
                  value="analytics report"
                  onSelect={() => go('/analytics')}
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm data-[selected=true]:bg-muted"
                >
                  <ChartNoAxesCombined className="h-4 w-4 text-muted-foreground" />
                  Read the analytics report
                </Command.Item>
              ) : null}
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
