'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export function FormField({
  label,
  htmlFor,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  error?: string | null;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"
      >
        {label}
      </label>
      {children}
      {error ? <p className="text-[11px] font-medium text-destructive">{error}</p> : null}
      {!error && hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function FormRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn('grid gap-4 sm:grid-cols-2', className)}>{children}</div>;
}

/** A labelled value with a leading icon, used in detail panels. */
export function DetailLine({
  icon: Icon,
  label,
  value,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  label?: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 text-xs">
      {Icon ? <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : null}
      <div className="min-w-0 flex-1">
        {label ? (
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {label}
          </p>
        ) : null}
        <div className="break-words text-foreground">{value}</div>
      </div>
    </div>
  );
}
