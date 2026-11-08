import type { LucideIcon } from 'lucide-react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  trend?: { value: number; label?: string } | null;
  accent?: 'emerald' | 'gold' | 'sky' | 'rose';
  className?: string;
}

const accentMap = {
  emerald: 'text-primary bg-primary/10 border-primary/20',
  gold: 'text-gold bg-gold/10 border-gold/20',
  sky: 'text-info bg-info/10 border-info/20',
  rose: 'text-destructive bg-destructive/10 border-destructive/20',
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  trend,
  accent = 'emerald',
  className,
}: StatCardProps) {
  const positive = (trend?.value ?? 0) >= 0;

  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-2xl border border-border/80 bg-card p-5 shadow-luxe transition-all duration-300 hover:-translate-y-0.5 hover:border-border',
        className,
      )}
    >
      <div className="absolute -right-8 -top-10 h-28 w-28 rounded-full bg-primary/5 blur-2xl transition-opacity group-hover:opacity-100" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            {label}
          </p>
          <p className="font-display text-3xl font-medium tracking-tight text-foreground">{value}</p>
        </div>
        {Icon ? (
          <div className={cn('flex h-10 w-10 items-center justify-center rounded-xl border', accentMap[accent])}>
            <Icon className="h-5 w-5" strokeWidth={1.7} />
          </div>
        ) : null}
      </div>
      <div className="relative mt-3 flex items-center gap-2 text-xs">
        {trend ? (
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold',
              positive ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive',
            )}
          >
            {positive ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {Math.abs(trend.value).toFixed(1)}%
          </span>
        ) : null}
        {trend?.label ? <span className="text-muted-foreground">{trend.label}</span> : null}
        {!trend && hint ? <span className="text-muted-foreground">{hint}</span> : null}
      </div>
    </div>
  );
}
