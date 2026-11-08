'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  FileText,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  Paginated,
  TemplateCategory,
  TemplateComponent,
  TemplateDto,
  WhatsappAccountDto,
} from '@wa-crm/shared-types';
import { api, errorMessage } from '@/lib/api-client';
import { usePermissions } from '@/lib/auth-store';
import { useDebouncedValue } from '@/lib/hooks';
import { queryKeys } from '@/lib/query-keys';
import { formatRelative, titleCase } from '@/lib/format';
import { templateCategoryOptions, templateStatusOptions } from '@/lib/options';
import { cn } from '@/lib/utils';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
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

interface SyncResult {
  imported: number;
  updated: number;
  total: number;
  simulated: boolean;
}

interface DraftForm {
  name: string;
  language: string;
  category: TemplateCategory;
  header: string;
  body: string;
  footer: string;
  buttonText: string;
}

const EMPTY_DRAFT: DraftForm = {
  name: '',
  language: 'en_US',
  category: 'UTILITY',
  header: '',
  body: '',
  footer: '',
  buttonText: '',
};

const LANGUAGES = [
  { value: 'en_US', label: 'English (US)' },
  { value: 'en_GB', label: 'English (UK)' },
  { value: 'ar', label: 'Arabic' },
  { value: 'fa', label: 'Persian' },
  { value: 'tr', label: 'Turkish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'es', label: 'Spanish' },
];

function buildComponents(form: DraftForm): TemplateComponent[] {
  const components: TemplateComponent[] = [];
  if (form.header.trim()) {
    components.push({ type: 'HEADER', format: 'TEXT', text: form.header.trim() });
  }
  components.push({ type: 'BODY', text: form.body.trim() });
  if (form.footer.trim()) {
    components.push({ type: 'FOOTER', text: form.footer.trim() });
  }
  if (form.buttonText.trim()) {
    components.push({
      type: 'BUTTONS',
      buttons: [{ type: 'QUICK_REPLY', text: form.buttonText.trim() }],
    });
  }
  return components;
}

function VariableText({ text }: { text: string }) {
  const parts = text.split(/(\{\{\s*\d+\s*\}\})/g);
  return (
    <>
      {parts.map((part, index) =>
        /^\{\{\s*\d+\s*\}\}$/.test(part) ? (
          <span
            key={index}
            className="mx-0.5 inline-flex items-center rounded bg-gold/15 px-1 font-mono text-[11px] font-semibold text-gold"
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={index}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

function TemplateBubble({ components, compact = false }: { components: TemplateComponent[]; compact?: boolean }) {
  const header = components.find((component) => component.type === 'HEADER');
  const body = components.find((component) => component.type === 'BODY');
  const footer = components.find((component) => component.type === 'FOOTER');
  const buttons = components.find((component) => component.type === 'BUTTONS');

  return (
    <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      {header?.text ? (
        <div className="border-b border-border/60 bg-muted/40 px-4 py-3">
          <p className={cn('font-semibold text-foreground', compact ? 'text-xs' : 'text-sm')}>
            <VariableText text={header.text} />
          </p>
        </div>
      ) : null}
      <div className={cn('space-y-2 px-4', compact ? 'py-3' : 'py-4')}>
        {body?.text ? (
          <p className={cn('whitespace-pre-wrap leading-relaxed text-foreground', compact ? 'text-[11px]' : 'text-sm')}>
            <VariableText text={body.text} />
          </p>
        ) : (
          <p className="text-xs italic text-muted-foreground">No body written yet.</p>
        )}
        {footer?.text ? (
          <p className="text-[10px] text-muted-foreground">{footer.text}</p>
        ) : null}
      </div>
      {buttons?.buttons && buttons.buttons.length > 0 ? (
        <div className="divide-y divide-border/60 border-t border-border/60">
          {buttons.buttons.map((button, index) => (
            <div key={`${button.text}-${index}`} className="flex items-center justify-center gap-1.5 py-2 text-center text-xs font-semibold text-info">
              <Send className="h-3 w-3" />
              {button.text}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function TemplatesPage() {
  const { can } = usePermissions();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('ALL');
  const [category, setCategory] = React.useState('ALL');
  const [page, setPage] = React.useState(1);
  const debouncedSearch = useDebouncedValue(search, 350);
  React.useEffect(() => setPage(1), [debouncedSearch, status, category]);

  const listParams = React.useMemo(
    () => ({
      page,
      pageSize: 24,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(status !== 'ALL' ? { status } : {}),
      ...(category !== 'ALL' ? { category } : {}),
    }),
    [page, debouncedSearch, status, category],
  );

  const templatesQuery = useQuery({
    queryKey: queryKeys.templates.list(listParams),
    queryFn: () => api.get<Paginated<TemplateDto>>('/templates', { query: listParams }),
    enabled: can('templates:read'),
  });

  const accountsQuery = useQuery({
    queryKey: queryKeys.whatsapp.accounts,
    queryFn: () => api.get<WhatsappAccountDto[]>('/whatsapp/accounts'),
    enabled: can('templates:sync') && can('whatsapp:read'),
    staleTime: 120_000,
  });

  const templates = templatesQuery.data?.data ?? [];
  const meta = templatesQuery.data?.meta;

  const [draftOpen, setDraftOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<DraftForm>(EMPTY_DRAFT);
  const [draftError, setDraftError] = React.useState<string | null>(null);

  const openDraft = () => {
    setDraft(EMPTY_DRAFT);
    setDraftError(null);
    setDraftOpen(true);
  };

  const createDraft = useMutation({
    mutationFn: () => {
      if (!/^[a-z0-9_]+$/.test(draft.name.trim())) {
        throw new Error('Use lowercase letters, numbers and underscores for the template name.');
      }
      if (!draft.body.trim()) throw new Error('A body is required.');
      return api.post<TemplateDto>('/templates', {
        name: draft.name.trim(),
        language: draft.language,
        category: draft.category,
        components: buildComponents(draft),
      });
    },
    onSuccess: () => {
      toast.success('Draft saved locally.');
      setDraftOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['templates'] });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setDraftError(message);
      toast.error(message);
    },
  });

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [syncAccountId, setSyncAccountId] = React.useState('auto');

  const detailQuery = useQuery({
    queryKey: [...queryKeys.templates.list(), selectedId],
    queryFn: () => api.get<TemplateDto>(`/templates/${selectedId}`),
    enabled: Boolean(selectedId) && can('templates:read'),
  });

  const detail = detailQuery.data;

  const submitTemplate = useMutation({
    mutationFn: (id: string) => api.post<TemplateDto>(`/templates/${id}/submit`),
    onSuccess: () => {
      toast.success('Submitted to Meta for review.');
      void queryClient.invalidateQueries({ queryKey: ['templates'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const syncTemplates = useMutation({
    mutationFn: () =>
      api.post<SyncResult>('/templates/sync', undefined, {
        query: syncAccountId === 'auto' ? undefined : { accountId: syncAccountId },
      }),
    onSuccess: (result) => {
      toast.success(
        `${result.imported} imported · ${result.updated} updated${result.simulated ? ' (mock provider)' : ''}.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['templates'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [deleteTarget, setDeleteTarget] = React.useState<TemplateDto | null>(null);
  const deleteTemplate = useMutation({
    mutationFn: (id: string) => api.delete(`/templates/${id}`),
    onSuccess: () => {
      toast.success('Template removed.');
      setDeleteTarget(null);
      setSelectedId(null);
      void queryClient.invalidateQueries({ queryKey: ['templates'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!can('templates:read')) {
    return (
      <PageContainer>
        <PageHeader eyebrow="Growth" title="Templates" description="The words that open doors." />
        <EmptyState
          className="mt-6"
          icon={Lock}
          title="Templates are not part of your role"
          description="Ask a workspace owner for template access."
        />
      </PageContainer>
    );
  }

  const approved = templates.filter((template) => template.status === 'APPROVED').length;
  const drafts = templates.filter((template) => template.isLocalDraft).length;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Growth"
        title="Template studio"
        description="Draft, preview and submit the messages that begin conversations outside the 24-hour window."
        actions={
          <>
            {can('templates:sync') ? (
              <>
                {accountsQuery.data && accountsQuery.data.length > 1 ? (
                  <SelectMenu
                    value={syncAccountId}
                    onValueChange={setSyncAccountId}
                    ariaLabel="Account to sync"
                    options={[
                      { value: 'auto', label: 'Default account' },
                      ...accountsQuery.data.map((account) => ({
                        value: account.id,
                        label: account.displayName ?? account.name,
                      })),
                    ]}
                  />
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => syncTemplates.mutate()}
                  disabled={syncTemplates.isPending}
                >
                  {syncTemplates.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Sync from Meta
                </Button>
              </>
            ) : null}
            {can('templates:write') ? (
              <Button size="sm" onClick={openDraft}>
                <Plus className="h-3.5 w-3.5" />
                New draft
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          { label: 'In this view', value: String(meta?.total ?? 0), icon: FileText },
          { label: 'Approved', value: String(approved), icon: Check },
          { label: 'Local drafts', value: String(drafts), icon: Sparkles },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-luxe"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-primary">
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
            placeholder="Search templates…"
            className="min-w-[14rem] flex-1"
          />
          <SelectMenu
            value={status}
            onValueChange={setStatus}
            ariaLabel="Filter templates by status"
            options={[{ value: 'ALL', label: 'All statuses' }, ...templateStatusOptions]}
          />
          <SelectMenu
            value={category}
            onValueChange={setCategory}
            ariaLabel="Filter templates by category"
            options={[{ value: 'ALL', label: 'All categories' }, ...templateCategoryOptions]}
          />
        </div>
      </Panel>

      {templatesQuery.isError ? (
        <p className="mt-4 text-sm text-destructive">{errorMessage(templatesQuery.error)}</p>
      ) : templatesQuery.isLoading ? (
        <Panel className="mt-4">
          <TableSkeleton rows={4} />
        </Panel>
      ) : templates.length === 0 ? (
        <EmptyState
          className="mt-4"
          icon={FileText}
          title="No templates in this view"
          description="Draft one locally, or sync the approved templates from your Meta WABA."
          action={
            can('templates:write') ? (
              <Button size="sm" variant="outline" onClick={openDraft}>
                <Plus className="h-3.5 w-3.5" />
                Create the first draft
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {templates.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => setSelectedId(template.id)}
              className="group flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 text-left shadow-luxe transition hover:-translate-y-0.5 hover:border-primary/25"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {titleCase(template.name)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                    {template.name} · {template.language}
                  </p>
                </div>
                <StatusBadge status={template.status} />
              </div>

              <TemplateBubble components={template.components} compact />

              <div className="mt-auto flex items-center justify-between text-[10px] text-muted-foreground">
                <span className="rounded-full border border-border/70 px-2 py-0.5">
                  {titleCase(template.category)}
                </span>
                <span>
                  {template.isLocalDraft ? 'Local draft' : `Updated ${formatRelative(template.updatedAt)}`}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} className="mt-4" />

      <Dialog open={draftOpen} onOpenChange={setDraftOpen}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto scrollbar-slim">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">New template draft</DialogTitle>
            <DialogDescription>
              Drafts live only in this workspace until you submit them to Meta for review.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="space-y-4">
              <FormField label="Template name" htmlFor="template-name" hint="lowercase_letters_and_underscores">
                <Input
                  id="template-name"
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  placeholder="order_confirmation"
                  className="font-mono"
                  autoFocus
                />
              </FormField>

              <FormRow>
                <FormField label="Language">
                  <SelectMenu
                    value={draft.language}
                    onValueChange={(value) => setDraft({ ...draft, language: value })}
                    options={LANGUAGES}
                    className="w-full"
                    ariaLabel="Language"
                  />
                </FormField>
                <FormField label="Category">
                  <SelectMenu
                    value={draft.category}
                    onValueChange={(value) =>
                      setDraft({ ...draft, category: value as TemplateCategory })
                    }
                    options={templateCategoryOptions}
                    className="w-full"
                    ariaLabel="Category"
                  />
                </FormField>
              </FormRow>

              <FormField label="Header (optional)" htmlFor="template-header">
                <Input
                  id="template-header"
                  value={draft.header}
                  onChange={(event) => setDraft({ ...draft, header: event.target.value })}
                  placeholder="Your order is confirmed"
                />
              </FormField>

              <FormField
                label="Body"
                htmlFor="template-body"
                hint="Use {{1}}, {{2}} for variables. Keep it clear and specific."
              >
                <Textarea
                  id="template-body"
                  value={draft.body}
                  onChange={(event) => setDraft({ ...draft, body: event.target.value })}
                  rows={5}
                  placeholder={'Hello {{1}}, your order {{2}} is on its way.\nExpected delivery: {{3}}.'}
                />
              </FormField>

              <FormRow>
                <FormField label="Footer (optional)" htmlFor="template-footer">
                  <Input
                    id="template-footer"
                    value={draft.footer}
                    onChange={(event) => setDraft({ ...draft, footer: event.target.value })}
                    placeholder="Northwind Studio"
                  />
                </FormField>
                <FormField label="Quick reply (optional)" htmlFor="template-button">
                  <Input
                    id="template-button"
                    value={draft.buttonText}
                    onChange={(event) => setDraft({ ...draft, buttonText: event.target.value })}
                    placeholder="Track order"
                  />
                </FormField>
              </FormRow>

              {draftError ? (
                <p className="rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive">
                  {draftError}
                </p>
              ) : null}
            </div>

            <div className="space-y-3">
              <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Live preview
              </p>
              <div className="rounded-3xl border border-border/70 bg-[hsl(var(--muted)/0.35)] p-3">
                <TemplateBubble components={buildComponents(draft)} />
              </div>
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Meta reviews templates for clarity, category and variable use. A rejection reason is
                shown on the template if one comes back.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setDraftOpen(false)} disabled={createDraft.isPending}>
              Cancel
            </Button>
            <Button onClick={() => createDraft.mutate()} disabled={createDraft.isPending}>
              {createDraft.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UploadCloud className="h-4 w-4" />
              )}
              Save draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet
        open={Boolean(selectedId)}
        onOpenChange={(open) => !open && setSelectedId(null)}
      >
        <SheetContent className="w-full max-w-xl overflow-y-auto scrollbar-slim">
          {detail ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle className="truncate">{titleCase(detail.name)}</SheetTitle>
                  <StatusBadge status={detail.status} />
                </div>
                <SheetDescription className="font-mono">
                  {detail.name} · {detail.language} · {titleCase(detail.category)}
                </SheetDescription>
              </SheetHeader>

              <TemplateBubble components={detail.components} />

              {detail.rejectionReason ? (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/[0.06] p-3 text-xs text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Meta rejected this template</p>
                    <p className="mt-0.5 leading-relaxed">{detail.rejectionReason}</p>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3 rounded-xl border border-border/60 bg-muted/20 p-4 sm:grid-cols-2">
                <DetailLine label="Status" value={<StatusBadge status={detail.status} />} />
                <DetailLine label="Category" value={titleCase(detail.category)} />
                <DetailLine
                  label="Variables"
                  value={
                    detail.variables.length > 0
                      ? detail.variables.map((variable) => variable.key).join(', ')
                      : 'None'
                  }
                />
                <DetailLine
                  label="Provider template"
                  value={detail.providerTemplateId ?? 'Not submitted'}
                />
                <DetailLine
                  label="Updated"
                  value={formatRelative(detail.updatedAt)}
                />
                <DetailLine
                  label="Synced"
                  value={detail.syncedAt ? formatRelative(detail.syncedAt) : 'Never'}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {can('templates:write') && detail.isLocalDraft ? (
                  <Button
                    size="sm"
                    onClick={() => submitTemplate.mutate(detail.id)}
                    disabled={submitTemplate.isPending}
                  >
                    {submitTemplate.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="h-3.5 w-3.5" />
                    )}
                    Submit to Meta
                  </Button>
                ) : null}
                {can('templates:write') ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setDeleteTarget(detail)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                ) : null}
              </div>

              {detail.isLocalDraft ? (
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  Submission requires a live Meta Cloud API provider. While the mock provider is
                  active the API will refuse the submit — the draft stays safe.
                </p>
              ) : null}
            </>
          ) : (
            <div className="space-y-3">
              <div className="h-6 w-1/2 animate-pulse rounded bg-muted" />
              <div className="h-40 animate-pulse rounded-xl bg-muted" />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this template?"
        description={
          deleteTarget
            ? `${deleteTarget.name} will be removed from the workspace. Approved Meta templates can be re-synced later.`
            : undefined
        }
        confirmLabel="Delete template"
        destructive
        loading={deleteTemplate.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteTemplate.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}
