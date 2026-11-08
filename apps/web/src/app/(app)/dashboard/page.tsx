'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  CheckCheck,
  CircleGauge,
  Clock3,
  Inbox,
  MessagesSquare,
  RefreshCw,
  Send,
  Sparkles,
  UserRoundPlus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardSummaryDto } from '@wa-crm/shared-types';
import { api } from '@/lib/api-client';
import { useAuthStore, usePermissions } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';
import {
  formatCompact,
  formatDuration,
  formatNumber,
  formatPercent,
  formatRelative,
  formatShortDay,
  initials,
  percentOf,
} from '@/lib/format';
import { PageContainer } from '@/components/layout/page-container';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorPanel, Panel } from '@/components/app/panel';
import { cn } from '@/lib/utils';

interface ChartTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ name?: string; dataKey?: string | number; value?: number; color?: string }>;
}

function ChartTooltip({ active, label, payload }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-xl border border-border/80 bg-popover/95 px-3 py-2 text-xs shadow-xl backdrop-blur-md">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </p>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={String(entry.dataKey ?? entry.name)} className="flex items-center gap-2">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: entry.color ?? 'hsl(var(--primary))' }}
            />
            <span className="capitalize text-muted-foreground">{entry.name}</span>
            <span className="ml-auto font-semibold text-foreground">{entry.value ?? 0}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FunnelRow({
  label,
  value,
  total,
  tone,
}: {
  label: string;
  value: number;
  total: number;
  tone: string;
}) {
  const width = Math.max(percentOf(value, total || 1), value > 0 ? 4 : 0);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold text-foreground">{formatNumber(value)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const { can } = usePermissions();
  const [days] = React.useState(30);

  const dashboardQuery = useQuery({
    queryKey: queryKeys.dashboard(days),
    queryFn: () => api.get<DashboardSummaryDto>('/analytics/dashboard', { query: { days } }),
    refetchInterval: 60_000,
  });

  const data = dashboardQuery.data;
  const firstName = user?.name?.split(' ')[0] ?? 'there';
  const totalMessages = data ? data.messages.inbound + data.messages.outbound : 0;
  const deliveryRate = data?.messages.outbound
    ? percentOf(data.messages.delivered + data.messages.read, data.messages.outbound)
    : 0;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Command centre"
        title={`Welcome back, ${firstName}.`}
        description="A quiet, live read on your conversations, your campaigns and the team holding it all together."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void dashboardQuery.refetch()}
              disabled={dashboardQuery.isFetching}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', dashboardQuery.isFetching && 'animate-spin')} />
              Refresh
            </Button>
            {can('analytics:read') ? (
              <Button asChild size="sm" className="gap-1.5">
                <Link href="/analytics">
                  Read the report
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      {dashboardQuery.isError ? (
        <ErrorPanel className="mt-6" error={dashboardQuery.error} onRetry={() => void dashboardQuery.refetch()} />
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'Open conversations',
            value: data ? formatNumber(data.conversations.open) : '—',
            hint: data ? `${formatNumber(data.conversations.unassigned)} unassigned` : 'Loading…',
            icon: Inbox,
            accent: 'emerald' as const,
          },
          {
            label: 'Messages exchanged',
            value: data ? formatCompact(totalMessages) : '—',
            hint: data ? `${formatCompact(data.messages.inbound)} in · ${formatCompact(data.messages.outbound)} out` : 'Loading…',
            icon: MessagesSquare,
            accent: 'gold' as const,
          },
          {
            label: 'New contacts',
            value: data ? formatNumber(data.contacts.newInRange) : '—',
            hint: data ? `${formatNumber(data.contacts.optedIn)} opted in overall` : 'Loading…',
            icon: UserRoundPlus,
            accent: 'sky' as const,
          },
          {
            label: 'Median first reply',
            value: data ? formatDuration(data.responseTime.medianSeconds) : '—',
            hint: data ? `${formatNumber(data.responseTime.sampleSize)} samples` : 'Loading…',
            icon: Clock3,
            accent: 'rose' as const,
          },
        ].map((stat) => (
          <StatCard key={stat.label} {...stat} />
        ))}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel
          title="Conversation volume"
          description={`Inbound and outbound messages across the last ${days} days.`}
          action={
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
              Live
            </span>
          }
          contentClassName="p-4 pt-2"
        >
          <div className="h-[300px] w-full">
            {data ? (
              <ResponsiveAreaChart series={data.series} />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                Loading the series…
              </div>
            )}
          </div>
        </Panel>

        <div className="grid gap-4">
          <Panel title="Conversation state" description="Where attention is needed right now.">
            <div className="space-y-4">
              <FunnelRow
                label="Open"
                value={data?.conversations.open ?? 0}
                total={data?.conversations.total ?? 0}
                tone="bg-gradient-to-r from-primary to-emerald-400"
              />
              <FunnelRow
                label="Pending"
                value={data?.conversations.pending ?? 0}
                total={data?.conversations.total ?? 0}
                tone="bg-gradient-to-r from-gold to-amber-300"
              />
              <FunnelRow
                label="Resolved"
                value={data?.conversations.resolved ?? 0}
                total={data?.conversations.total ?? 0}
                tone="bg-gradient-to-r from-muted-foreground/60 to-muted-foreground/30"
              />
              <FunnelRow
                label="Unassigned"
                value={data?.conversations.unassigned ?? 0}
                total={data?.conversations.total ?? 0}
                tone="bg-gradient-to-r from-destructive to-rose-400"
              />
            </div>
          </Panel>

          <Panel
            title="Delivery quality"
            description="Outbound messages in the selected window."
            contentClassName="p-5 pt-3"
          >
            <div className="flex items-end justify-between">
              <div>
                <p className="font-display text-4xl font-light tracking-tight text-foreground">
                  {formatPercent(deliveryRate)}
                </p>
                <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  delivered or read
                </p>
              </div>
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
                <CircleGauge className="h-6 w-6" strokeWidth={1.6} />
              </div>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary via-emerald-400 to-gold"
                style={{ width: `${Math.min(deliveryRate, 100)}%` }}
              />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3 text-center">
              {[
                { label: 'Delivered', value: data?.messages.delivered ?? 0 },
                { label: 'Read', value: data?.messages.read ?? 0 },
                { label: 'Failed', value: data?.messages.failed ?? 0 },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-border/60 bg-muted/30 px-2 py-2">
                  <p className="font-display text-lg text-foreground">{formatCompact(item.value)}</p>
                  <p className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                    {item.label}
                  </p>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel
          title="Agent performance"
          description="Assigned, resolved and reply speed."
          action={
            can('team:read') ? (
              <Button asChild variant="ghost" size="sm" className="text-[11px]">
                <Link href="/team">
                  Team
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </Button>
            ) : null
          }
        >
          {data && data.agentPerformance.length > 0 ? (
            <div className="space-y-3">
              {data.agentPerformance.slice(0, 5).map((agent, index) => (
                <div
                  key={agent.userId}
                  className="flex items-center gap-3 rounded-xl border border-transparent px-1 py-1.5 transition hover:border-border/70 hover:bg-muted/30"
                >
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/70 bg-gradient-to-br from-primary/15 to-gold/15 text-[11px] font-semibold text-foreground">
                    {initials(agent.name)}
                    {index === 0 ? (
                      <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-gold text-[8px] font-bold text-gold-foreground">
                        1
                      </span>
                    ) : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-foreground">{agent.name}</p>
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {formatDuration(agent.averageResponseSeconds)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-primary to-emerald-400"
                          style={{ width: `${Math.min(percentOf(agent.resolved, agent.assigned || 1), 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] tabular-nums text-muted-foreground">
                        {agent.resolved}/{agent.assigned}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={CheckCheck}
              title="No agent activity yet"
              description="Resolved conversations will begin to rank the team here."
              className="border-0 bg-transparent py-8"
            />
          )}
        </Panel>

        <Panel title="Campaign pulse" description="Delivery across every campaign.">
          {data && data.campaigns.total > 0 ? (
            <div className="space-y-4">
              <div className="flex items-end justify-between rounded-xl border border-gold/20 bg-gold/[0.06] px-4 py-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.16em] text-gold">Running now</p>
                  <p className="font-display text-3xl text-foreground">{data.campaigns.running}</p>
                </div>
                <Send className="h-5 w-5 text-gold" />
              </div>
              {[
                { label: 'Sent', value: data.campaigns.sent, tone: 'bg-info' },
                { label: 'Delivered', value: data.campaigns.delivered, tone: 'bg-primary' },
                { label: 'Read', value: data.campaigns.read, tone: 'bg-violet-400' },
                { label: 'Failed', value: data.campaigns.failed, tone: 'bg-destructive' },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-3">
                  <span className={cn('h-2 w-2 rounded-full', item.tone)} />
                  <span className="flex-1 text-xs text-muted-foreground">{item.label}</span>
                  <span className="text-xs font-semibold tabular-nums text-foreground">
                    {formatCompact(item.value)}
                  </span>
                </div>
              ))}
              {can('campaigns:read') ? (
                <Button asChild variant="outline" size="sm" className="w-full justify-between">
                  <Link href="/campaigns">
                    Open campaigns
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : (
            <EmptyState
              icon={Sparkles}
              title="No campaigns yet"
              description="Launch a Meta-approved campaign to begin measuring delivery."
              className="border-0 bg-transparent py-8"
              action={
                can('campaigns:write') ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href="/campaigns?new=1">Create the first one</Link>
                  </Button>
                ) : null
              }
            />
          )}
        </Panel>

        <Panel
          title="Recent activity"
          description="The last things that happened."
          action={<Activity className="h-4 w-4 text-muted-foreground" />}
        >
          {data && data.activity.length > 0 ? (
            <ol className="relative space-y-4 before:absolute before:left-[7px] before:top-2 before:h-[calc(100%-16px)] before:w-px before:bg-border">
              {data.activity.slice(0, 6).map((entry) => (
                <li key={entry.id} className="relative pl-6">
                  <span className="absolute left-0 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-background bg-primary" />
                  <p className="text-xs font-semibold text-foreground">{entry.title}</p>
                  {entry.description ? (
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                      {entry.description}
                    </p>
                  ) : null}
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    {formatRelative(entry.occurredAt)}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState
              icon={Activity}
              title="Nothing to report yet"
              description="Messages, assignments and campaign events will collect here."
              className="border-0 bg-transparent py-8"
            />
          )}
        </Panel>
      </div>

      {can('analytics:read') ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {[
            {
              href: '/inbox',
              icon: Inbox,
              title: 'Clear the inbox',
              copy: data ? `${data.conversations.unassigned} conversations are waiting for an owner.` : 'Open the shared inbox.',
            },
            {
              href: '/tasks',
              icon: CheckCheck,
              title: 'Close the loop',
              copy: 'Review open tasks and overdue follow-ups.',
            },
            {
              href: '/analytics',
              icon: ChartNoAxesCombined,
              title: 'Read the numbers',
              copy: 'Response times, growth and campaign outcomes.',
            },
          ].map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="group flex items-center gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-luxe transition hover:-translate-y-0.5 hover:border-primary/25"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/80 bg-muted/40 text-primary">
                <link.icon className="h-4.5 w-4.5" strokeWidth={1.7} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-foreground">{link.title}</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                  {link.copy}
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          ))}
        </div>
      ) : null}
    </PageContainer>
  );
}

function ResponsiveAreaChart({ series }: { series: DashboardSummaryDto['series'] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={series} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="inboundGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
            <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="outboundGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--gold))" stopOpacity={0.3} />
            <stop offset="100%" stopColor="hsl(var(--gold))" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 6" />
        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickFormatter={(value: string) => formatShortDay(value)}
          minTickGap={28}
        />
        <YAxis tickLine={false} axisLine={false} width={44} allowDecimals={false} />
        <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'hsl(var(--border))' }} />
        <Area
          type="monotone"
          dataKey="inbound"
          name="Inbound"
          stroke="hsl(var(--primary))"
          strokeWidth={2}
          fill="url(#inboundGradient)"
        />
        <Area
          type="monotone"
          dataKey="outbound"
          name="Outbound"
          stroke="hsl(var(--gold))"
          strokeWidth={1.6}
          fill="url(#outboundGradient)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
