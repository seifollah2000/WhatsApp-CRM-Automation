'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CirclePause,
  CirclePlay,
  Eye,
  FileText,
  Loader2,
  Lock,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  CampaignAudienceFilter,
  CampaignDto,
  CampaignRecipientDto,
  ConsentStatus,
  Paginated,
  TemplateDto,
  WhatsappAccountDto,
} from '@wa-crm/shared-types';
import { api, errorMessage } from '@/lib/api-client';
import { useActiveTenant, usePermissions } from '@/lib/auth-store';
import { useDebouncedValue } from '@/lib/hooks';
import { queryKeys } from '@/lib/query-keys';
import {
  formatDateTime,
  formatNumber,
  formatPercent,
  formatRelative,
  localInputToIso,
  percentOf,
  titleCase,
} from '@/lib/format';
import { campaignStatusOptions, consentStatusOptions } from '@/lib/options';
import { cn } from '@/lib/utils';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/app/panel';
import { FormField, FormRow, DetailLine } from '@/components/app/form';
import { SearchField, SelectMenu } from '@/components/app/filters';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import { Pagination } from '@/components/ui/pagination';
import { TableSkeleton } from '@/components/ui/skeleton';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

interface TagDto {
  id: string;
  name: string;
  color: string;
  contactsCount: number;
  conversationsCount: number;
}

interface AudiencePreview {
  total: number;
  sample: Array<{ id: string; name: string; phone: string }>;
}

type CampaignAction = 'start' | 'pause' | 'resume' | 'cancel';

interface CampaignFormState {
  name: string;
  templateId: string;
  whatsappAccountId: string;
  consentStatus: ConsentStatus;
  tagIds: string[];
  excludeTagIds: string[];
  source: string;
  audienceSearch: string;
  scheduledAt: string;
  timezone: string;
  variableValues: Record<string, string>;
}

const TERMINAL: string[] = ['COMPLETED', 'CANCELLED'];

function emptyForm(timezone: string): CampaignFormState {
  return {
    name: '',
    templateId: '',
    whatsappAccountId: '',
    consentStatus: 'OPTED_IN',
    tagIds: [],
    excludeTagIds: [],
    source: '',
    audienceSearch: '',
    scheduledAt: '',
    timezone,
    variableValues: {},
  };
}

const CAMPAIGN_TONE: Record<string, string> = {
  DRAFT: 'from-muted-foreground/40 to-muted-foreground/10',
  SCHEDULED: 'from-info to-sky-400',
  RUNNING: 'from-primary to-emerald-400',
  PAUSED: 'from-gold to-amber-300',
  COMPLETED: 'from-violet-500 to-violet-400',
  CANCELLED: 'from-muted-foreground/60 to-muted-foreground/20',
  FAILED: 'from-destructive to-rose-400',
};

export default function CampaignsPage() {
  const { can } = usePermissions();
  const tenant = useActiveTenant();
  const queryClient = useQueryClient();

  const [status, setStatus] = React.useState('ALL');
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const debouncedSearch = useDebouncedValue(search, 350);
  React.useEffect(() => setPage(1), [debouncedSearch, status]);

  const listParams = React.useMemo(
    () => ({
      page,
      pageSize: 20,
      ...(status !== 'ALL' ? { status } : {}),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
    }),
    [page, status, debouncedSearch],
  );

  const campaignsQuery = useQuery({
    queryKey: queryKeys.campaigns.list(listParams),
    queryFn: () => api.get<Paginated<CampaignDto>>('/campaigns', { query: listParams }),
    enabled: can('campaigns:read'),
    refetchInterval: 30_000,
  });

  const templatesQuery = useQuery({
    queryKey: queryKeys.templates.list({ status: 'APPROVED', pageSize: 100 }),
    queryFn: () =>
      api.get<Paginated<TemplateDto>>('/templates', {
        query: { status: 'APPROVED', pageSize: 100 },
      }),
    enabled: can('templates:read'),
    staleTime: 120_000,
  });

  const accountsQuery = useQuery({
    queryKey: queryKeys.whatsapp.accounts,
    queryFn: () => api.get<WhatsappAccountDto[]>('/whatsapp/accounts'),
    enabled: can('whatsapp:read'),
    staleTime: 120_000,
  });

  const tagsQuery = useQuery({
    queryKey: queryKeys.contacts.tags,
    queryFn: () => api.get<TagDto[]>('/tags'),
    enabled: can('contacts:read'),
    staleTime: 120_000,
  });

  const campaigns = campaignsQuery.data?.data ?? [];
  const meta = campaignsQuery.data?.meta;
  const templates = templatesQuery.data?.data ?? [];
  const accounts = accountsQuery.data ?? [];
  const tags = tagsQuery.data ?? [];

  const [createOpen, setCreateOpen] = React.useState(false);
  const [form, setForm] = React.useState<CampaignFormState>(() => emptyForm(tenant?.timezone ?? 'UTC'));
  const [formError, setFormError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<AudiencePreview | null>(null);

  const openCreate = () => {
    setForm(emptyForm(tenant?.timezone ?? 'UTC'));
    setFormError(null);
    setPreview(null);
    setCreateOpen(true);
  };

  const audienceFilter = React.useMemo<CampaignAudienceFilter>(
    () => ({
      consentStatus: form.consentStatus,
      ...(form.tagIds.length > 0 ? { tags: form.tagIds } : {}),
      ...(form.excludeTagIds.length > 0 ? { excludeTagIds: form.excludeTagIds } : {}),
      ...(form.source.trim() ? { source: form.source.trim() } : {}),
      ...(form.audienceSearch.trim() ? { search: form.audienceSearch.trim() } : {}),
    }),
    [form.consentStatus, form.tagIds, form.excludeTagIds, form.source, form.audienceSearch],
  );

  const previewAudience = useMutation({
    mutationFn: () =>
      api.post<AudiencePreview>('/campaigns/audience/preview', audienceFilter),
    onSuccess: (data) => setPreview(data),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const selectedTemplate = templates.find((template) => template.id === form.templateId) ?? null;

  const createCampaign = useMutation({
    mutationFn: () => {
      if (form.name.trim().length < 2) throw new Error('Give the campaign a name.');
      if (!form.templateId) throw new Error('Select an approved template.');
      if (!form.whatsappAccountId) throw new Error('Select a WhatsApp account.');
      if (!preview || preview.total === 0) {
        throw new Error('Preview the audience first — it is currently empty.');
      }
      const scheduledAt = localInputToIso(form.scheduledAt);
      return api.post<CampaignDto>('/campaigns', {
        name: form.name.trim(),
        templateId: form.templateId,
        whatsappAccountId: form.whatsappAccountId,
        audienceFilter,
        variableMapping: form.variableValues,
        timezone: form.timezone.trim() || 'UTC',
        ...(scheduledAt ? { scheduledAt } : {}),
      });
    },
    onSuccess: () => {
      toast.success('Campaign created.');
      setCreateOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [recipientPage, setRecipientPage] = React.useState(1);

  const detailQuery = useQuery({
    queryKey: queryKeys.campaigns.detail(selectedId ?? 'none'),
    queryFn: () => api.get<CampaignDto>(`/campaigns/${selectedId}`),
    enabled: Boolean(selectedId) && can('campaigns:read'),
    refetchInterval: 15_000,
  });

  const recipientsQuery = useQuery({
    queryKey: queryKeys.campaigns.recipients(selectedId ?? 'none', recipientPage),
    queryFn: () =>
      api.get<Paginated<CampaignRecipientDto>>(`/campaigns/${selectedId}/recipients`, {
        query: { page: recipientPage, pageSize: 25 },
      }),
    enabled: Boolean(selectedId) && can('campaigns:read'),
  });

  const detail = detailQuery.data;

  const runAction = useMutation({
    mutationFn: (input: { id: string; action: CampaignAction }) =>
      api.post<CampaignDto>(`/campaigns/${input.id}/${input.action}`),
    onSuccess: (_data, input) => {
      toast.success(`Campaign ${input.action === 'start' ? 'started' : input.action === 'cancel' ? 'cancelled' : `${input.action}d`}.`);
      void queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [deleteTarget, setDeleteTarget] = React.useState<CampaignDto | null>(null);
  const deleteCampaign = useMutation({
    mutationFn: (id: string) => api.delete(`/campaigns/${id}`),
    onSuccess: () => {
      toast.success('Campaign deleted.');
      setDeleteTarget(null);
      setSelectedId(null);
      void queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [confirmAction, setConfirmAction] = React.useState<{
    campaign: CampaignDto;
    action: CampaignAction;
  } | null>(null);

  if (!can('campaigns:read')) {
    return (
      <PageContainer>
        <PageHeader eyebrow="Growth" title="Campaigns" description="Reach the audience you earned." />
        <EmptyState
          className="mt-6"
          icon={Lock}
          title="Campaigns are not part of your role"
          description="Ask a workspace owner for campaigns access."
        />
      </PageContainer>
    );
  }

  const totalSent = campaigns.reduce((sum, campaign) => sum + campaign.stats.sent, 0);
  const totalDelivered = campaigns.reduce((sum, campaign) => sum + campaign.stats.delivered, 0);
  const totalRead = campaigns.reduce((sum, campaign) => sum + campaign.stats.read, 0);
  const running = campaigns.filter((campaign) => campaign.status === 'RUNNING').length;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Growth"
        title="Campaigns"
        description="Broadcast approved templates to the people who opted in — measured all the way to read receipts."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void campaignsQuery.refetch()}
              disabled={campaignsQuery.isFetching}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', campaignsQuery.isFetching && 'animate-spin')} />
              Refresh
            </Button>
            {can('campaigns:write') ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                New campaign
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Running', value: formatNumber(running), tone: 'text-primary', icon: Megaphone },
          { label: 'Messages sent', value: formatNumber(totalSent), tone: 'text-foreground', icon: Send },
          {
            label: 'Delivered',
            value: formatPercent(percentOf(totalDelivered, totalSent || 1)),
            tone: 'text-info',
            icon: CheckCircle2,
          },
          {
            label: 'Read',
            value: formatPercent(percentOf(totalRead, totalSent || 1)),
            tone: 'text-gold',
            icon: Eye,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-luxe"
          >
            <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl border border-border/70 bg-muted/40', item.tone)}>
              <item.icon className="h-5 w-5" strokeWidth={1.7} />
            </span>
            <div>
              <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                {item.label}
              </p>
              <p className="font-display text-2xl text-foreground">{item.value}</p>
            </div>
          </div>
        ))}
      </div>

      <Panel className="mt-4" contentClassName="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Search campaigns…"
            className="min-w-[14rem] flex-1"
          />
          <SelectMenu
            value={status}
            onValueChange={setStatus}
            ariaLabel="Filter campaigns by status"
            options={[{ value: 'ALL', label: 'All statuses' }, ...campaignStatusOptions]}
          />
        </div>
      </Panel>

      <Panel className="mt-4" contentClassName="p-0">
        {campaignsQuery.isError ? (
          <div className="p-6 text-sm text-destructive">{errorMessage(campaignsQuery.error)}</div>
        ) : campaignsQuery.isLoading ? (
          <div className="p-5">
            <TableSkeleton rows={5} />
          </div>
        ) : campaigns.length === 0 ? (
          <EmptyState
            className="m-4 border-0 bg-transparent"
            icon={Sparkles}
            title="No campaigns yet"
            description={
              can('templates:read')
                ? 'Create a campaign from an approved template and the people who opted in.'
                : 'An approved template is required first.'
            }
            action={
              can('campaigns:write') ? (
                <Button size="sm" variant="outline" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  Create a campaign
                </Button>
              ) : null
            }
          />
        ) : (
          <ul className="divide-y divide-border/50">
            {campaigns.map((campaign) => (
              <CampaignRow
                key={campaign.id}
                campaign={campaign}
                onOpen={() => {
                  setSelectedId(campaign.id);
                  setRecipientPage(1);
                }}
                onAction={(action) => {
                  if (action === 'start' || action === 'cancel') {
                    setConfirmAction({ campaign, action });
                  } else {
                    runAction.mutate({ id: campaign.id, action });
                  }
                }}
                canSend={can('campaigns:send')}
                busy={runAction.isPending}
              />
            ))}
          </ul>
        )}
        <div className="px-5 pb-5">
          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      </Panel>

      <CampaignDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        form={form}
        setForm={setForm}
        templates={templates}
        accounts={accounts}
        tags={tags}
        selectedTemplate={selectedTemplate}
        preview={preview}
        previewing={previewAudience.isPending}
        onPreview={() => previewAudience.mutate()}
        error={formError}
        saving={createCampaign.isPending}
        onSubmit={() => createCampaign.mutate()}
        templatesLoading={templatesQuery.isLoading}
        accountsLoading={accountsQuery.isLoading}
        onTemplatesMissing={() => {
          toast.error('No approved templates are available. Submit or sync a template first.');
        }}
      />

      <Sheet
        open={Boolean(selectedId)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedId(null);
            setRecipientPage(1);
          }
        }}
      >
        <SheetContent className="w-full max-w-3xl overflow-y-auto scrollbar-slim">
          {detail ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle className="truncate">{detail.name}</SheetTitle>
                  <StatusBadge status={detail.status} />
                </div>
                <SheetDescription>
                  {detail.template.name} · {detail.template.language} · created{' '}
                  {formatRelative(detail.createdAt)}
                  {detail.createdBy ? ` by ${detail.createdBy.name}` : ''}
                </SheetDescription>
              </SheetHeader>

              <div className="flex flex-wrap gap-2">
                {can('campaigns:send') ? (
                  <>
                    {['DRAFT', 'SCHEDULED', 'FAILED'].includes(detail.status) ? (
                      <Button
                        size="sm"
                        onClick={() => setConfirmAction({ campaign: detail, action: 'start' })}
                      >
                        <CirclePlay className="h-3.5 w-3.5" />
                        Start sending
                      </Button>
                    ) : null}
                    {['RUNNING', 'SCHEDULED'].includes(detail.status) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => runAction.mutate({ id: detail.id, action: 'pause' })}
                      >
                        <CirclePause className="h-3.5 w-3.5" />
                        Pause
                      </Button>
                    ) : null}
                    {detail.status === 'PAUSED' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => runAction.mutate({ id: detail.id, action: 'resume' })}
                      >
                        <CirclePlay className="h-3.5 w-3.5" />
                        Resume
                      </Button>
                    ) : null}
                    {!TERMINAL.includes(detail.status) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setConfirmAction({ campaign: detail, action: 'cancel' })}
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    ) : null}
                  </>
                ) : null}
                {can('campaigns:write') && !['RUNNING', 'SCHEDULED'].includes(detail.status) ? (
                  <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(detail)}>
                    <XCircle className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: 'Audience', value: detail.stats.total },
                  { label: 'Sent', value: detail.stats.sent },
                  { label: 'Delivered', value: detail.stats.delivered },
                  { label: 'Read', value: detail.stats.read },
                  { label: 'Queued', value: detail.stats.queued },
                  { label: 'Sending', value: detail.stats.sending },
                  { label: 'Failed', value: detail.stats.failed },
                  { label: 'Skipped', value: detail.stats.skipped },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-border/60 bg-muted/30 px-2 py-2.5 text-center"
                  >
                    <p className="font-display text-xl text-foreground">{formatNumber(item.value)}</p>
                    <p className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                      {item.label}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5 rounded-xl border border-border/60 bg-muted/20 p-4">
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Delivery
                </p>
                {[
                  { label: 'Delivered', value: detail.stats.delivered, tone: 'bg-primary' },
                  { label: 'Read', value: detail.stats.read, tone: 'bg-violet-400' },
                  { label: 'Failed', value: detail.stats.failed, tone: 'bg-destructive' },
                ].map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground">{item.label}</span>
                      <span className="font-semibold text-foreground">
                        {formatPercent(percentOf(item.value, detail.stats.sent || 1))}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn('h-full rounded-full', item.tone)}
                        style={{ width: `${Math.min(percentOf(item.value, detail.stats.sent || 1), 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 rounded-xl border border-border/60 bg-muted/20 p-4 sm:grid-cols-2">
                <DetailLine
                  icon={FileText}
                  label="Template"
                  value={`${detail.template.name} · ${titleCase(detail.template.language)}`}
                />
                <DetailLine
                  icon={CalendarClock}
                  label="Schedule"
                  value={
                    detail.scheduledAt
                      ? formatDateTime(detail.scheduledAt)
                      : detail.startedAt
                        ? `Started ${formatRelative(detail.startedAt)}`
                        : 'Manual start'
                  }
                />
                <DetailLine
                  icon={Users}
                  label="Audience consent"
                  value={titleCase(detail.audienceFilter.consentStatus ?? 'OPTED_IN')}
                />
                <DetailLine icon={Send} label="Timezone" value={detail.timezone} />
              </div>

              <div className="border-t border-border/60 pt-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                    Recipients
                  </p>
                  <span className="text-[11px] text-muted-foreground">
                    {formatNumber(recipientsQuery.data?.meta.total ?? 0)} total
                  </span>
                </div>

                {recipientsQuery.isLoading ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading recipients…
                  </div>
                ) : (recipientsQuery.data?.data.length ?? 0) === 0 ? (
                  <p className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center text-xs text-muted-foreground">
                    Recipients are materialised when the campaign starts.
                  </p>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-border/60">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/30">
                        <tr className="text-left">
                          {['Contact', 'Status', 'Processed'].map((label) => (
                            <th
                              key={label}
                              className="px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                            >
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {recipientsQuery.data?.data.map((recipient) => (
                          <tr key={recipient.id} className="border-t border-border/40">
                            <td className="px-3 py-2">
                              <p className="font-medium text-foreground">{recipient.contact.name}</p>
                              <p className="font-mono text-[10px] text-muted-foreground">
                                {recipient.contact.phone}
                              </p>
                            </td>
                            <td className="px-3 py-2">
                              <StatusBadge status={recipient.status} />
                              {recipient.errorMessage ? (
                                <p className="mt-1 max-w-[16rem] truncate text-[9px] text-destructive">
                                  {recipient.errorMessage}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-3 py-2 text-[10px] text-muted-foreground">
                              {recipient.processedAt ? formatRelative(recipient.processedAt) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="px-3 pb-3">
                      <Pagination
                        meta={recipientsQuery.data?.meta}
                        onPageChange={setRecipientPage}
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="h-6 w-1/2 animate-pulse rounded bg-muted" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
              <div className="h-40 animate-pulse rounded-xl bg-muted" />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title={
          confirmAction?.action === 'start'
            ? 'Start sending this campaign?'
            : 'Cancel this campaign?'
        }
        description={
          confirmAction
            ? confirmAction.action === 'start'
              ? 'The audience will be materialised and messages will leave at the provider’s rate limit. You can pause at any time.'
              : 'Remaining recipients will be cancelled. Delivery history is retained.'
            : undefined
        }
        confirmLabel={confirmAction?.action === 'start' ? 'Start sending' : 'Cancel campaign'}
        destructive={confirmAction?.action === 'cancel'}
        loading={runAction.isPending}
        onConfirm={() => {
          if (confirmAction) {
            runAction.mutate({ id: confirmAction.campaign.id, action: confirmAction.action });
            setConfirmAction(null);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this campaign?"
        description={
          deleteTarget
            ? `“${deleteTarget.name}” will be removed from the workspace. Delivery history is retained in the audit trail.`
            : undefined
        }
        confirmLabel="Delete campaign"
        destructive
        loading={deleteCampaign.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteCampaign.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}

function CampaignRow({
  campaign,
  onOpen,
  onAction,
  canSend,
  busy,
}: {
  campaign: CampaignDto;
  onOpen: () => void;
  onAction: (action: CampaignAction) => void;
  canSend: boolean;
  busy: boolean;
}) {
  const delivery = percentOf(campaign.stats.delivered, campaign.stats.sent || 1);
  const read = percentOf(campaign.stats.read, campaign.stats.sent || 1);

  return (
    <li className="group px-4 py-4 transition hover:bg-muted/25 sm:px-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-5">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground">{campaign.name}</span>
            <StatusBadge status={campaign.status} />
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {campaign.template.name} · {titleCase(campaign.template.language)} ·{' '}
            {campaign.stats.total > 0
              ? `${formatNumber(campaign.stats.total)} recipients`
              : 'Audience not materialised'}
            {campaign.scheduledAt ? ` · scheduled ${formatDateTime(campaign.scheduledAt)}` : ''}
          </p>
        </button>

        <div className="grid w-full grid-cols-3 gap-3 lg:w-[320px]">
          {[
            { label: 'Sent', value: formatNumber(campaign.stats.sent) },
            { label: 'Delivered', value: formatPercent(delivery) },
            { label: 'Read', value: formatPercent(read) },
          ].map((item) => (
            <div key={item.label}>
              <p className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                {item.label}
              </p>
              <p className="font-display text-sm text-foreground">{item.value}</p>
            </div>
          ))}
          <div className="col-span-3 h-1 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                'h-full rounded-full bg-gradient-to-r',
                CAMPAIGN_TONE[campaign.status] ?? CAMPAIGN_TONE.DRAFT,
              )}
              style={{ width: `${Math.min(delivery, 100)}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5">
          {canSend && ['DRAFT', 'SCHEDULED', 'PAUSED', 'FAILED'].includes(campaign.status) ? (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-[11px]"
              disabled={busy}
              onClick={() => onAction('start')}
            >
              <CirclePlay className="h-3.5 w-3.5" />
              {campaign.status === 'PAUSED' ? 'Resume' : 'Start'}
            </Button>
          ) : null}
          {canSend && ['RUNNING', 'SCHEDULED'].includes(campaign.status) ? (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-[11px]"
              disabled={busy}
              onClick={() => onAction('pause')}
            >
              <CirclePause className="h-3.5 w-3.5" />
              Pause
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="h-8 gap-1 text-[11px] text-muted-foreground"
            onClick={onOpen}
          >
            Open
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </li>
  );
}

function CampaignDialog({
  open,
  onOpenChange,
  form,
  setForm,
  templates,
  accounts,
  tags,
  selectedTemplate,
  preview,
  previewing,
  onPreview,
  error,
  saving,
  onSubmit,
  templatesLoading,
  accountsLoading,
  onTemplatesMissing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: CampaignFormState;
  setForm: React.Dispatch<React.SetStateAction<CampaignFormState>>;
  templates: TemplateDto[];
  accounts: WhatsappAccountDto[];
  tags: TagDto[];
  selectedTemplate: TemplateDto | null;
  preview: AudiencePreview | null;
  previewing: boolean;
  onPreview: () => void;
  error: string | null;
  saving: boolean;
  onSubmit: () => void;
  templatesLoading: boolean;
  accountsLoading: boolean;
  onTemplatesMissing: () => void;
}) {
  const update = (patch: Partial<CampaignFormState>) =>
    setForm((current) => ({ ...current, ...patch }));

  React.useEffect(() => {
    if (!selectedTemplate) return;
    setForm((current) => {
      const next: Record<string, string> = {};
      for (const variable of selectedTemplate.variables) {
        next[variable.key] = current.variableValues[variable.key] ?? '';
      }
      return { ...current, variableValues: next };
    });
  }, [selectedTemplate, setForm]);

  const toggleTag = (id: string, key: 'tagIds' | 'excludeTagIds') => {
    setForm((current) => {
      const has = current[key].includes(id);
      return {
        ...current,
        [key]: has ? current[key].filter((item) => item !== id) : [...current[key], id],
      };
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto scrollbar-slim">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">New campaign</DialogTitle>
          <DialogDescription>
            Only Meta-approved templates can be sent. The audience always excludes suppressed and
            non-consenting contacts.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <FormField label="Campaign name" htmlFor="campaign-name">
            <Input
              id="campaign-name"
              value={form.name}
              onChange={(event) => update({ name: event.target.value })}
              placeholder="Spring collection · VIP preview"
              autoFocus
            />
          </FormField>

          <FormRow>
            <FormField label="Approved template">
              {templatesLoading ? (
                <div className="flex h-10 items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading templates…
                </div>
              ) : (
                <SelectMenu
                  value={form.templateId || 'none'}
                  onValueChange={(value) =>
                    update({ templateId: value === 'none' ? '' : value, variableValues: {} })
                  }
                  options={[
                    { value: 'none', label: 'Select a template…' },
                    ...templates.map((template) => ({
                      value: template.id,
                      label: `${template.name} · ${template.language}`,
                    })),
                  ]}
                  className="w-full"
                  ariaLabel="Template"
                />
              )}
              {templates.length === 0 && !templatesLoading ? (
                <button
                  type="button"
                  onClick={onTemplatesMissing}
                  className="text-[11px] font-medium text-gold underline-offset-4 hover:underline"
                >
                  No approved templates — open the template studio
                </button>
              ) : null}
            </FormField>

            <FormField label="WhatsApp account">
              {accountsLoading ? (
                <div className="flex h-10 items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading accounts…
                </div>
              ) : (
                <SelectMenu
                  value={form.whatsappAccountId || 'none'}
                  onValueChange={(value) =>
                    update({ whatsappAccountId: value === 'none' ? '' : value })
                  }
                  options={[
                    { value: 'none', label: 'Select an account…' },
                    ...accounts.map((account) => ({
                      value: account.id,
                      label: account.displayName ?? account.name,
                    })),
                  ]}
                  className="w-full"
                  ariaLabel="WhatsApp account"
                />
              )}
            </FormField>
          </FormRow>

          {selectedTemplate && selectedTemplate.variables.length > 0 ? (
            <div className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-4">
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Template variables
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {selectedTemplate.variables.map((variable) => (
                  <FormField key={variable.key} label={variable.label} hint={`Example: ${variable.example}`}>
                    <Input
                      value={form.variableValues[variable.key] ?? ''}
                      onChange={(event) =>
                        update({
                          variableValues: {
                            ...form.variableValues,
                            [variable.key]: event.target.value,
                          },
                        })
                      }
                      placeholder={variable.example}
                    />
                  </FormField>
                ))}
              </div>
            </div>
          ) : null}

          <div className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-4">
            <div className="flex items-center justify-between">
              <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Audience
              </p>
              <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                {preview ? `${formatNumber(preview.total)} reachable` : 'Not previewed'}
              </span>
            </div>

            <FormRow>
              <FormField label="Consent">
                <SelectMenu
                  value={form.consentStatus}
                  onValueChange={(value) => update({ consentStatus: value as ConsentStatus })}
                  options={consentStatusOptions}
                  className="w-full"
                  ariaLabel="Audience consent"
                />
              </FormField>
              <FormField label="Source" htmlFor="campaign-source">
                <Input
                  id="campaign-source"
                  value={form.source}
                  onChange={(event) => update({ source: event.target.value })}
                  placeholder="Any source"
                />
              </FormField>
            </FormRow>

            <FormField label="Audience search" htmlFor="campaign-audience-search">
              <Input
                id="campaign-audience-search"
                value={form.audienceSearch}
                onChange={(event) => update({ audienceSearch: event.target.value })}
                placeholder="Name, phone, email or company"
              />
            </FormField>

            {tags.length > 0 ? (
              <div className="space-y-2">
                <p className="text-[10px] font-medium text-muted-foreground">Include tags</p>
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleTag(tag.id, 'tagIds')}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium transition',
                        form.tagIds.includes(tag.id)
                          ? 'border-primary/35 bg-primary/10 text-primary'
                          : 'border-border/70 text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tag.color }} />
                      {tag.name}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] font-medium text-muted-foreground">Exclude tags</p>
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggleTag(tag.id, 'excludeTagIds')}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium transition',
                        form.excludeTagIds.includes(tag.id)
                          ? 'border-destructive/30 bg-destructive/10 text-destructive'
                          : 'border-border/70 text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tag.color }} />
                      {tag.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onPreview} disabled={previewing}>
                {previewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Users className="h-3.5 w-3.5" />}
                Preview audience
              </Button>
              {preview ? (
                <span className="text-[11px] text-muted-foreground">
                  {preview.total === 0
                    ? 'No one matches — loosen the filters.'
                    : `${formatNumber(preview.total)} contacts will receive this campaign.`}
                </span>
              ) : null}
            </div>

            {preview && preview.sample.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {preview.sample.map((contact) => (
                  <span
                    key={contact.id}
                    className="rounded-full border border-border/70 bg-background px-2 py-0.5 text-[10px] text-muted-foreground"
                  >
                    {contact.name}
                  </span>
                ))}
                {preview.total > preview.sample.length ? (
                  <span className="text-[10px] text-muted-foreground">
                    +{preview.total - preview.sample.length} more
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <FormRow>
            <FormField label="Schedule (optional)" htmlFor="campaign-schedule" hint="Leave empty to start manually">
              <Input
                id="campaign-schedule"
                type="datetime-local"
                value={form.scheduledAt}
                onChange={(event) => update({ scheduledAt: event.target.value })}
              />
            </FormField>
            <FormField label="Timezone" htmlFor="campaign-timezone">
              <Input
                id="campaign-timezone"
                value={form.timezone}
                onChange={(event) => update({ timezone: event.target.value })}
                placeholder="UTC"
              />
            </FormField>
          </FormRow>

          {error ? (
            <p className="rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}
            Create campaign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
