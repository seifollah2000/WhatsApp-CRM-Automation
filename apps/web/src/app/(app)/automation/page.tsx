'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  Loader2,
  Lock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Workflow,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Paginated, WorkflowDto, WorkflowExecutionDto } from '@wa-crm/shared-types';
import { api, errorMessage } from '@/lib/api-client';
import { usePermissions } from '@/lib/auth-store';
import { useDebouncedValue } from '@/lib/hooks';
import { queryKeys } from '@/lib/query-keys';
import { formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Panel } from '@/components/app/panel';
import { FormField } from '@/components/app/form';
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

const WORKFLOW_STATUS_OPTIONS = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
] as const;

interface WorkflowFormState {
  name: string;
  description: string;
  triggerType: string;
}

const EMPTY_FORM: WorkflowFormState = {
  name: '',
  description: '',
  triggerType: 'MESSAGE_RECEIVED',
};

export default function AutomationPage() {
  const { can } = usePermissions();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState('');
  const [status, setStatus] = React.useState('ALL');
  const [page, setPage] = React.useState(1);
  const debouncedSearch = useDebouncedValue(search, 350);
  React.useEffect(() => setPage(1), [debouncedSearch, status]);

  const listParams = React.useMemo(
    () => ({
      page,
      pageSize: 25,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(status !== 'ALL' ? { status } : {}),
    }),
    [page, debouncedSearch, status],
  );

  const workflowsQuery = useQuery({
    queryKey: queryKeys.workflows.list(listParams),
    queryFn: () => api.get<Paginated<WorkflowDto>>('/automation', { query: listParams }),
    enabled: can('automation:read'),
    refetchInterval: 30_000,
  });

  const executionsQuery = useQuery({
    queryKey: queryKeys.workflows.executions({ page: 1, pageSize: 10 }),
    queryFn: () =>
      api.get<Paginated<WorkflowExecutionDto>>('/automation/executions/list', {
        query: { page: 1, pageSize: 10 },
      }),
    enabled: can('automation:read'),
    refetchInterval: 30_000,
  });

  const workflows = workflowsQuery.data?.data ?? [];
  const meta = workflowsQuery.data?.meta;
  const executions = executionsQuery.data?.data ?? [];

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<WorkflowDto | null>(null);
  const [form, setForm] = React.useState<WorkflowFormState>(EMPTY_FORM);
  const [formError, setFormError] = React.useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (workflow: WorkflowDto) => {
    setEditing(workflow);
    setForm({
      name: workflow.name,
      description: workflow.description ?? '',
      triggerType: workflow.triggerType,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const saveWorkflow = useMutation({
    mutationFn: () => {
      const name = form.name.trim();
      if (name.length < 2) throw new Error('Name is required (minimum 2 characters).');
      // Create a minimal graph with just a trigger node if creating new
      const graph = editing?.graph ?? {
        nodes: [
          {
            id: 'trigger-1',
            type: 'TRIGGER_MESSAGE_RECEIVED',
            position: { x: 100, y: 100 },
            data: { matchType: 'ANY' },
          },
          {
            id: 'action-1',
            type: 'ACTION_SEND_REPLY',
            position: { x: 300, y: 100 },
            data: { text: 'Thank you for your message!' },
          },
        ],
        edges: [
          { id: 'edge-1', source: 'trigger-1', target: 'action-1' },
        ],
      };
      return editing
        ? api.patch<WorkflowDto>(`/automation/${editing.id}`, {
            name,
            description: form.description.trim() || undefined,
          })
        : api.post<WorkflowDto>('/automation', {
            name,
            description: form.description.trim() || undefined,
            triggerType: form.triggerType,
            graph,
          });
    },
    onSuccess: () => {
      toast.success(editing ? 'Workflow updated.' : 'Workflow created.');
      setFormOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['automation'] });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const publishWorkflow = useMutation({
    mutationFn: (id: string) => api.post<WorkflowDto>(`/automation/${id}/publish`),
    onSuccess: () => {
      toast.success('Workflow activated.');
      void queryClient.invalidateQueries({ queryKey: ['automation'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const unpublishWorkflow = useMutation({
    mutationFn: (id: string) => api.post<WorkflowDto>(`/automation/${id}/unpublish`),
    onSuccess: () => {
      toast.success('Workflow deactivated.');
      void queryClient.invalidateQueries({ queryKey: ['automation'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [deleteTarget, setDeleteTarget] = React.useState<WorkflowDto | null>(null);
  const deleteWorkflow = useMutation({
    mutationFn: (id: string) => api.delete(`/automation/${id}`),
    onSuccess: () => {
      toast.success('Workflow deleted.');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['automation'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!can('automation:read')) {
    return (
      <PageContainer>
        <PageHeader eyebrow="Growth" title="Automation" description="Workflows that run themselves." />
        <EmptyState
          className="mt-6"
          icon={Lock}
          title="Automation is not part of your role"
          description="Ask a workspace owner for automation access."
        />
      </PageContainer>
    );
  }

  const activeCount = workflows.filter((w) => w.status === 'ACTIVE').length;
  const draftCount = workflows.filter((w) => w.status === 'DRAFT').length;
  const runningExecutions = executions.filter((e) => e.status === 'RUNNING').length;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Growth"
        title="Automation"
        description="Design and activate workflows that respond, tag and follow up the moment a message lands."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void workflowsQuery.refetch()}
              disabled={workflowsQuery.isFetching}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', workflowsQuery.isFetching && 'animate-spin')} />
              Refresh
            </Button>
            {can('automation:write') ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                New workflow
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Active workflows', value: String(activeCount), icon: Zap, tone: 'text-primary' },
          { label: 'Drafts', value: String(draftCount), icon: FileText, tone: 'text-muted-foreground' },
          { label: 'Running executions', value: String(runningExecutions), icon: Play, tone: 'text-gold' },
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
            placeholder="Search workflows…"
            className="min-w-[14rem] flex-1"
          />
          <SelectMenu
            value={status}
            onValueChange={setStatus}
            ariaLabel="Filter by status"
            options={[{ value: 'ALL', label: 'All statuses' }, ...WORKFLOW_STATUS_OPTIONS]}
          />
        </div>
      </Panel>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="Workflows" description="Every automation in this workspace." contentClassName="p-0">
          {workflowsQuery.isError ? (
            <div className="p-6 text-sm text-destructive">{errorMessage(workflowsQuery.error)}</div>
          ) : workflowsQuery.isLoading ? (
            <div className="p-5">
              <TableSkeleton rows={5} />
            </div>
          ) : workflows.length === 0 ? (
            <EmptyState
              className="m-4 border-0 bg-transparent"
              icon={Workflow}
              title="No workflows yet"
              description="Create your first workflow to start automating responses."
              action={
                can('automation:write') ? (
                  <Button size="sm" variant="outline" onClick={openCreate}>
                    <Plus className="h-3.5 w-3.5" />
                    Create a workflow
                  </Button>
                ) : null
              }
            />
          ) : (
            <ul className="divide-y divide-border/50">
              {workflows.map((workflow) => (
                <WorkflowRow
                  key={workflow.id}
                  workflow={workflow}
                  canEdit={can('automation:write')}
                  onEdit={() => openEdit(workflow)}
                  onPublish={() => publishWorkflow.mutate(workflow.id)}
                  onUnpublish={() => unpublishWorkflow.mutate(workflow.id)}
                  onDelete={() => setDeleteTarget(workflow)}
                  busy={publishWorkflow.isPending || unpublishWorkflow.isPending}
                />
              ))}
            </ul>
          )}
          <div className="px-5 pb-5">
            <Pagination meta={meta} onPageChange={setPage} />
          </div>
        </Panel>

        <div className="grid gap-4">
          <Panel title="Recent executions" description="Latest workflow runs.">
            {executionsQuery.isLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading executions…
              </div>
            ) : executions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center text-xs text-muted-foreground">
                No executions yet. Publish a workflow to see runs here.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {executions.slice(0, 8).map((execution) => (
                  <li key={execution.id} className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/20 px-3 py-2.5">
                    <span
                      className={cn(
                        'h-2 w-2 shrink-0 rounded-full',
                        execution.status === 'RUNNING' ? 'bg-info animate-pulse' :
                        execution.status === 'COMPLETED' ? 'bg-primary' :
                        execution.status === 'FAILED' ? 'bg-destructive' : 'bg-muted-foreground/40',
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-medium text-foreground">
                        {execution.contact?.name ?? 'Unknown contact'}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatRelative(execution.startedAt)}
                      </p>
                    </div>
                    <StatusBadge status={execution.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <WorkflowDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        form={form}
        setForm={setForm}
        error={formError}
        saving={saveWorkflow.isPending}
        onSubmit={() => saveWorkflow.mutate()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this workflow?"
        description={
          deleteTarget
            ? `“${deleteTarget.name}” and its execution history will be removed permanently.`
            : undefined
        }
        confirmLabel="Delete workflow"
        destructive
        loading={deleteWorkflow.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteWorkflow.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}

function WorkflowRow({
  workflow,
  canEdit,
  onEdit,
  onPublish,
  onUnpublish,
  onDelete,
  busy,
}: {
  workflow: WorkflowDto;
  canEdit: boolean;
  onEdit: () => void;
  onPublish: () => void;
  onUnpublish: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  return (
    <li className="group px-4 py-3.5 transition hover:bg-muted/25 sm:px-5">
      <div className="flex items-center gap-3">
        <span
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/40',
            workflow.status === 'ACTIVE' ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          <Workflow className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-medium text-foreground">{workflow.name}</p>
            <StatusBadge status={workflow.status} />
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span>{workflow.triggerType}</span>
            <span>·</span>
            <span>{workflow.graph.nodes.length} nodes</span>
            <span>·</span>
            <span>v{workflow.version}</span>
            <span>·</span>
            <span>{formatRelative(workflow.updatedAt)}</span>
          </div>
          {workflow.description ? (
            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
              {workflow.description}
            </p>
          ) : null}
        </div>
        {canEdit ? (
          <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label="Edit workflow"
              onClick={onEdit}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            {workflow.status === 'ACTIVE' ? (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label="Deactivate"
                disabled={busy}
                onClick={onUnpublish}
              >
                <span className="h-2 w-2 rounded-full bg-destructive" />
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-primary"
                aria-label="Activate"
                disabled={busy}
                onClick={onPublish}
              >
                <Zap className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground"
              aria-label="Delete workflow"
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

function WorkflowDialog({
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
  editing: WorkflowDto | null;
  form: WorkflowFormState;
  setForm: React.Dispatch<React.SetStateAction<WorkflowFormState>>;
  error: string | null;
  saving: boolean;
  onSubmit: () => void;
}) {
  const update = (patch: Partial<WorkflowFormState>) =>
    setForm((current) => ({ ...current, ...patch }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto scrollbar-slim">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {editing ? 'Edit workflow' : 'New workflow'}
          </DialogTitle>
          <DialogDescription>
            A workflow starts with a message trigger and branches into conditions and actions.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <FormField label="Name" htmlFor="workflow-name">
            <Input
              id="workflow-name"
              value={form.name}
              onChange={(event) => update({ name: event.target.value })}
              placeholder="Welcome new contacts"
              autoFocus
            />
          </FormField>

          <FormField label="Description" htmlFor="workflow-description">
            <Textarea
              id="workflow-description"
              value={form.description}
              onChange={(event) => update({ description: event.target.value })}
              rows={3}
              placeholder="Optional context for the team."
            />
          </FormField>

          <FormField label="Trigger type">
            <SelectMenu
              value={form.triggerType}
              onValueChange={(value) => update({ triggerType: value })}
              options={[
                { value: 'MESSAGE_RECEIVED', label: 'Message received' },
                { value: 'CONTACT_CREATED', label: 'Contact created' },
                { value: 'CAMPAIGN_DELIVERED', label: 'Campaign delivered' },
              ]}
              className="w-full"
              ariaLabel="Trigger type"
            />
          </FormField>

          {!editing ? (
            <div className="rounded-xl border border-info/20 bg-info/[0.06] p-3 text-xs text-info">
              <p className="font-semibold">Default graph</p>
              <p className="mt-1 leading-relaxed">
                A starter graph with a message trigger and a simple reply will be created. You can
                customise it after saving.
              </p>
            </div>
          ) : null}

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
            {editing ? 'Save changes' : 'Create workflow'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
