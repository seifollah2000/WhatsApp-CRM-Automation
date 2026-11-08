'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2, LockKeyhole, Mail } from 'lucide-react';
import { toast } from 'sonner';
import type { z } from 'zod';
import { loginSchema } from '@wa-crm/validation';
import type { AuthSession } from '@wa-crm/shared-types';
import { api, errorMessage, fieldErrors } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';
import { AuthHeading, Field, FormAlert } from '@/components/auth/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type LoginValues = z.input<typeof loginSchema>;

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setSession = useAuthStore((state) => state.setSession);
  const status = useAuthStore((state) => state.status);
  const [showPassword, setShowPassword] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const nextPath = React.useMemo(() => {
    const next = searchParams.get('next');
    return next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
  }, [searchParams]);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', rememberMe: true },
  });

  React.useEffect(() => {
    if (status === 'authenticated') router.replace(nextPath);
  }, [status, router, nextPath]);

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const session = await api.post<AuthSession>('/auth/login', values, { skipAuth: true });
      setSession(session);
      toast.success(`Welcome back, ${session.user.name.split(' ')[0]}`);
      router.replace(nextPath);
      router.refresh();
    } catch (error) {
      const fields = fieldErrors(error);
      for (const [field, message] of Object.entries(fields)) {
        form.setError(field as keyof LoginValues, { message });
      }
      if (Object.keys(fields).length === 0) setFormError(errorMessage(error));
    }
  });

  return (
    <div>
      <AuthHeading
        eyebrow="Welcome back"
        title="Sign in to your studio."
        description="Your conversations, campaigns and team are waiting exactly where you left them."
      />

      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        {formError ? <FormAlert>{formError}</FormAlert> : null}

        <Field label="Email address" htmlFor="email" error={form.formState.errors.email?.message}>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              className="h-11 pl-10"
              {...form.register('email')}
            />
          </div>
        </Field>

        <Field
          label="Password"
          htmlFor="password"
          error={form.formState.errors.password?.message}
          hint={
            <Link href="/forgot-password" className="text-primary hover:underline">
              Forgot password?
            </Link>
          }
        >
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              className="h-11 pl-10 pr-11"
              {...form.register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition hover:text-foreground"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-input accent-[hsl(var(--primary))]"
            {...form.register('rememberMe')}
          />
          Keep me signed in on this device
        </label>

        <Button
          type="submit"
          size="lg"
          className="h-11 w-full"
          disabled={form.formState.isSubmitting}
        >
          {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {form.formState.isSubmitting ? 'Signing in…' : 'Enter workspace'}
        </Button>
      </form>

      <p className="mt-7 text-center text-xs text-muted-foreground">
        New to Noir?{' '}
        <Link href="/register" className="font-semibold text-primary hover:underline">
          Create your workspace
        </Link>
      </p>

      {process.env.NODE_ENV !== 'production' ? (
        <div className="mt-8 rounded-xl border border-border/70 bg-muted/40 p-3.5">
          <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Development access
          </p>
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">
            owner@demo.local · Demo1234!
          </p>
        </div>
      ) : null}
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-muted" />}>
      <LoginContent />
    </React.Suspense>
  );
}
