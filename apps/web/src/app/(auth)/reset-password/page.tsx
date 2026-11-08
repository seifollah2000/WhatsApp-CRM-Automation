'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { z } from 'zod';
import { resetPasswordSchema } from '@wa-crm/validation';
import { api, errorMessage, fieldErrors } from '@/lib/api-client';
import { AuthHeading, Field, FormAlert } from '@/components/auth/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type ResetValues = z.input<typeof resetPasswordSchema>;

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [done, setDone] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);

  const form = useForm<ResetValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token, password: '', confirmPassword: '' },
  });

  React.useEffect(() => {
    if (token) form.setValue('token', token);
  }, [token, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/auth/reset-password', values, { skipAuth: true });
      setDone(true);
      toast.success('Password updated. You can sign in now.');
    } catch (error) {
      const fields = fieldErrors(error);
      for (const [field, message] of Object.entries(fields)) {
        form.setError(field as keyof ResetValues, { message });
      }
      if (Object.keys(fields).length === 0) setFormError(errorMessage(error));
    }
  });

  if (!token) {
    return (
      <div>
        <AuthHeading
          eyebrow="Invalid link"
          title="This reset link is incomplete."
          description="Request a fresh link and make sure you open the most recent email."
        />
        <Button asChild className="h-11 w-full">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    );
  }

  if (done) {
    return (
      <div>
        <AuthHeading
          eyebrow="All set"
          title="Your password has been renewed."
          description="For security, every other session has been signed out. Use your new password to continue."
        />
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-primary/20 bg-primary/[0.06] p-5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 text-primary" />
          <p className="text-sm text-muted-foreground">The new password is active immediately.</p>
        </div>
        <Button className="h-11 w-full" onClick={() => router.push('/login')}>
          Sign in
        </Button>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading
        eyebrow="New key"
        title="Set a new password."
        description="Choose something only you know. Ten characters or more, with a number and mixed case."
      />
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        {formError ? <FormAlert>{formError}</FormAlert> : null}
        <Field label="New password" htmlFor="password" error={form.formState.errors.password?.message}>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              className="h-11 pr-11"
              placeholder="New password"
              {...form.register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>
        <Field
          label="Confirm password"
          htmlFor="confirmPassword"
          error={form.formState.errors.confirmPassword?.message}
        >
          <Input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            className="h-11"
            placeholder="Repeat the password"
            {...form.register('confirmPassword')}
          />
        </Field>
        <Button type="submit" className="h-11 w-full" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Update password
        </Button>
      </form>
      <Link
        href="/login"
        className="mt-6 flex items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to sign in
      </Link>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <React.Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-muted" />}>
      <ResetPasswordContent />
    </React.Suspense>
  );
}
