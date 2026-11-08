import { cn } from '@/lib/utils';
import { titleCase } from '@/lib/format';

type Tone = 'emerald' | 'gold' | 'rose' | 'sky' | 'neutral' | 'violet';

const toneStyles: Record<Tone, string> = {
  emerald: 'border-primary/25 bg-primary/10 text-primary',
  gold: 'border-gold/30 bg-gold/10 text-gold',
  rose: 'border-destructive/25 bg-destructive/10 text-destructive',
  sky: 'border-info/25 bg-info/10 text-info',
  neutral: 'border-border bg-muted/60 text-muted-foreground',
  violet: 'border-violet-500/25 bg-violet-500/10 text-violet-400',
};

const statusTones: Record<string, Tone> = {
  // conversations
  OPEN: 'emerald',
  PENDING: 'gold',
  RESOLVED: 'neutral',
  // priorities
  LOW: 'neutral',
  NORMAL: 'sky',
  HIGH: 'gold',
  URGENT: 'rose',
  // messages
  DRAFT: 'neutral',
  QUEUED: 'sky',
  SENDING: 'sky',
  SENT: 'sky',
  DELIVERED: 'emerald',
  READ: 'violet',
  FAILED: 'rose',
  CANCELLED: 'neutral',
  SKIPPED: 'neutral',
  // templates / campaigns
  APPROVED: 'emerald',
  REJECTED: 'rose',
  PAUSED: 'gold',
  DISABLED: 'neutral',
  UNKNOWN: 'neutral',
  SCHEDULED: 'sky',
  RUNNING: 'emerald',
  COMPLETED: 'violet',
  // workflows
  ACTIVE: 'emerald',
  INACTIVE: 'neutral',
  // team
  ONLINE: 'emerald',
  AWAY: 'gold',
  OFFLINE: 'neutral',
  INVITED: 'sky',
  SUSPENDED: 'rose',
  // consent
  OPTED_IN: 'emerald',
  OPTED_OUT: 'rose',
  // tasks
  IN_PROGRESS: 'sky',
  DONE: 'emerald',
  // whatsapp
  CONNECTED: 'emerald',
  UNCONFIGURED: 'neutral',
  PENDING_VERIFICATION: 'gold',
  ERROR: 'rose',
};

export function StatusBadge({
  status,
  tone,
  dot = true,
  className,
}: {
  status: string;
  tone?: Tone;
  dot?: boolean;
  className?: string;
}) {
  const resolved = tone ?? statusTones[status.toUpperCase()] ?? 'neutral';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]',
        toneStyles[resolved],
        className,
      )}
    >
      {dot ? (
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full bg-current',
            status.toUpperCase() === 'RUNNING' && 'animate-pulse',
          )}
        />
      ) : null}
      {titleCase(status)}
    </span>
  );
}
