'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  CornerUpLeft,
  Inbox,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  Send,
  Sparkles,
  StickyNote,
  Tag,
  UserRound,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ContactDetailDto,
  ConversationDetailDto,
  ConversationSummaryDto,
  MessageDto,
  Paginated,
  TenantMemberDto,
} from '@wa-crm/shared-types';
import { api, errorMessage } from '@/lib/api-client';
import { useAuthStore, usePermissions } from '@/lib/auth-store';
import { useDebouncedValue } from '@/lib/hooks';
import { queryKeys } from '@/lib/query-keys';
import {
  formatChatStamp,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatRelative,
  initials,
  titleCase,
  toDate,
  truncate,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { conversationPriorityOptions, conversationStatusOptions } from '@/lib/options';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorPanel, LoadingPanel } from '@/components/app/panel';
import { FilterChip, SearchField, SelectMenu } from '@/components/app/filters';

type ThreadEntry =
  | { kind: 'message'; id: string; at: string; message: MessageDto }
  | { kind: 'note'; id: string; at: string; note: ConversationDetailDto['notes'][number] };

const PRIORITY_DOT: Record<string, string> = {
  LOW: 'bg-muted-foreground/40',
  NORMAL: 'bg-info',
  HIGH: 'bg-gold',
  URGENT: 'bg-destructive',
};

export default function InboxPage() {
  const { can } = usePermissions();
  const currentUser = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();

  const [status, setStatus] = React.useState<'ALL' | 'OPEN' | 'PENDING' | 'RESOLVED'>('OPEN');
  const [sort, setSort] = React.useState<'recent' | 'oldest' | 'unread'>('recent');
  const [mine, setMine] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [composerMode, setComposerMode] = React.useState<'reply' | 'note'>('reply');
  const [draft, setDraft] = React.useState('');

  const debouncedSearch = useDebouncedValue(search, 350);
  React.useEffect(() => setPage(1), [status, sort, mine, debouncedSearch]);

  const listParams = React.useMemo(
    () => ({
      page,
      pageSize: 30,
      ...(status !== 'ALL' ? { status } : {}),
      sort,
      ...(mine ? { mine: 'true' as const } : {}),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
    }),
    [page, status, sort, mine, debouncedSearch],
  );

  const conversationsQuery = useQuery({
    queryKey: queryKeys.conversations.list(listParams),
    queryFn: () => api.get<Paginated<ConversationSummaryDto>>('/conversations', { query: listParams }),
    enabled: can('inbox:read'),
    refetchInterval: 30_000,
  });

  const detailQuery = useQuery({
    queryKey: queryKeys.conversations.detail(selectedId ?? 'none'),
    queryFn: () => api.get<ConversationDetailDto>(`/conversations/${selectedId}`),
    enabled: Boolean(selectedId) && can('inbox:read'),
  });

  const teamQuery = useQuery({
    queryKey: queryKeys.team.members,
    queryFn: () => api.get<TenantMemberDto[]>('/team'),
    enabled: can('team:read'),
    staleTime: 120_000,
  });

  const conversations = conversationsQuery.data?.data ?? [];
  const meta = conversationsQuery.data?.meta;
  const detail = detailQuery.data;

  React.useEffect(() => {
    if (!selectedId && conversations.length > 0) {
      setSelectedId(conversations[0]?.id ?? null);
    }
  }, [conversations, selectedId]);

  const markRead = useMutation({
    mutationFn: (id: string) => api.post(`/conversations/${id}/read`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });

  React.useEffect(() => {
    if (detail && detail.unreadCount > 0) {
      markRead.mutate(detail.id);
    }
    // Only react to a conversation id / unread transition, not the mutation object.
  }, [detail?.id, detail?.unreadCount]);

  const sendMessage = useMutation({
    mutationFn: (input: { mode: 'reply' | 'note'; body: string }) =>
      input.mode === 'note'
        ? api.post(`/conversations/${selectedId}/notes`, { body: input.body })
        : api.post<MessageDto>(`/conversations/${selectedId}/messages`, {
            type: 'TEXT',
            body: input.body,
          }),
    onSuccess: (_data, input) => {
      setDraft('');
      toast.success(input.mode === 'note' ? 'Note added for the team.' : 'Message sent.');
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.detail(selectedId ?? '') });
      void queryClient.invalidateQueries({ queryKey: ['conversations', 'list'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const updateConversation = useMutation({
    mutationFn: (patch: Record<string, unknown>) =>
      api.patch<ConversationDetailDto>(`/conversations/${selectedId}`, patch),
    onSuccess: () => {
      toast.success('Conversation updated.');
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const assignConversation = useMutation({
    mutationFn: (assigneeId: string | null) =>
      api.post<ConversationDetailDto>(`/conversations/${selectedId}/assign`, {
        assigneeId,
      }),
    onSuccess: () => {
      toast.success('Assignment updated.');
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const submitDraft = () => {
    const body = draft.trim();
    if (!body || !selectedId) return;
    sendMessage.mutate({ mode: composerMode, body });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitDraft();
    }
  };

  if (!can('inbox:read')) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <EmptyState
          icon={Lock}
          title="The inbox is not part of your role"
          description="Ask a workspace owner to grant you inbox access."
        />
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] w-full flex-col overflow-hidden">
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border/70 px-4 md:px-6">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-xl font-medium tracking-tight">Shared inbox</h1>
          <span className="hidden items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary sm:inline-flex">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
            {formatNumber(meta?.total ?? 0)} in view
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-lg text-muted-foreground"
            onClick={() => void conversationsQuery.refetch()}
            aria-label="Refresh conversations"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', conversationsQuery.isFetching && 'animate-spin')} />
          </Button>
          {can('contacts:read') ? (
            <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-[11px]">
              <Link href="/contacts">
                <Users className="h-3.5 w-3.5" />
                Contacts
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Conversation list */}
        <aside
          className={cn(
            'flex w-full flex-col border-r border-border/70 bg-card/40 md:w-[340px] lg:w-[372px]',
            selectedId && 'hidden md:flex',
          )}
        >
          <div className="shrink-0 space-y-2.5 border-b border-border/60 p-3">
            <SearchField value={search} onChange={setSearch} placeholder="Search people or messages…" />
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'OPEN', 'PENDING', 'RESOLVED'] as const).map((value) => (
                <FilterChip
                  key={value}
                  active={status === value}
                  onClick={() => setStatus(value)}
                >
                  {value === 'ALL' ? 'All' : titleCase(value)}
                </FilterChip>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <SelectMenu
                value={sort}
                onValueChange={(value) => setSort(value as typeof sort)}
                options={[
                  { value: 'recent', label: 'Newest first' },
                  { value: 'oldest', label: 'Oldest first' },
                  { value: 'unread', label: 'Unread first' },
                ]}
                ariaLabel="Sort conversations"
                className="min-w-0 flex-1"
              />
              <button
                type="button"
                onClick={() => setMine((value) => !value)}
                className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition',
                  mine
                    ? 'border-primary/30 bg-primary/10 text-primary'
                    : 'border-border/80 bg-background text-muted-foreground hover:text-foreground',
                )}
              >
                <UserRound className="h-3.5 w-3.5" />
                Mine
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-slim">
            {conversationsQuery.isError ? (
              <div className="p-3">
                <ErrorPanel
                  error={conversationsQuery.error}
                  onRetry={() => void conversationsQuery.refetch()}
                />
              </div>
            ) : conversationsQuery.isLoading ? (
              <div className="p-4">
                <LoadingPanel rows={7} />
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={Inbox}
                  title="Nothing in this view"
                  description="Try another status, clear the search, or wait for the next message."
                  className="border-0 bg-transparent py-10"
                />
              </div>
            ) : (
              <ul className="divide-y divide-border/50">
                {conversations.map((conversation) => (
                  <ConversationRow
                    key={conversation.id}
                    conversation={conversation}
                    active={conversation.id === selectedId}
                    onSelect={() => setSelectedId(conversation.id)}
                  />
                ))}
              </ul>
            )}
          </div>

          {meta && meta.totalPages > 1 ? (
            <div className="flex shrink-0 items-center justify-between border-t border-border/60 px-3 py-2 text-[11px] text-muted-foreground">
              <span>
                {meta.page} / {meta.totalPages}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  disabled={!meta.hasPrevious}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  disabled={!meta.hasNext}
                  onClick={() => setPage((value) => value + 1)}
                  aria-label="Next page"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : null}
        </aside>

        {/* Thread */}
        <section className={cn('flex min-w-0 flex-1 flex-col', !selectedId && 'hidden md:flex')}>
          {!selectedId ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon={MessageSquare}
                title="Choose a conversation"
                description="Every message, note and piece of context will appear here."
              />
            </div>
          ) : detailQuery.isError ? (
            <div className="p-4">
              <ErrorPanel error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
            </div>
          ) : detailQuery.isLoading || !detail ? (
            <div className="p-6">
              <LoadingPanel rows={8} />
            </div>
          ) : (
            <>
              <ThreadHeader
                detail={detail}
                onBack={() => setSelectedId(null)}
                onResolve={() => updateConversation.mutate({ status: 'RESOLVED' })}
                canManage={can('conversations:manage')}
                resolving={updateConversation.isPending}
              />

              <ServiceWindowBanner detail={detail} />

              <ThreadBody detail={detail} />

              <Composer
                mode={composerMode}
                onModeChange={setComposerMode}
                value={draft}
                onChange={setDraft}
                onKeyDown={onKeyDown}
                onSend={submitDraft}
                sending={sendMessage.isPending}
                windowOpen={detail.serviceWindow.open}
              />
            </>
          )}
        </section>

        {/* Contact panel */}
        {detail ? (
          <aside className="hidden w-[300px] shrink-0 flex-col border-l border-border/70 bg-card/40 xl:flex">
            <ContactPanel
              detail={detail}
              team={teamQuery.data ?? []}
              canAssign={can('inbox:assign')}
              canManage={can('conversations:manage')}
              currentUserId={currentUser?.id ?? null}
              onAssign={(assigneeId) => assignConversation.mutate(assigneeId)}
              onUpdate={(patch) => updateConversation.mutate(patch)}
              assigning={assignConversation.isPending}
              updating={updateConversation.isPending}
            />
          </aside>
        ) : null}
      </div>
    </div>
  );
}

function ConversationRow({
  conversation,
  active,
  onSelect,
}: {
  conversation: ConversationSummaryDto;
  active: boolean;
  onSelect: () => void;
}) {
  const priorityTone = PRIORITY_DOT[conversation.priority] ?? PRIORITY_DOT.NORMAL;

  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          'relative flex w-full items-start gap-3 px-3 py-3 text-left transition',
          active ? 'bg-primary/[0.07]' : 'hover:bg-muted/40',
        )}
      >
        {active ? (
          <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-gold" />
        ) : null}
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/70 bg-gradient-to-br from-primary/15 to-gold/10 text-[11px] font-semibold text-foreground">
          {initials(conversation.contact.name)}
          <span
            className={cn(
              'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card',
              priorityTone,
            )}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-xs font-semibold text-foreground">
              {conversation.contact.name || conversation.contact.phone}
            </span>
            <span className="shrink-0 text-[10px] text-muted-foreground">
              {formatChatStamp(conversation.lastMessageAt)}
            </span>
          </span>
          <span className="mt-0.5 flex items-center gap-1.5">
            {conversation.unreadCount > 0 ? (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">
                {conversation.unreadCount > 9 ? '9+' : conversation.unreadCount}
              </span>
            ) : null}
            <span className="line-clamp-1 flex-1 text-[11px] leading-relaxed text-muted-foreground">
              {truncate(conversation.lastMessagePreview, 68) || 'No messages yet'}
            </span>
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1">
            <span
              className={cn(
                'rounded-full border px-1.5 py-px text-[9px] font-semibold uppercase tracking-[0.06em]',
                conversation.status === 'OPEN'
                  ? 'border-primary/25 bg-primary/10 text-primary'
                  : conversation.status === 'PENDING'
                    ? 'border-gold/30 bg-gold/10 text-gold'
                    : 'border-border bg-muted text-muted-foreground',
              )}
            >
              {conversation.status}
            </span>
            {conversation.labels.slice(0, 2).map((label) => (
              <span
                key={label.id}
                className="rounded-full border border-border/70 bg-muted/50 px-1.5 py-px text-[9px] text-muted-foreground"
              >
                {label.name}
              </span>
            ))}
            {conversation.assignee ? (
              <span className="ml-auto truncate text-[9px] text-muted-foreground">
                {conversation.assignee.name.split(' ')[0]}
              </span>
            ) : (
              <span className="ml-auto text-[9px] font-medium text-destructive">Unassigned</span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

function ThreadHeader({
  detail,
  onBack,
  onResolve,
  canManage,
  resolving,
}: {
  detail: ConversationDetailDto;
  onBack: () => void;
  onResolve: () => void;
  canManage: boolean;
  resolving: boolean;
}) {
  return (
    <header className="flex shrink-0 items-center gap-3 border-b border-border/70 bg-card/60 px-4 py-3">
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 md:hidden"
        onClick={onBack}
        aria-label="Back to conversations"
      >
        <ArrowLeft className="h-4 w-4" />
      </Button>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/70 bg-gradient-to-br from-primary/15 to-gold/10 text-[11px] font-semibold">
        {initials(detail.contact.name)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-semibold text-foreground">
            {detail.contact.name || detail.contact.phone}
          </p>
          <StatusBadge status={detail.priority} />
        </div>
        <p className="truncate text-[10px] text-muted-foreground">
          {detail.contact.phone}
          {detail.assignee ? ` · handled by ${detail.assignee.name}` : ' · unassigned'}
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        <StatusBadge status={detail.status} />
        {canManage && detail.status !== 'RESOLVED' ? (
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-[11px]"
            onClick={onResolve}
            disabled={resolving}
          >
            {resolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCheck className="h-3.5 w-3.5" />}
            Resolve
          </Button>
        ) : null}
      </div>
    </header>
  );
}

function ServiceWindowBanner({ detail }: { detail: ConversationDetailDto }) {
  if (detail.serviceWindow.open) {
    return (
      <div className="flex shrink-0 items-center gap-2 border-b border-primary/15 bg-primary/[0.06] px-4 py-1.5 text-[10px] text-primary">
        <Clock3 className="h-3 w-3" />
        Reply window open ·{' '}
        {detail.serviceWindow.remainingSeconds > 0
          ? `${formatDuration(detail.serviceWindow.remainingSeconds)} remaining`
          : 'closing soon'}
      </div>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-gold/20 bg-gold/[0.06] px-4 py-1.5 text-[10px] text-gold">
      <AlertCircle className="h-3 w-3" />
      The 24-hour service window is closed. Send an approved template to reopen the conversation.
    </div>
  );
}

function ThreadBody({ detail }: { detail: ConversationDetailDto }) {
  const bottomRef = React.useRef<HTMLDivElement | null>(null);

  const entries = React.useMemo<ThreadEntry[]>(() => {
    const messages: ThreadEntry[] = detail.messages.map((message) => ({
      kind: 'message',
      id: `m-${message.id}`,
      at: message.createdAt,
      message,
    }));
    const notes: ThreadEntry[] = detail.notes.map((note) => ({
      kind: 'note',
      id: `n-${note.id}`,
      at: note.createdAt,
      note,
    }));
    return [...messages, ...notes].sort((a, b) => a.at.localeCompare(b.at));
  }, [detail.messages, detail.notes]);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [entries.length, detail.id]);

  if (entries.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          icon={Sparkles}
          title="A blank page"
          description="Send the first message or leave a note for the team."
          className="border-0 bg-transparent"
        />
      </div>
    );
  }

  let lastDay = '';

  return (
    <div className="min-h-0 flex-1 overflow-y-auto scrollbar-slim">
      <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-5">
        {entries.map((entry) => {
          const date = toDate(entry.at);
          const day = date ? date.toDateString() : '';
          const showDay = day !== lastDay;
          lastDay = day;

          return (
            <React.Fragment key={entry.id}>
              {showDay ? (
                <div className="my-2 flex items-center gap-3">
                  <span className="h-px flex-1 bg-border/60" />
                  <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                    {date ? formatDateTime(entry.at) : ''}
                  </span>
                  <span className="h-px flex-1 bg-border/60" />
                </div>
              ) : null}
              {entry.kind === 'note' ? (
                <NoteBubble note={entry.note} />
              ) : (
                <MessageBubble message={entry.message} />
              )}
            </React.Fragment>
          );
        })}
        <div ref={bottomRef} className="h-1" />
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: MessageDto }) {
  const outbound = message.direction === 'OUTBOUND';
  const image =
    message.attachments.find(
      (attachment) => attachment.kind === 'image' || attachment.mimeType?.startsWith('image/'),
    ) ?? null;
  const file = message.attachments.find((attachment) => attachment.id !== image?.id);

  return (
    <div className={cn('flex w-full', outbound ? 'justify-end' : 'justify-start')}>
      <div className={cn('max-w-[82%] space-y-1 sm:max-w-[74%]', outbound && 'items-end')}>
        {!outbound ? (
          <p className="pl-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {message.sender?.name ?? 'Customer'}
          </p>
        ) : null}
        <div
          className={cn(
            'relative overflow-hidden rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed shadow-sm',
            outbound
              ? 'rounded-tr-md bg-primary text-primary-foreground'
              : 'rounded-tl-md border border-border/70 bg-card text-foreground',
            message.status === 'FAILED' && 'border border-destructive/40 bg-destructive/10 text-destructive',
          )}
        >
          {image?.url ? (
            <a href={image.url} target="_blank" rel="noreferrer" className="mb-2 block">
              <img
                src={image.url}
                alt={image.filename ?? 'Attachment'}
                className="max-h-64 w-full rounded-lg object-cover"
              />
            </a>
          ) : null}
          {message.body ? <p className="whitespace-pre-wrap break-words">{message.body}</p> : null}
          {file ? (
            <a
              href={file.url ?? '#'}
              target="_blank"
              rel="noreferrer"
              className={cn(
                'mt-1.5 flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px]',
                outbound
                  ? 'border-primary-foreground/25 bg-primary-foreground/10'
                  : 'border-border/70 bg-muted/40',
              )}
            >
              <Tag className="h-3 w-3" />
              {file.filename ?? 'Attachment'}
            </a>
          ) : null}
          <div
            className={cn(
              'mt-1 flex items-center justify-end gap-1 text-[9px]',
              outbound ? 'text-primary-foreground/70' : 'text-muted-foreground',
            )}
          >
            <span>{formatChatStamp(message.createdAt)}</span>
            {outbound ? <MessageTicks status={message.status} /> : null}
          </div>
          {message.status === 'FAILED' && message.errorMessage ? (
            <p className="mt-1 text-[10px] font-medium">{message.errorMessage}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function MessageTicks({ status }: { status: string }) {
  if (status === 'FAILED') return <AlertCircle className="h-2.5 w-2.5" />;
  if (status === 'READ') return <CheckCheck className="h-2.5 w-2.5 text-sky-300" />;
  if (status === 'DELIVERED') return <CheckCheck className="h-2.5 w-2.5" />;
  if (status === 'SENT') return <Check className="h-2.5 w-2.5" />;
  return <Clock3 className="h-2.5 w-2.5" />;
}

function NoteBubble({ note }: { note: ConversationDetailDto['notes'][number] }) {
  return (
    <div className="mx-auto w-full max-w-xl rounded-xl border border-gold/25 bg-gold/[0.07] px-3.5 py-2.5">
      <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-gold">
        <StickyNote className="h-6 w-6" />
        Internal note · {note.author?.name ?? 'System'}
      </div>
      <p className="mt-1 whitespace-pre-wrap text-[12px] leading-relaxed text-foreground">
        {note.body}
      </p>
      <p className="mt-1 text-right text-[9px] text-muted-foreground">
        {formatRelative(note.createdAt)}
      </p>
    </div>
  );
}

function Composer({
  mode,
  onModeChange,
  value,
  onChange,
  onKeyDown,
  onSend,
  sending,
  windowOpen,
}: {
  mode: 'reply' | 'note';
  onModeChange: (mode: 'reply' | 'note') => void;
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onSend: () => void;
  sending: boolean;
  windowOpen: boolean;
}) {
  return (
    <div className="shrink-0 border-t border-border/70 bg-card/70 p-3">
      <div className="mb-2 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onModeChange('reply')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition',
            mode === 'reply'
              ? 'border-primary/30 bg-primary/10 text-primary'
              : 'border-border/70 text-muted-foreground hover:text-foreground',
          )}
        >
          <CornerUpLeft className="h-3 w-3" />
          Reply
        </button>
        <button
          type="button"
          onClick={() => onModeChange('note')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition',
            mode === 'note'
              ? 'border-gold/30 bg-gold/10 text-gold'
              : 'border-border/70 text-muted-foreground hover:text-foreground',
          )}
        >
          <StickyNote className="h-3 w-3" />
          Internal note
        </button>
        {!windowOpen && mode === 'reply' ? (
          <span className="ml-auto hidden text-[10px] text-gold sm:inline">
            Window closed — a template will be required
          </span>
        ) : null}
      </div>
      <div className="relative">
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
          placeholder={
            mode === 'note'
              ? 'Leave context for the team — never sent to WhatsApp'
              : 'Write a considered reply… (Enter to send, Shift+Enter for a new line)'
          }
          className={cn(
            'max-h-40 min-h-[58px] w-full resize-none rounded-xl border bg-background px-3.5 py-2.5 pr-12 text-[13px] leading-relaxed outline-none transition placeholder:text-muted-foreground focus:ring-2',
            mode === 'note'
              ? 'border-gold/30 focus:border-gold/50 focus:ring-gold/15'
              : 'border-border/80 focus:border-primary/40 focus:ring-primary/15',
          )}
        />
        <Button
          size="icon"
          onClick={onSend}
          disabled={!value.trim() || sending}
          className={cn(
            'absolute bottom-2.5 right-2.5 h-8 w-8 rounded-lg',
            mode === 'note' && 'bg-gold text-gold-foreground hover:bg-gold/90',
          )}
          aria-label={mode === 'note' ? 'Add note' : 'Send message'}
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        </Button>
      </div>
    </div>
  );
}

function ContactPanel({
  detail,
  team,
  canAssign,
  canManage,
  currentUserId,
  onAssign,
  onUpdate,
  assigning,
  updating,
}: {
  detail: ConversationDetailDto;
  team: TenantMemberDto[];
  canAssign: boolean;
  canManage: boolean;
  currentUserId: string | null;
  onAssign: (assigneeId: string | null) => void;
  onUpdate: (patch: Record<string, unknown>) => void;
  assigning: boolean;
  updating: boolean;
}) {
  const contact = detail.contactDetail;
  const { can } = usePermissions();
  const contactQuery = useQuery({
    queryKey: queryKeys.contacts.detail(contact.id),
    queryFn: () => api.get<ContactDetailDto>(`/contacts/${contact.id}`),
    enabled: can('contacts:read'),
    staleTime: 60_000,
  });
  const stats = contactQuery.data?.stats;
  const assigneeOptions = [
    { value: 'auto', label: 'Auto assign' },
    ...team.map((member) => ({ value: member.userId, label: member.name })),
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto scrollbar-slim">
      <div className="border-b border-border/60 p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-gradient-to-br from-primary/15 to-gold/10 text-xs font-semibold">
            {initials(contact.name)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{contact.name || contact.phone}</p>
            <p className="truncate text-[10px] text-muted-foreground">{contact.phone}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <StatusBadge status={contact.consentStatus} />
          {contact.tags.map((tag) => (
            <span
              key={tag.id}
              className="rounded-full border border-border/70 bg-muted/50 px-2 py-0.5 text-[9px] text-muted-foreground"
            >
              {tag.name}
            </span>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button asChild variant="outline" size="sm" className="h-8 justify-start gap-1.5 text-[10px]">
            <Link href={`/contacts?contact=${contact.id}`}>
              <ArrowUpRight className="h-3 w-3" />
              Open contact
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 justify-start gap-1.5 text-[10px]"
            onClick={() => {
              void navigator.clipboard
                .writeText(contact.phone)
                .then(() => toast.success('Phone copied.'))
                .catch(() => toast.error('Could not copy the number.'));
            }}
          >
            <Copy className="h-3 w-3" />
            Copy number
          </Button>
        </div>
      </div>

      <div className="space-y-4 border-b border-border/60 p-4">
        <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Conversation controls
        </p>

        {canManage ? (
          <label className="block space-y-1.5">
            <span className="text-[10px] font-medium text-muted-foreground">Status</span>
            <SelectMenu
              value={detail.status}
              onValueChange={(value) => onUpdate({ status: value })}
              options={conversationStatusOptions}
              className="w-full"
              disabled={updating}
              ariaLabel="Conversation status"
            />
          </label>
        ) : null}

        {canManage ? (
          <label className="block space-y-1.5">
            <span className="text-[10px] font-medium text-muted-foreground">Priority</span>
            <SelectMenu
              value={detail.priority}
              onValueChange={(value) => onUpdate({ priority: value })}
              options={conversationPriorityOptions}
              className="w-full"
              disabled={updating}
              ariaLabel="Conversation priority"
            />
          </label>
        ) : null}

        {canAssign ? (
          <div className="space-y-1.5">
            <span className="text-[10px] font-medium text-muted-foreground">Assignee</span>
            <SelectMenu
              value={detail.assignee?.id ?? 'auto'}
              onValueChange={(value) => onAssign(value === 'auto' ? null : value)}
              options={assigneeOptions}
              className="w-full"
              disabled={assigning}
              placeholder={detail.assignee?.name ?? 'Auto assign'}
              ariaLabel="Assignee"
            />
            {currentUserId && detail.assignee?.id !== currentUserId ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-full text-[10px]"
                onClick={() => onAssign(currentUserId)}
                disabled={assigning}
              >
                <UserRound className="h-3 w-3" />
                Assign to me
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="space-y-3 border-b border-border/60 p-4">
        <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Contact detail
        </p>
        <InfoLine icon={Phone} value={contact.phone} />
        <InfoLine icon={Mail} value={contact.email ?? 'No email on file'} />
        <InfoLine icon={MapPin} value={contact.company ?? 'No company on file'} />
        <InfoLine
          icon={Clock3}
          value={`Last contacted ${formatRelative(contact.lastContactedAt)}`}
        />
        <InfoLine icon={UserRound} value={`Source: ${contact.source ?? 'manual'}`} />
      </div>

      <div className="p-4">
        <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          With this contact
        </p>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          {[
            { label: 'Messages', value: stats?.totalMessages ?? 0 },
            { label: 'Conversations', value: stats?.conversationCount ?? 0 },
            { label: 'Inbound', value: stats?.inboundMessages ?? 0 },
            { label: 'Outbound', value: stats?.outboundMessages ?? 0 },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-border/60 bg-muted/30 px-2.5 py-2 text-center"
            >
              <p className="font-display text-lg text-foreground">{formatNumber(item.value)}</p>
              <p className="text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                {item.label}
              </p>
            </div>
          ))}
        </div>
        {contact.notes ? (
          <div className="mt-3 rounded-xl border border-border/60 bg-muted/30 p-3">
            <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Notes
            </p>
            <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-foreground">
              {contact.notes}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function InfoLine({
  icon: Icon,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="break-words">{value}</span>
    </div>
  );
}
