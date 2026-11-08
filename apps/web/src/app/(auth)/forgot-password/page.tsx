'use client';

import * as React from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, Loader2, Mail } from 'lucide-react';
import type { z } from 'zod';
import { forgotPasswordSchema } from '@wa-crm/validation';
import { api, errorMessage } from '@/lib/api-client';
import { AuthHeading, Field, FormAlert } from '@/components/auth/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type ForgotValues = z.input<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);

  const form = useForm<ForgotValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/auth/forgot-password', values, { skipAuth: true });
      setEmail(values.email);
      setSent(true);
    } catch (error) {
      setFormError(errorMessage(error));
    }
  });

  if (sent) {
    return (
      <div>
        <AuthHeading
          eyebrow="Check your inbox"
          title="A reset link is on its way."
          description="For your security the link expires in 60 minutes. If it doesn't arrive, check spam or try again."
        />
        <div className="rounded-2xl border border-primary/20 bg-primary/[0.06] p-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-primary" />
            <div className="space-y-1 text-sm">
              <p className="font-medium text-foreground">Request accepted for {email}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                We never reveal whether an account exists. If it does, the message will arrive
                shortly.
              </p>
            </div>
          </div>
        </div>
        <div className="mt-6 flex flex-col gap-3">
          <Button asChild variant="outline" className="h-11">
            <Link href="/login">
              <ArrowLeft className="h-4 w-4" />
              Back to sign in
            </Link>
          </Button>
          <button
            type="button"
            onClick={() => setSent(false)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Use a different email
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading
        eyebrow="Recovery"
        title="Lost the key?"
        description="Enter the email tied to your workspace and we'll send a single-use reset link."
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
        <Button type="submit" size="lg" className="h-11 w-full" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Send reset link
        </Button>
      </form>
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Remembered it?{' '}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Return to sign in
        </Link>
      </p>
    </div>
  );
}
