'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowDownUp,
  CalendarClock,
  Download,
  FileSpreadsheet,
  Loader2,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Tag as TagIcon,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ContactDetailDto, ConsentStatus, Paginated } from '@wa-crm/shared-types';
import { api, downloadBlob, errorMessage } from '@/lib/api-client';
import { usePermissions } from '@/lib/auth-store';
import { useDebouncedValue } from '@/lib/hooks';
import { queryKeys } from '@/lib/query-keys';
import {
  formatDate,
  formatNumber,
  formatRelative,
  initials,
  titleCase,
  truncate,
} from '@/lib/format';
import { consentStatusOptions } from '@/lib/options';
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

interface TagDto {
  id: string;
  name: string;
  color: string;
  contactsCount: number;
  conversationsCount: number;
}

interface TimelineEntry {
  id: string;
  kind: 'MESSAGE' | 'CONVERSATION' | 'CAMPAIGN' | 'TASK';
  occurredAt: string;
  title: string;
  description: string | null;
  metadata: Record<string, unknown> | null;
}

interface ContactTimelineDto {
  contact: { id: string; name: string; createdAt: string };
  timeline: TimelineEntry[];
}

interface ImportPreview {
  summary: { total: number; valid: number; invalid: number; duplicates: number };
  rows: Array<{
    row: number;
    name: string | null;
    phone: string | null;
    status: 'VALID' | 'INVALID' | 'DUPLICATE_FILE' | 'DUPLICATE_EXISTING';
    errors: string[];
  }>;
}

interface ImportResult {
  created: number;
  skipped: number;
  invalid: number;
  errors: Array<{ row: number; message: string }>;
}

interface ContactFormState {
  name: string;
  phone: string;
  email: string;
  company: string;
  source: string;
  consentStatus: ConsentStatus;
  notes: string;
  tags: string;
}

const EMPTY_FORM: ContactFormState = {
  name: '',
  phone: '',
  email: '',
  company: '',
  source: '',
  consentStatus: 'UNKNOWN',
  notes: '',
  tags: '',
};

const ARCHIVED_OPTIONS = [
  { value: 'false', label: 'Active contacts' },
  { value: 'true', label: 'Archived only' },
  { value: 'all', label: 'Everything' },
];

const CONSENT_FILTER_OPTIONS = [{ value: 'all', label: 'Any consent' }, ...consentStatusOptions];

const SORT_OPTIONS = [
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'name:asc', label: 'Name A–Z' },
  { value: 'lastContactedAt:desc', label: 'Recently contacted' },
  { value: 'updatedAt:desc', label: 'Recently updated' },
];

const TIMELINE_TONE: Record<TimelineEntry['kind'], string> = {
  MESSAGE: 'border-primary/25 bg-primary/10 text-primary',
  CONVERSATION: 'border-info/25 bg-info/10 text-info',
  CAMPAIGN: 'border-gold/25 bg-gold/10 text-gold',
  TASK: 'border-violet-500/25 bg-violet-500/10 text-violet-400',
};

export default function ContactsPage() {
  const { can } = usePermissions();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [tag, setTag] = React.useState('all');
  const [consent, setConsent] = React.useState('all');
  const [archived, setArchived] = React.useState('false');
  const [sort, setSort] = React.useState('createdAt:desc');
  const [page, setPage] = React.useState(1);

  const debouncedSearch = useDebouncedValue(search, 350);
  React.useEffect(() => setPage(1), [debouncedSearch, tag, consent, archived, sort]);

  const [sortBy, sortOrder] = sort.split(':') as [string, 'asc' | 'desc'];

  const listParams = React.useMemo(
    () => ({
      page,
      pageSize: 25,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(tag !== 'all' ? { tag } : {}),
      ...(consent !== 'all' ? { consentStatus: consent } : {}),
      archived,
      sortBy,
      sortOrder,
    }),
    [page, debouncedSearch, tag, consent, archived, sortBy, sortOrder],
  );

  const contactsQuery = useQuery({
    queryKey: queryKeys.contacts.list(listParams),
    queryFn: () => api.get<Paginated<ContactDetailDto>>('/contacts', { query: listParams }),
    enabled: can('contacts:read'),
  });

  const tagsQuery = useQuery({
    queryKey: queryKeys.contacts.tags,
    queryFn: () => api.get<TagDto[]>('/tags'),
    enabled: can('contacts:read'),
    staleTime: 120_000,
  });

  const contacts = contactsQuery.data?.data ?? [];
  const meta = contactsQuery.data?.meta;
  const tags = tagsQuery.data ?? [];

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['contacts'] });
  };

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ContactDetailDto | null>(null);
  const [form, setForm] = React.useState<ContactFormState>(EMPTY_FORM);
  const [formError, setFormError] = React.useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (contact: ContactDetailDto) => {
    setEditing(contact);
    setForm({
      name: contact.name,
      phone: contact.phone,
      email: contact.email ?? '',
      company: contact.company ?? '',
      source: contact.source ?? '',
      consentStatus: contact.consentStatus,
      notes: contact.notes ?? '',
      tags: contact.tags.map((item) => item.name).join(', '),
    });
    setFormError(null);
    setFormOpen(true);
  };

  const saveContact = useMutation({
    mutationFn: () => {
      const name = form.name.trim();
      const phone = form.phone.trim();
      if (name.length < 1) throw new Error('Name is required.');
      if (!/^\+[1-9]\d{6,14}$/.test(phone)) {
        throw new Error('Use an E.164 phone number, for example +14155550123.');
      }
      const payload = {
        name,
        phone,
        email: form.email.trim() || undefined,
        company: form.company.trim() || undefined,
        source: form.source.trim() || undefined,
        notes: form.notes.trim() || undefined,
        consentStatus: form.consentStatus,
        tags: form.tags
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 20),
      };
      return editing
        ? api.patch<ContactDetailDto>(`/contacts/${editing.id}`, payload)
        : api.post<ContactDetailDto>('/contacts', payload);
    },
    onSuccess: (contact) => {
      toast.success(editing ? 'Contact updated.' : 'Contact created.');
      setFormOpen(false);
      setEditing(null);
      refreshAll();
      void queryClient.invalidateQueries({ queryKey: queryKeys.contacts.detail(contact.id) });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const archiveContact = useMutation({
    mutationFn: (input: { id: string; archived: boolean }) =>
      api.patch<ContactDetailDto>(`/contacts/${input.id}`, { archived: input.archived }),
    onSuccess: (_data, input) => {
      toast.success(input.archived ? 'Contact archived.' : 'Contact restored.');
      refreshAll();
      void queryClient.invalidateQueries({ queryKey: queryKeys.contacts.detail(input.id) });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [deleteTarget, setDeleteTarget] = React.useState<ContactDetailDto | null>(null);
  const deleteContact = useMutation({
    mutationFn: (id: string) => api.delete(`/contacts/${id}`),
    onSuccess: () => {
      toast.success('Contact deleted.');
      setDeleteTarget(null);
      setSelectedId(null);
      refreshAll();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const exportContacts = useMutation({
    mutationFn: async () => {
      const blob = await api.download('/contacts/export', { query: listParams });
      downloadBlob(blob, `contacts-${new Date().toISOString().slice(0, 10)}.csv`);
    },
    onSuccess: () => toast.success('Export ready. Check your downloads.'),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);

  const detailQuery = useQuery({
    queryKey: queryKeys.contacts.detail(selectedId ?? 'none'),
    queryFn: () => api.get<ContactDetailDto>(`/contacts/${selectedId}`),
    enabled: Boolean(selectedId) && can('contacts:read'),
  });

  const timelineQuery = useQuery({
    queryKey: queryKeys.contacts.timeline(selectedId ?? 'none'),
    queryFn: () => api.get<ContactTimelineDto>(`/contacts/${selectedId}/timeline`),
    enabled: Boolean(selectedId) && can('contacts:read'),
  });

  const detail = detailQuery.data;

  if (!can('contacts:read')) {
    return (
      <PageContainer>
        <PageHeader eyebrow="Audience" title="Contacts" description="Your customer ledger." />
        <EmptyState
          className="mt-6"
          icon={Users}
          title="Contacts are not part of your role"
          description="Ask a workspace owner for contacts access."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Audience"
        title="Contacts"
        description="One considered ledger of every person you talk to — consent, tags, history and the conversations around them."
        actions={
          <>
            {can('contacts:import') ? (
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                Import
              </Button>
            ) : null}
            {can('contacts:export') ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => exportContacts.mutate()}
                disabled={exportContacts.isPending}
              >
                {exportContacts.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Export
              </Button>
            ) : null}
            {can('contacts:write') ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                New contact
              </Button>
            ) : null}
          </>
        }
      />

      <Panel className="mt-6" contentClassName="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Search name, phone, email or company…"
            className="min-w-[14rem] flex-1"
          />
          <SelectMenu
            value={tag}
            onValueChange={setTag}
            ariaLabel="Filter by tag"
            options={[
              { value: 'all', label: 'All tags' },
              ...tags.map((item) => ({ value: item.id, label: item.name })),
            ]}
          />
          <SelectMenu
            value={consent}
            onValueChange={setConsent}
            ariaLabel="Filter by consent"
            options={CONSENT_FILTER_OPTIONS}
          />
          <SelectMenu
            value={archived}
            onValueChange={setArchived}
            ariaLabel="Archived filter"
            options={ARCHIVED_OPTIONS}
          />
          <SelectMenu
            value={sort}
            onValueChange={setSort}
            ariaLabel="Sort contacts"
            options={SORT_OPTIONS}
          />
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 sm:ml-auto"
            onClick={() => void contactsQuery.refetch()}
            aria-label="Refresh contacts"
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', contactsQuery.isFetching && 'animate-spin')}
            />
          </Button>
        </div>
      </Panel>

      <Panel
        className="mt-4"
        contentClassName="p-0"
        title="Directory"
        description={
          meta ? `${formatNumber(meta.total)} contacts · page ${meta.page} of ${meta.totalPages}` : undefined
        }
        action={
          tags.length > 0 ? (
            <div className="hidden flex-wrap items-center gap-1.5 lg:flex">
              {tags.slice(0, 4).map((item) => (
                <span
                  key={item.id}
                  className="inline-flex items-center gap-1 rounded-full border border-border/70 px-2 py-0.5 text-[10px] text-muted-foreground"
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.name}
                </span>
              ))}
            </div>
          ) : null
        }
      >
        {contactsQuery.isError ? (
          <div className="p-6 text-sm text-destructive">{errorMessage(contactsQuery.error)}</div>
        ) : contactsQuery.isLoading ? (
          <div className="p-5">
            <TableSkeleton rows={6} />
          </div>
        ) : contacts.length === 0 ? (
          <EmptyState
            className="m-4 border-0 bg-transparent"
            icon={Users}
            title="No contacts match this view"
            description="Adjust the filters or add someone new to the ledger."
            action={
              can('contacts:write') ? (
                <Button size="sm" variant="outline" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  Add a contact
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/60 text-left">
                  {['Contact', 'Tags', 'Consent', 'Source', 'Last contacted', 'Added'].map((label) => (
                    <th
                      key={label}
                      className="px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"
                    >
                      {label}
                    </th>
                  ))}
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {contacts.map((contact) => (
                  <tr
                    key={contact.id}
                    onClick={() => setSelectedId(contact.id)}
                    className="group cursor-pointer border-b border-border/40 transition last:border-0 hover:bg-muted/35"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/70 bg-gradient-to-br from-primary/15 to-gold/10 text-[11px] font-semibold">
                          {initials(contact.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {contact.name}
                          </p>
                          <p className="truncate font-mono text-[10px] text-muted-foreground">
                            {contact.phone}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex max-w-[180px] flex-wrap gap-1">
                        {contact.tags.length === 0 ? (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        ) : (
                          contact.tags.slice(0, 3).map((item) => (
                            <span
                              key={item.id}
                              className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-1.5 py-0.5 text-[9px] text-muted-foreground"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: item.color }}
                              />
                              {item.name}
                            </span>
                          ))
                        )}
                        {contact.tags.length > 3 ? (
                          <span className="text-[9px] text-muted-foreground">
                            +{contact.tags.length - 3}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={contact.consentStatus} />
                    </td>
                    <td className="px-5 py-3 text-[11px] text-muted-foreground">
                      {contact.source ? titleCase(contact.source) : 'Manual'}
                    </td>
                    <td className="px-5 py-3 text-[11px] text-muted-foreground">
                      {contact.lastContactedAt
                        ? formatRelative(contact.lastContactedAt)
                        : 'Never'}
                    </td>
                    <td className="px-5 py-3 text-[11px] text-muted-foreground">
                      {formatDate(contact.createdAt)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-1 opacity-0 transition group-hover:opacity-100">
                        {can('contacts:write') ? (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              aria-label="Edit contact"
                              onClick={(event) => {
                                event.stopPropagation();
                                openEdit(contact);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground"
                              aria-label={contact.archivedAt ? 'Restore contact' : 'Archive contact'}
                              onClick={(event) => {
                                event.stopPropagation();
                                archiveContact.mutate({
                                  id: contact.id,
                                  archived: !contact.archivedAt,
                                });
                              }}
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-5 pb-5">
          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      </Panel>

      <ContactDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        form={form}
        setForm={setForm}
        error={formError}
        saving={saveContact.isPending}
        onSubmit={() => saveContact.mutate()}
      />

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => {
          refreshAll();
          void queryClient.invalidateQueries({ queryKey: queryKeys.contacts.tags });
        }}
      />

      <Sheet open={Boolean(selectedId)} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent className="w-full max-w-2xl overflow-y-auto scrollbar-slim">
          {detail ? (
            <>
              <SheetHeader>
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full border border-border/70 bg-gradient-to-br from-primary/15 to-gold/10 font-display text-lg">
                    {initials(detail.name)}
                  </span>
                  <div className="min-w-0">
                    <SheetTitle className="truncate">{detail.name}</SheetTitle>
                    <SheetDescription className="font-mono">{detail.phone}</SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge status={detail.consentStatus} />
                {detail.archivedAt ? (
                  <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                    Archived
                  </span>
                ) : null}
                {detail.tags.map((item) => (
                  <span
                    key={item.id}
                    className="inline-flex items-center gap-1 rounded-full border border-border/70 px-2 py-0.5 text-[10px] text-muted-foreground"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    {item.name}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: 'Messages', value: detail.stats.totalMessages },
                  { label: 'Inbound', value: detail.stats.inboundMessages },
                  { label: 'Outbound', value: detail.stats.outboundMessages },
                  { label: 'Conversations', value: detail.stats.conversationCount },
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

              <div className="grid gap-3 rounded-xl border border-border/60 bg-muted/20 p-4 sm:grid-cols-2">
                <DetailLine icon={Phone} label="Phone" value={detail.phone} />
                <DetailLine icon={Mail} label="Email" value={detail.email ?? 'Not on file'} />
                <DetailLine
                  icon={TagIcon}
                  label="Company"
                  value={detail.company ?? 'Not on file'}
                />
                <DetailLine
                  icon={CalendarClock}
                  label="Last contacted"
                  value={
                    detail.lastContactedAt ? formatRelative(detail.lastContactedAt) : 'Never'
                  }
                />
                <DetailLine
                  icon={FileSpreadsheet}
                  label="Source"
                  value={detail.source ? titleCase(detail.source) : 'Manual'}
                />
                <DetailLine
                  icon={ArrowDownUp}
                  label="Added"
                  value={formatDate(detail.createdAt)}
                />
              </div>

              {detail.notes ? (
                <div className="rounded-xl border border-gold/20 bg-gold/[0.06] p-4">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-gold">
                    Notes
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-foreground">
                    {detail.notes}
                  </p>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <Button asChild variant="outline" size="sm">
                  <a href={`/inbox?contact=${detail.id}`}>
                    <MessageSquare className="h-3.5 w-3.5" />
                    Open conversation
                  </a>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a href={`/tasks?contact=${detail.id}`}>
                    <CalendarClock className="h-3.5 w-3.5" />
                    Tasks
                  </a>
                </Button>
                {can('contacts:write') ? (
                  <>
                    <Button variant="outline" size="sm" onClick={() => openEdit(detail)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        archiveContact.mutate({ id: detail.id, archived: !detail.archivedAt })
                      }
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {detail.archivedAt ? 'Restore' : 'Archive'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget(detail)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </>
                ) : null}
              </div>

              <div className="border-t border-border/60 pt-4">
                <p className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  <span className="h-px w-5 bg-gold/70" />
                  Timeline
                </p>
                {timelineQuery.isLoading ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Assembling the history…
                  </div>
                ) : timelineQuery.isError ? (
                  <p className="text-xs text-destructive">{errorMessage(timelineQuery.error)}</p>
                ) : (timelineQuery.data?.timeline.length ?? 0) === 0 ? (
                  <p className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center text-xs text-muted-foreground">
                    Nothing has happened yet. The first message or task will start the story.
                  </p>
                ) : (
                  <ol className="relative space-y-4 before:absolute before:left-[13px] before:top-2 before:h-[calc(100%-16px)] before:w-px before:bg-border/70">
                    {timelineQuery.data?.timeline.slice(0, 40).map((entry) => (
                      <li key={entry.id} className="relative pl-9">
                        <span
                          className={cn(
                            'absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full border',
                            TIMELINE_TONE[entry.kind],
                          )}
                        >
                          {entry.kind === 'MESSAGE' ? (
                            <MessageSquare className="h-3 w-3" />
                          ) : entry.kind === 'CAMPAIGN' ? (
                            <Upload className="h-3 w-3" />
                          ) : entry.kind === 'TASK' ? (
                            <CalendarClock className="h-3 w-3" />
                          ) : (
                            <Users className="h-3 w-3" />
                          )}
                        </span>
                        <p className="text-xs font-semibold text-foreground">{entry.title}</p>
                        {entry.description ? (
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                            {truncate(entry.description, 160)}
                          </p>
                        ) : null}
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          {formatRelative(entry.occurredAt)}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="h-6 w-1/2 animate-pulse rounded bg-muted" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
              <div className="h-32 animate-pulse rounded-xl bg-muted" />
            </div>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this contact?"
        description={
          deleteTarget
            ? `${deleteTarget.name} will be soft-deleted and removed from the directory. Conversations and history are retained.`
            : undefined
        }
        confirmLabel="Delete contact"
        destructive
        loading={deleteContact.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteContact.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}

function ContactDialog({
  open,
  onOpenChange,
  editing,
  form,
  setForm,
  error,
  saving,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: ContactDetailDto | null;
  form: ContactFormState;
  setForm: React.Dispatch<React.SetStateAction<ContactFormState>>;
  error: string | null;
  saving: boolean;
  onSubmit: () => void;
}) {
  const update = (patch: Partial<ContactFormState>) => setForm((current) => ({ ...current, ...patch }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto scrollbar-slim">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {editing ? 'Edit contact' : 'New contact'}
          </DialogTitle>
          <DialogDescription>
            Keep the ledger accurate. Consent is recorded with a timestamp when it changes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <FormRow>
            <FormField label="Full name" htmlFor="contact-name">
              <Input
                id="contact-name"
                value={form.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder="Amina Rahman"
                autoFocus
              />
            </FormField>
            <FormField label="Phone (E.164)" htmlFor="contact-phone" hint="Include the country code">
              <Input
                id="contact-phone"
                value={form.phone}
                onChange={(event) => update({ phone: event.target.value })}
                placeholder="+14155550123"
                className="font-mono"
              />
            </FormField>
          </FormRow>

          <FormRow>
            <FormField label="Email" htmlFor="contact-email">
              <Input
                id="contact-email"
                type="email"
                value={form.email}
                onChange={(event) => update({ email: event.target.value })}
                placeholder="amina@example.com"
              />
            </FormField>
            <FormField label="Company" htmlFor="contact-company">
              <Input
                id="contact-company"
                value={form.company}
                onChange={(event) => update({ company: event.target.value })}
                placeholder="Northwind"
              />
            </FormField>
          </FormRow>

          <FormRow>
            <FormField label="Consent">
              <SelectMenu
                value={form.consentStatus}
                onValueChange={(value) => update({ consentStatus: value as ConsentStatus })}
                options={consentStatusOptions}
                className="w-full"
                ariaLabel="Consent status"
              />
            </FormField>
            <FormField label="Source" htmlFor="contact-source">
              <Input
                id="contact-source"
                value={form.source}
                onChange={(event) => update({ source: event.target.value })}
                placeholder="website, referral, event…"
              />
            </FormField>
          </FormRow>

          <FormField label="Tags" htmlFor="contact-tags" hint="Comma separated, up to 20">
            <Input
              id="contact-tags"
              value={form.tags}
              onChange={(event) => update({ tags: event.target.value })}
              placeholder="VIP, wholesale, newsletter"
            />
          </FormField>

          <FormField label="Notes" htmlFor="contact-notes">
            <Textarea
              id="contact-notes"
              value={form.notes}
              onChange={(event) => update({ notes: event.target.value })}
              rows={3}
              placeholder="Anything the team should know before the next conversation."
            />
          </FormField>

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
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {editing ? 'Save changes' : 'Create contact'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<ImportPreview | null>(null);
  const [result, setResult] = React.useState<ImportResult | null>(null);

  const reset = () => {
    setFile(null);
    setPreview(null);
    setResult(null);
  };

  React.useEffect(() => {
    if (!open) reset();
  }, [open]);

  const previewMutation = useMutation({
    mutationFn: (input: File) => {
      const formData = new FormData();
      formData.append('file', input);
      return api.upload<ImportPreview>('/contacts/import/preview', formData);
    },
    onSuccess: (data) => setPreview(data),
    onError: (error) => toast.error(errorMessage(error)),
  });

  const commitMutation = useMutation({
    mutationFn: (input: File) => {
      const formData = new FormData();
      formData.append('file', input);
      return api.upload<ImportResult>('/contacts/import', formData);
    },
    onSuccess: (data) => {
      setResult(data);
      toast.success(`${data.created} contacts imported.`);
      onImported();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto scrollbar-slim">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Import contacts</DialogTitle>
          <DialogDescription>
            Upload a CSV with at least <span className="font-mono">name</span> and{' '}
            <span className="font-mono">phone</span> columns. Optional columns: email, company,
            notes, source, tags (semicolon separated) and consentStatus.
          </DialogDescription>
        </DialogHeader>

        <label
          className={cn(
            'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-border/80 bg-muted/20 px-6 py-10 text-center transition hover:border-primary/40 hover:bg-primary/[0.04]',
            previewMutation.isPending && 'pointer-events-none opacity-60',
          )}
        >
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(event) => {
              const next = event.target.files?.[0] ?? null;
              setFile(next);
              setPreview(null);
              setResult(null);
              if (next) previewMutation.mutate(next);
            }}
          />
          {previewMutation.isPending ? (
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          ) : (
            <Upload className="h-6 w-6 text-primary" />
          )}
          <p className="text-sm font-medium text-foreground">
            {file ? file.name : 'Choose a CSV file'}
          </p>
          <p className="text-[11px] text-muted-foreground">Up to 5 MB and 5,000 rows.</p>
        </label>

        {preview ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: 'Rows', value: preview.summary.total },
                { label: 'Valid', value: preview.summary.valid },
                { label: 'Invalid', value: preview.summary.invalid },
                { label: 'Duplicates', value: preview.summary.duplicates },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-border/60 bg-muted/30 px-2 py-2 text-center"
                >
                  <p className="font-display text-lg text-foreground">{formatNumber(item.value)}</p>
                  <p className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                    {item.label}
                  </p>
                </div>
              ))}
            </div>

            <div className="max-h-52 overflow-y-auto rounded-xl border border-border/60 scrollbar-slim">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b border-border/60 text-left">
                    {['Row', 'Name', 'Phone', 'Status'].map((label) => (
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
                  {preview.rows.slice(0, 60).map((row) => (
                    <tr key={row.row} className="border-b border-border/40 last:border-0">
                      <td className="px-3 py-1.5 text-muted-foreground">{row.row}</td>
                      <td className="px-3 py-1.5">{row.name ?? '—'}</td>
                      <td className="px-3 py-1.5 font-mono text-[10px]">{row.phone ?? '—'}</td>
                      <td className="px-3 py-1.5">
                        <span
                          className={cn(
                            'rounded-full px-1.5 py-0.5 text-[9px] font-semibold',
                            row.status === 'VALID'
                              ? 'bg-primary/10 text-primary'
                              : row.status === 'INVALID'
                                ? 'bg-destructive/10 text-destructive'
                                : 'bg-gold/10 text-gold',
                          )}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {result ? (
          <div className="rounded-xl border border-primary/20 bg-primary/[0.05] px-4 py-3 text-xs">
            <p className="font-semibold text-foreground">
              {result.created} created · {result.skipped} skipped · {result.invalid} invalid
            </p>
            {result.errors.length > 0 ? (
              <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                {result.errors.slice(0, 5).map((item) => (
                  <li key={`${item.row}-${item.message}`}>
                    Row {item.row}: {item.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            onClick={() => file && commitMutation.mutate(file)}
            disabled={!file || !preview || commitMutation.isPending || result !== null}
          >
            {commitMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Import {preview ? `${preview.summary.valid} valid` : 'contacts'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
