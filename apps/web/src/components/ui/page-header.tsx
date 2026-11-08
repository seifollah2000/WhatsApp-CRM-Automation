import { cn } from '@/lib/utils';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ eyebrow, title, description, actions, className }: PageHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-5 border-b border-border/70 pb-7 md:flex-row md:items-end md:justify-between',
        className,
      )}
    >
      <div className="space-y-2">
        {eyebrow ? (
          <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.32em] text-gold">
            <span className="h-px w-6 bg-gold/70" />
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-display text-3xl font-medium leading-tight tracking-tight text-foreground md:text-[2.5rem]">
          {title}
        </h1>
        {description ? (
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
