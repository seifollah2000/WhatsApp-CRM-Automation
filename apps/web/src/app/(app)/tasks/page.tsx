'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Paginated, TaskDto, TenantMemberDto } from '@wa-crm/shared-types';
import { api, errorMessage } from '@/lib/api-client';
import { usePermissions } from '@/lib/auth-store';
import { useDebouncedValue } from '@/lib/hooks';
import { queryKeys } from '@/lib/query-keys';
import { formatRelative, initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Panel } from '@/components/app/panel';
import { FormField, FormRow } from '@/components/app/form';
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

const TASK_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
const TASK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

type TaskStatusKey = (typeof TASK_STATUSES)[number];
type TaskPriorityKey = (typeof TASK_PRIORITIES)[number];

const STATUS_LABELS: Record<TaskStatusKey, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
};

const PRIORITY_LABELS: Record<TaskPriorityKey, string> = {
  LOW: 'Low',
  NORMAL: 'Normal',
  HIGH: 'High',
  URGENT: 'Urgent',
};

interface TaskFormState {
  title: string;
  description: string;
  priority: string;
  dueAt: string;
  assignedToId: string;
}

const EMPTY_FORM: TaskFormState = {
  title: '',
  description: '',
  priority: 'NORMAL',
  dueAt: '',
  assignedToId: '',
};

export default function TasksPage() {
  const { can } = usePermissions();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('ALL');
  const [priority, setPriority] = React.useState('ALL');
  const [due, setDue] = React.useState<'all' | 'today' | 'week' | 'overdue'>('all');
  const [page, setPage] = React.useState(1);
  const [mine, setMine] = React.useState(false);
  const debouncedSearch = useDebouncedValue(search, 350);
  React.useEffect(() => setPage(1), [debouncedSearch, status, priority, due, mine]);

  const listParams = React.useMemo(
    () => ({
      page,
      pageSize: 25,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(status !== 'ALL' ? { status } : {}),
      ...(priority !== 'ALL' ? { priority } : {}),
      ...(due !== 'all' ? { due } : {}),
      ...(mine ? { mine: 'true' as const } : {}),
    }),
    [page, debouncedSearch, status, priority, due, mine],
  );

  const tasksQuery = useQuery({
    queryKey: queryKeys.tasks.list(listParams),
    queryFn: () => api.get<Paginated<TaskDto>>('/tasks', { query: listParams }),
    enabled: can('tasks:read'),
    refetchInterval: 30_000,
  });

  const teamQuery = useQuery({
    queryKey: queryKeys.team.members,
    queryFn: () => api.get<TenantMemberDto[]>('/team'),
    enabled: can('team:read'),
    staleTime: 120_000,
  });

  const tasks = tasksQuery.data?.data ?? [];
  const meta = tasksQuery.data?.meta;

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<TaskDto | null>(null);
  const [form, setForm] = React.useState<TaskFormState>(EMPTY_FORM);
  const [formError, setFormError] = React.useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (task: TaskDto) => {
    setEditing(task);
    setForm({
      title: task.title,
      description: task.description ?? '',
      priority: task.priority,
      dueAt: task.dueAt ? new Date(task.dueAt).toISOString().slice(0, 16) : '',
      assignedToId: task.assignee?.id ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const saveTask = useMutation({
    mutationFn: () => {
      const title = form.title.trim();
      if (title.length < 2) throw new Error('Title is required (minimum 2 characters).');
      const dueAt = form.dueAt ? new Date(form.dueAt).toISOString() : undefined;
      return editing
        ? api.patch<TaskDto>(`/tasks/${editing.id}`, {
            title,
            description: form.description.trim() || undefined,
            priority: form.priority as TaskDto['priority'],
            dueAt: dueAt || null,
            assignedToId: form.assignedToId || null,
          })
        : api.post<TaskDto>('/tasks', {
            title,
            description: form.description.trim() || undefined,
            priority: form.priority as TaskDto['priority'],
            dueAt,
            assignedToId: form.assignedToId || undefined,
          });
    },
    onSuccess: () => {
      toast.success(editing ? 'Task updated.' : 'Task created.');
      setFormOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const updateTaskStatus = useMutation({
    mutationFn: (input: { id: string; status: TaskStatusKey }) =>
      api.patch<TaskDto>(`/tasks/${input.id}`, { status: input.status }),
    onSuccess: (_data, input) => {
      toast.success(`Task marked as ${STATUS_LABELS[input.status]}.`);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [deleteTarget, setDeleteTarget] = React.useState<TaskDto | null>(null);
  const deleteTask = useMutation({
    mutationFn: (id: string) => api.delete(`/tasks/${id}`),
    onSuccess: () => {
      toast.success('Task deleted.');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!can('tasks:read')) {
    return (
      <PageContainer>
        <PageHeader eyebrow="Workspace" title="Tasks" description="Follow-ups and commitments." />
        <EmptyState
          className="mt-6"
          icon={Lock}
          title="Tasks are not part of your role"
          description="Ask a workspace owner for tasks access."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Workspace"
        title="Tasks"
        description="Every follow-up, commitment and reminder your team owes — organised by priority and due date."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void tasksQuery.refetch()}
              disabled={tasksQuery.isFetching}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', tasksQuery.isFetching && 'animate-spin')} />
              Refresh
            </Button>
            {can('tasks:write') ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                New task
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
            placeholder="Search tasks…"
            className="min-w-[14rem] flex-1"
          />
          <SelectMenu
            value={status}
            onValueChange={setStatus}
            ariaLabel="Filter by status"
            options={[
              { value: 'ALL', label: 'All statuses' },
              ...TASK_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] })),
            ]}
          />
          <SelectMenu
            value={priority}
            onValueChange={setPriority}
            ariaLabel="Filter by priority"
            options={[
              { value: 'ALL', label: 'All priorities' },
              ...TASK_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] })),
            ]}
          />
          <SelectMenu
            value={due}
            onValueChange={(value) => setDue(value as typeof due)}
            ariaLabel="Filter by due date"
            options={[
              { value: 'all', label: 'Any due date' },
              { value: 'today', label: 'Due today' },
              { value: 'week', label: 'Due this week' },
              { value: 'overdue', label: 'Overdue' },
            ]}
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
      </Panel>

      <Panel className="mt-4" contentClassName="p-0">
        {tasksQuery.isError ? (
          <div className="p-6 text-sm text-destructive">{errorMessage(tasksQuery.error)}</div>
        ) : tasksQuery.isLoading ? (
          <div className="p-5">
            <TableSkeleton rows={6} />
          </div>
        ) : tasks.length === 0 ? (
          <EmptyState
            className="m-4 border-0 bg-transparent"
            icon={CheckCircle2}
            title="No tasks match this view"
            description="Adjust the filters or create a new task."
            action={
              can('tasks:write') ? (
                <Button size="sm" variant="outline" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  Create a task
                </Button>
              ) : null
            }
          />
        ) : (
          <ul className="divide-y divide-border/50">
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                canEdit={can('tasks:write')}
                onEdit={() => openEdit(task)}
                onStatusChange={(status) => updateTaskStatus.mutate({ id: task.id, status })}
                onDelete={() => setDeleteTarget(task)}
                busy={updateTaskStatus.isPending}
              />
            ))}
          </ul>
        )}
        <div className="px-5 pb-5">
          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      </Panel>

      <TaskDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        form={form}
        setForm={setForm}
        team={teamQuery.data ?? []}
        error={formError}
        saving={saveTask.isPending}
        onSubmit={() => saveTask.mutate()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this task?"
        description={
          deleteTarget
            ? `“${deleteTarget.title}” will be removed permanently.`
            : undefined
        }
        confirmLabel="Delete task"
        destructive
        loading={deleteTask.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteTask.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}

function TaskRow({
  task,
  canEdit,
  onEdit,
  onStatusChange,
  onDelete,
  busy,
}: {
  task: TaskDto;
  canEdit: boolean;
  onEdit: () => void;
  onStatusChange: (status: TaskStatusKey) => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const isOverdue =
    task.dueAt &&
    task.status !== 'DONE' &&
    task.status !== 'CANCELLED' &&
    new Date(task.dueAt) < new Date();

  const priorityTone: Record<TaskPriorityKey, string> = {
    LOW: 'bg-muted-foreground/40',
    NORMAL: 'bg-info',
    HIGH: 'bg-gold',
    URGENT: 'bg-destructive',
  };

  const nextStatus = (current: TaskStatusKey): TaskStatusKey => {
    switch (current) {
      case 'OPEN':
        return 'IN_PROGRESS';
      case 'IN_PROGRESS':
        return 'DONE';
      case 'DONE':
        return 'OPEN';
      default:
        return 'OPEN';
    }
  };

  return (
    <li className="group px-4 py-3.5 transition hover:bg-muted/25 sm:px-5">
      <div className="flex items-center gap-3">
        <span
          className={cn(
            'h-2 w-2 shrink-0 rounded-full',
            priorityTone[task.priority] ?? priorityTone.NORMAL,
          )}
          title={PRIORITY_LABELS[task.priority]}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p
              className={cn(
                'truncate text-sm font-medium text-foreground',
                task.status === 'DONE' && 'text-muted-foreground line-through',
                task.status === 'CANCELLED' && 'text-muted-foreground line-through',
              )}
            >
              {task.title}
            </p>
            <StatusBadge status={task.status} />
            {isOverdue ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-destructive/25 bg-destructive/10 px-1.5 py-px text-[9px] font-semibold text-destructive">
                <AlertCircle className="h-2.5 w-2.5" />
                Overdue
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            {task.dueAt ? (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="h-3 w-3" />
                {formatRelative(task.dueAt)}
              </span>
            ) : null}
            {task.contact ? (
              <span className="inline-flex items-center gap-1">
                <UserRound className="h-3 w-3" />
                {task.contact.name}
              </span>
            ) : null}
            {task.assignee ? (
              <span className="inline-flex items-center gap-1">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary/15 text-[8px] font-semibold text-primary">
                  {initials(task.assignee.name)}
                </span>
                {task.assignee.name}
              </span>
            ) : null}
            <span className="rounded-full border border-border/70 px-1.5 py-px text-[9px] uppercase tracking-[0.06em]">
              {PRIORITY_LABELS[task.priority]}
            </span>
          </div>
          {task.description ? (
            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
              {task.description}
            </p>
          ) : null}
        </div>
        {canEdit ? (
          <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label="Edit task"
              onClick={onEdit}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label="Toggle status"
              disabled={busy}
              onClick={() => onStatusChange(nextStatus(task.status))}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground"
              aria-label="Delete task"
              onClick={onDelete}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function TaskDialog({
  open,
  onOpenChange,
  editing,
  form,
  setForm,
  team,
  error,
  saving,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: TaskDto | null;
  form: TaskFormState;
  setForm: React.Dispatch<React.SetStateAction<TaskFormState>>;
  team: TenantMemberDto[];
  error: string | null;
  saving: boolean;
  onSubmit: () => void;
}) {
  const update = (patch: Partial<TaskFormState>) =>
    setForm((current) => ({ ...current, ...patch }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto scrollbar-slim">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {editing ? 'Edit task' : 'New task'}
          </DialogTitle>
          <DialogDescription>
            Set a clear title, assign an owner and mark it done when it ships.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <FormField label="Title" htmlFor="task-title">
            <Input
              id="task-title"
              value={form.title}
              onChange={(event) => update({ title: event.target.value })}
              placeholder="Follow up with Amina about the order"
              autoFocus
            />
          </FormField>

          <FormField label="Description" htmlFor="task-description">
            <Textarea
              id="task-description"
              value={form.description}
              onChange={(event) => update({ description: event.target.value })}
              rows={3}
              placeholder="Optional context for the assignee."
            />
          </FormField>

          <FormRow>
            <FormField label="Priority">
              <SelectMenu
                value={form.priority}
                onValueChange={(value) => update({ priority: value })}
                options={TASK_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))}
                className="w-full"
                ariaLabel="Priority"
              />
            </FormField>
            <FormField label="Due date" htmlFor="task-due">
              <Input
                id="task-due"
                type="datetime-local"
                value={form.dueAt}
                onChange={(event) => update({ dueAt: event.target.value })}
              />
            </FormField>
          </FormRow>

          <FormField label="Assignee" htmlFor="task-assignee" hint="Leave empty to keep it unassigned">
            <SelectMenu
              value={form.assignedToId || 'none'}
              onValueChange={(value) => update({ assignedToId: value === 'none' ? '' : value })}
              options={[
                { value: 'none', label: 'Unassigned' },
                ...team.map((member) => ({ value: member.userId, label: member.name })),
              ]}
              className="w-full"
              ariaLabel="Assignee"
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
            {editing ? 'Save changes' : 'Create task'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
