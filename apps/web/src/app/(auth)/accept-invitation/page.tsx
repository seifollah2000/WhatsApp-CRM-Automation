'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Loader2, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import type { z } from 'zod';
import { acceptInvitationSchema } from '@wa-crm/validation';
import type { AuthSession } from '@wa-crm/shared-types';
import { api, errorMessage, fieldErrors } from '@/lib/api-client';
import { useAuthStore } from '@/lib/auth-store';
import { AuthHeading, Field, FormAlert } from '@/components/auth/field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import Link from 'next/link';

type InviteValues = z.input<typeof acceptInvitationSchema>;

function AcceptInvitationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const setSession = useAuthStore((state) => state.setSession);
  const [formError, setFormError] = React.useState<string | null>(null);

  const form = useForm<InviteValues>({
    resolver: zodResolver(acceptInvitationSchema),
    defaultValues: { token, name: '', password: undefined },
  });

  React.useEffect(() => {
    if (token) form.setValue('token', token);
  }, [token, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const session = await api.post<AuthSession>(
        '/auth/accept-invitation',
        { token: values.token, name: values.name || undefined, password: values.password || undefined },
        { skipAuth: true },
      );
      setSession(session);
      toast.success('Welcome to the team.');
      router.replace('/dashboard');
      router.refresh();
    } catch (error) {
      const fields = fieldErrors(error);
      for (const [field, message] of Object.entries(fields)) {
        form.setError(field as keyof InviteValues, { message });
      }
      if (Object.keys(fields).length === 0) setFormError(errorMessage(error));
    }
  });

  if (!token) {
    return (
      <div>
        <AuthHeading
          eyebrow="Invitation"
          title="This invitation is incomplete."
          description="Ask your workspace owner to send a fresh invitation, then open the newest email."
        />
        <Button asChild className="h-11 w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading
        eyebrow="You're invited"
        title="Join the workspace."
        description="If you already have an account, leave the password blank — we'll link this invitation to it."
      />
      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        {formError ? <FormAlert>{formError}</FormAlert> : null}
        <Field label="Full name" htmlFor="name" error={form.formState.errors.name?.message}>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="name"
              autoComplete="name"
              placeholder="Your name"
              className="h-11 pl-10"
              {...form.register('name')}
            />
          </div>
        </Field>
        <Field
          label="Create a password (optional)"
          htmlFor="password"
          error={form.formState.errors.password?.message}
          hint="Only for new accounts"
        >
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 10 characters"
              className="h-11 pl-10"
              {...form.register('password')}
            />
          </div>
        </Field>
        <Button type="submit" className="h-11 w-full" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Accept invitation
        </Button>
      </form>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <React.Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-muted" />}>
      <AcceptInvitationContent />
    </React.Suspense>
  );
}
