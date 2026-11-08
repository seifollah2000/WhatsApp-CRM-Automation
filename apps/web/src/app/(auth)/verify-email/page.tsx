'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api-client';
import { AuthHeading, FormAlert } from '@/components/auth/field';
import { Button } from '@/components/ui/button';

type State = 'idle' | 'verifying' | 'verified' | 'error';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [state, setState] = React.useState<State>('idle');
  const [message, setMessage] = React.useState('');

  const verify = React.useCallback(async () => {
    if (!token) {
      setState('error');
      setMessage('This verification link is missing its token.');
      return;
    }
    setState('verifying');
    try {
      await api.post('/auth/verify-email', { token }, { skipAuth: true });
      setState('verified');
    } catch (error) {
      setState('error');
      setMessage(errorMessage(error));
    }
  }, [token]);

  React.useEffect(() => {
    if (state === 'idle') void verify();
  }, [state, verify]);

  return (
    <div>
      <AuthHeading
        eyebrow="Verification"
        title={state === 'verified' ? 'Email confirmed.' : 'Confirming your email.'}
        description="Verified addresses keep your workspace secure and make password recovery reliable."
      />

      {state === 'verifying' ? (
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-muted/30 p-5">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Checking your verification token…</p>
        </div>
      ) : null}

      {state === 'verified' ? (
        <div className="space-y-6">
          <div className="flex items-start gap-3 rounded-2xl border border-primary/20 bg-primary/[0.06] p-5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 text-primary" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">Your email is verified</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                You can now sign in and invite your team.
              </p>
            </div>
          </div>
          <Button asChild className="h-11 w-full">
            <Link href="/login">Continue to sign in</Link>
          </Button>
        </div>
      ) : null}

      {state === 'error' ? (
        <div className="space-y-5">
          <FormAlert>{message}</FormAlert>
          <Button className="h-11 w-full" onClick={() => void verify()}>
            Try again
          </Button>
          <Button asChild variant="outline" className="h-11 w-full">
            <Link href="/login">
              <MailCheck className="h-4 w-4" />
              Back to sign in
            </Link>
          </Button>
        </div>
      ) : null}

      <p className="mt-6 flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
        <AlertCircle className="h-3.5 w-3.5" />
        Links expire after 24 hours for your protection.
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <React.Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-muted" />}>
      <VerifyEmailContent />
    </React.Suspense>
  );
}
