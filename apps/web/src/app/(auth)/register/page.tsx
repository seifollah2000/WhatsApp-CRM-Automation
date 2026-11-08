'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Eye, EyeOff, Loader2, Mail, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import type { z } from 'zod';
import { registerSchema } from '@wa-crm/validation';
import type { AuthSession } from '@wa-crm/shared-types';
import { api, errorMessage, fieldErrors } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';
import { AuthHeading, Field, FormAlert } from '@/components/auth/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type RegisterValues = z.input<typeof registerSchema>;

function strength(password: string): { score: number; label: string } {
  let score = 0;
  if (password.length >= 10) score += 1;
  if (/[a-z]/.test(password)) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  const labels = ['Too short', 'Fragile', 'Fair', 'Strong', 'Exceptional'];
  return { score, label: labels[Math.min(score, 4)] ?? 'Fragile' };
}

export default function RegisterPage() {
  const router = useRouter();
  const setSession = useAuthStore((state) => state.setSession);
  const [showPassword, setShowPassword] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      organizationName: '',
      acceptTerms: false as unknown as true,
    },
  });

  const password = form.watch('password') ?? '';
  const meter = strength(password);

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const session = await api.post<AuthSession>('/auth/register', values, { skipAuth: true });
      setSession(session);
      toast.success('Your workspace is ready.');
      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      const fields = fieldErrors(error);
      for (const [field, message] of Object.entries(fields)) {
        form.setError(field as keyof RegisterValues, { message });
      }
      if (Object.keys(fields).length === 0) setFormError(errorMessage(error));
    }
  });

  return (
    <div>
      <AuthHeading
        eyebrow="Begin"
        title="Create your workspace."
        description="One considered place for your team, your customers and every conversation between them."
      />

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError ? <FormAlert>{formError}</FormAlert> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name" htmlFor="name" error={form.formState.errors.name?.message}>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="name"
                autoComplete="name"
                placeholder="Amelia Hart"
                className="h-11 pl-10"
                {...form.register('name')}
              />
            </div>
          </Field>
          <Field
            label="Workspace"
            htmlFor="organizationName"
            error={form.formState.errors.organizationName?.message}
          >
            <div className="relative">
              <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="organizationName"
                placeholder="Atelier & Co."
                className="h-11 pl-10"
                {...form.register('organizationName')}
              />
            </div>
          </Field>
        </div>

        <Field label="Work email" htmlFor="email" error={form.formState.errors.email?.message}>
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
          hint="10+ characters with case and a number"
        >
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Craft a strong password"
              className="h-11 pr-11"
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
          {password ? (
            <div className="flex items-center gap-2 pt-1">
              <div className="flex flex-1 gap-1">
                {Array.from({ length: 5 }).map((_, index) => (
                  <span
                    key={index}
                    className={cn(
                      'h-1 flex-1 rounded-full transition-colors',
                      index < meter.score
                        ? meter.score <= 2
                          ? 'bg-destructive'
                          : meter.score === 3
                            ? 'bg-gold'
                            : 'bg-primary'
                        : 'bg-border',
                    )}
                  />
                ))}
              </div>
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {meter.label}
              </span>
            </div>
          ) : null}
        </Field>

        <label className="flex cursor-pointer items-start gap-2.5 text-[11px] leading-relaxed text-muted-foreground">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded border-input accent-[hsl(var(--primary))]"
            {...form.register('acceptTerms')}
          />
          <span>
            I agree to the{' '}
            <Link href="/#terms" className="text-foreground underline underline-offset-2">
              terms of service
            </Link>{' '}
            and{' '}
            <Link href="/#privacy" className="text-foreground underline underline-offset-2">
              privacy policy
            </Link>
            .
          </span>
        </label>
        {form.formState.errors.acceptTerms ? (
          <p className="text-[11px] font-medium text-destructive">
            {form.formState.errors.acceptTerms.message}
          </p>
        ) : null}

        <Button type="submit" size="lg" className="h-11 w-full" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {form.formState.isSubmitting ? 'Preparing your studio…' : 'Create workspace'}
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Already have a workspace?{' '}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
