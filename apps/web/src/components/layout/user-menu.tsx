'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, Settings, ShieldCheck, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { useAuthStore, useActiveTenant } from '@/lib/auth-store';
import { api, errorMessage } from '@/lib/api-client';
import { initials, titleCase } from '@/lib/format';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function UserMenu() {
  const user = useAuthStore((state) => state.user);
  const tenant = useActiveTenant();
  const clearSession = useAuthStore((state) => state.clearSession);
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  const signOut = async () => {
    setBusy(true);
    try {
      await api.post('/auth/logout');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      clearSession();
      setBusy(false);
      router.replace('/login');
      router.refresh();
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-10 gap-2 rounded-full pl-1 pr-2 hover:bg-muted"
          aria-label="Account menu"
        >
          <Avatar className="h-8 w-8 border border-border/70">
            <AvatarFallback className="bg-gradient-to-br from-primary/20 to-gold/20 text-[11px] font-semibold text-foreground">
              {initials(user?.name)}
            </AvatarFallback>
          </Avatar>
          <span className="hidden items-center gap-1.5 text-left lg:flex">
            <span className="max-w-28 truncate text-xs font-semibold">{user?.name ?? 'Account'}</span>
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="space-y-0.5">
          <span className="block text-sm font-semibold">{user?.name ?? 'Account'}</span>
          <span className="block truncate text-[11px] font-normal text-muted-foreground">
            {user?.email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="px-2 py-1.5 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          {tenant ? `${tenant.name} · ${titleCase(tenant.role)}` : 'No workspace'}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings?tab=profile">
            <UserRound className="h-4 w-4" />
            My profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings className="h-4 w-4" />
            Workspace settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings?tab=security">
            <ShieldCheck className="h-4 w-4" />
            Security & sessions
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            void signOut();
          }}
          disabled={busy}
          className="text-destructive focus:text-destructive"
        >
          <LogOut className="h-4 w-4" />
          {busy ? 'Signing out…' : 'Sign out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
