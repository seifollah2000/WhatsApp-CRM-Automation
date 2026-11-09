'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ChartNoAxesCombined,
  Clock3,
  Eye,
  FileText,
  MessageSquare,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsOverviewDto } from '@wa-crm/shared-types';
import { api } from '@/lib/api-client';
import { usePermissions } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';
import {
  formatCompact,
  formatDuration,
  formatNumber,
  formatPercent,
  formatShortDay,
  percentOf,
} from '@/lib/format';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorPanel, Panel } from '@/components/app/panel';
import { SelectMenu } from '@/components/app/filters';
import { cn } from '@/lib/utils';

const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last year' },
] as const;

const PIE_COLORS = ['#34d399', '#60a5fa', '#fbbf24', '#f87171', '#a78bfa'];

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

export default function AnalyticsPage() {
  const { can } = usePermissions();
  const [days, setDays] = React.useState(30);

  const overviewQuery = useQuery({
    queryKey: queryKeys.analytics(days),
    queryFn: () => api.get<AnalyticsOverviewDto>('/analytics/overview', { query: { days } }),
    refetchInterval: 60_000,
  });

  const data = overviewQuery.data;
  const totalMessages = data ? data.messages.inbound + data.messages.outbound : 0;
  const deliveryRate = data?.messages.outbound
    ? percentOf(data.messages.delivered + data.messages.read, data.messages.outbound)
    : 0;
  const readRate = data?.messages.delivered
    ? percentOf(data.messages.read, data.messages.delivered)
    : 0;
  const avgResponse = data?.responseTime.averageSeconds ?? 0;

  const pieData = React.useMemo(() => {
    if (!data) return [];
    return [
      { name: 'Delivered', value: data.messages.delivered },
      { name: 'Read', value: data.messages.read },
      { name: 'Failed', value: data.messages.failed },
    ].filter((item) => item.value > 0);
  }, [data]);

  if (!can('analytics:read')) {
    return (
      <PageContainer>
        <PageHeader eyebrow="Studio" title="Analytics" description="Numbers that matter." />
        <EmptyState
          className="mt-6"
          icon={ChartNoAxesCombined}
          title="Analytics are not part of your role"
          description="Ask a workspace owner for analytics access."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Studio"
        title="Analytics"
        description="A full read on response times, growth and campaign outcomes across the workspace."
        actions={
          <>
            <SelectMenu
              value={String(days)}
              onValueChange={(value) => setDays(Number(value))}
              ariaLabel="Time range"
              options={[...RANGES]}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => void overviewQuery.refetch()}
              disabled={overviewQuery.isFetching}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', overviewQuery.isFetching && 'animate-spin')} />
              Refresh
            </Button>
          </>
        }
      />

      {overviewQuery.isError ? (
        <ErrorPanel className="mt-6" error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total messages"
          value={data ? formatCompact(totalMessages) : '—'}
          hint={data ? `${formatCompact(data.messages.inbound)} in · ${formatCompact(data.messages.outbound)} out` : 'Loading…'}
          icon={MessageSquare}
          accent="emerald"
        />
        <StatCard
          label="Delivery rate"
          value={data ? formatPercent(deliveryRate) : '—'}
          hint={data ? `${formatCompact(data.messages.delivered)} delivered` : 'Loading…'}
          icon={Send}
          accent="gold"
        />
        <StatCard
          label="Read rate"
          value={data ? formatPercent(readRate) : '—'}
          hint={data ? `${formatCompact(data.messages.read)} read` : 'Loading…'}
          icon={Eye}
          accent="sky"
        />
        <StatCard
          label="Avg response time"
          value={data && avgResponse ? formatDuration(avgResponse) : '—'}
          hint={data ? `${formatNumber(data.responseTime.sampleSize)} samples` : 'Loading…'}
          icon={Clock3}
          accent="rose"
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel
          title="Conversation volume"
          description={`Inbound and outbound messages across the last ${days} days.`}
          contentClassName="p-4 pt-2"
        >
          <div className="h-[300px] w-full">
            {data ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.series} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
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
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                Loading the series…
              </div>
            )}
          </div>
        </Panel>

        <div className="grid gap-4">
          <Panel title="Delivery breakdown" description="Outbound message outcomes." contentClassName="p-4 pt-2">
            <div className="h-[220px] w-full">
              {pieData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {pieData.map((entry, index) => (
                        <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend
                      verticalAlign="bottom"
                      height={36}
                      formatter={(value) => <span className="text-[11px] text-muted-foreground">{value}</span>}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                  No delivery data yet.
                </div>
              )}
            </div>
          </Panel>

          <Panel title="Contact growth" description="New contacts added over time." contentClassName="p-4 pt-2">
            <div className="h-[200px] w-full">
              {data && data.contactGrowth.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.contactGrowth.slice(-14)} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 6" />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(value: string) => formatShortDay(value)}
                      minTickGap={24}
                    />
                    <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: 'hsl(var(--muted))' }} />
                    <Bar dataKey="added" name="Added" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                  No growth data yet.
                </div>
              )}
            </div>
          </Panel>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel
          title="Campaign outcomes"
          description="Delivery across every campaign."
          action={
            can('campaigns:read') ? (
              <Button asChild variant="ghost" size="sm" className="text-[11px]">
                <Link href="/campaigns">
                  Campaigns
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </Button>
            ) : null
          }
        >
          {data && data.campaignOutcomes.length > 0 ? (
            <div className="space-y-3">
              {data.campaignOutcomes.slice(0, 5).map((outcome) => {
                const delivery = percentOf(outcome.delivered, outcome.sent || 1);
                const read = percentOf(outcome.read, outcome.sent || 1);
                return (
                  <div key={outcome.campaignId} className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-medium text-foreground">{outcome.name}</p>
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {formatNumber(outcome.sent)} sent
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-3 text-[10px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                        {formatPercent(delivery)} delivered
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                        {formatPercent(read)} read
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={Send}
              title="No campaign data yet"
              description="Launch a campaign to see outcomes here."
              className="border-0 bg-transparent py-8"
            />
          )}
        </Panel>

        <Panel title="Agent performance" description="Assigned, resolved and reply speed.">
          {data && data.agentPerformance.length > 0 ? (
            <div className="space-y-3">
              {data.agentPerformance.slice(0, 5).map((agent, index) => (
                <div key={agent.userId} className="flex items-center gap-3">
                  <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/70 bg-gradient-to-br from-primary/15 to-gold/15 text-[10px] font-semibold">
                    {agent.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}
                    {index === 0 ? (
                      <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-gold text-[7px] font-bold text-gold-foreground">
                        1
                      </span>
                    ) : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-xs font-medium text-foreground">{agent.name}</p>
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {agent.averageResponseSeconds ? formatDuration(agent.averageResponseSeconds) : '—'}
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
              icon={Users}
              title="No agent activity yet"
              description="Resolved conversations will rank the team here."
              className="border-0 bg-transparent py-8"
            />
          )}
        </Panel>

        <Panel title="Metrics guide" description="What each number means.">
          {data && data.metricsGuide.length > 0 ? (
            <ul className="space-y-3">
              {data.metricsGuide.map((metric) => (
                <li key={metric.key} className="rounded-xl border border-border/60 bg-muted/20 p-3">
                  <p className="text-xs font-semibold text-foreground">{metric.label}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {metric.description}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={FileText}
              title="Guide loading…"
              description="Metric definitions will appear here."
              className="border-0 bg-transparent py-8"
            />
          )}
        </Panel>
      </div>
    </PageContainer>
  );
}
