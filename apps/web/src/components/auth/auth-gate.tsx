'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';
import { BrandMark } from '@/components/layout/brand';

function Splash() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background">
      <div className="absolute inset-0 luxe-grid opacity-60" />
      <div className="absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-primary/20 blur-[120px]" />
      <div className="absolute bottom-0 right-1/4 h-72 w-72 rounded-full bg-gold/10 blur-[100px]" />
      <div className="relative flex flex-col items-center gap-6">
        <div className="animate-pulse-ring rounded-2xl">
          <BrandMark size="lg" />
        </div>
        <div className="space-y-1.5 text-center">
          <p className="font-display text-2xl tracking-tight text-foreground">
            Noir<span className="text-gold">.</span>
          </p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.32em] text-muted-foreground">
            Opening your workspace
          </p>
        </div>
        <div className="h-px w-40 overflow-hidden rounded-full bg-border">
          <div className="h-full w-1/2 animate-shimmer bg-gradient-to-r from-transparent via-gold to-transparent" />
        </div>
      </div>
    </div>
  );
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const status = useAuthStore((state) => state.status);
  const pathname = usePathname();
  const router = useRouter();

  React.useEffect(() => {
    if (useAuthStore.getState().status !== 'idle') return;

    let cancelled = false;
    useAuthStore.getState().setLoading();

    void api.refresh().then((token) => {
      if (cancelled) return;
      if (!token && useAuthStore.getState().status !== 'authenticated') {
        useAuthStore.getState().clearSession();
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    if (status !== 'unauthenticated') return;
    const next = pathname && pathname !== '/login' ? `?next=${encodeURIComponent(pathname)}` : '';
    router.replace(`/login${next}`);
  }, [status, pathname, router]);

  if (status !== 'authenticated') return <Splash />;

  return <>{children}</>;
}
