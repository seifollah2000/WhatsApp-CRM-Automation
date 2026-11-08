import Link from 'next/link';
import { cn } from '@/lib/utils';

export function BrandMark({ className, size = 'md' }: { className?: string; size?: 'sm' | 'md' | 'lg' }) {
  const dimensions = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  const icon = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary via-primary to-emerald-700 text-primary-foreground shadow-[0_10px_30px_-12px_hsl(var(--primary)/0.8)]',
        dimensions,
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className={icon} aria-hidden>
        <path
          d="M4 12.2c0-4.3 3.6-7.7 8-7.7s8 3.4 8 7.7-3.6 7.7-8 7.7c-.9 0-1.8-.1-2.6-.4L5.2 20.5l1-3.1A7.5 7.5 0 0 1 4 12.2Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M8.4 10.4h.01M12 10.4h.01M15.6 10.4h.01"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-gold" />
    </div>
  );
}

export function Brand({ href = '/dashboard', compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="group flex items-center gap-3">
      <BrandMark />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[1.35rem] font-medium tracking-tight text-foreground">
            Noir<span className="text-gold">.</span>
          </span>
          <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
            WhatsApp CRM
          </span>
        </span>
      ) : null}
    </Link>
  );
}
