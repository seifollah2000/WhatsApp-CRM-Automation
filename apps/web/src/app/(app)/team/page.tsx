'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock3,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { TenantMemberDto } from '@wa-crm/shared-types';
import { api, errorMessage } from '@/lib/api-client';
import { usePermissions } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';
import { formatRelative, initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/app/panel';
import { FormField, FormRow } from '@/components/app/form';
import { SelectMenu } from '@/components/app/filters';
import { EmptyState } from '@/components/ui/empty-state';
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

interface InvitationDto {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  expiresAt: string;
  createdAt: string;
}

const ROLE_OPTIONS = [
  { value: 'ADMIN', label: 'Admin' },
  { value: 'SUPERVISOR', label: 'Supervisor' },
  { value: 'AGENT', label: 'Agent' },
] as const;

interface InviteFormState {
  name: string;
  email: string;
  role: string;
}

const EMPTY_INVITE: InviteFormState = {
  name: '',
  email: '',
  role: 'AGENT',
};

export default function TeamPage() {
  const { can } = usePermissions();
  const queryClient = useQueryClient();

  const membersQuery = useQuery({
    queryKey: queryKeys.team.members,
    queryFn: () => api.get<TenantMemberDto[]>('/team'),
    enabled: can('team:read'),
    refetchInterval: 30_000,
  });

  const invitationsQuery = useQuery({
    queryKey: queryKeys.team.invitations,
    queryFn: () => api.get<InvitationDto[]>('/team/invitations'),
    enabled: can('team:read'),
    staleTime: 60_000,
  });

  const members = membersQuery.data ?? [];
  const invitations = invitationsQuery.data ?? [];

  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteForm, setInviteForm] = React.useState<InviteFormState>(EMPTY_INVITE);
  const [inviteError, setInviteError] = React.useState<string | null>(null);

  const inviteMutation = useMutation({
    mutationFn: () => {
      const name = inviteForm.name.trim();
      const email = inviteForm.email.trim().toLowerCase();
      if (name.length < 2) throw new Error('Name is required.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Valid email is required.');
      return api.post('/team/invitations', { name, email, role: inviteForm.role });
    },
    onSuccess: () => {
      toast.success('Invitation sent.');
      setInviteOpen(false);
      setInviteForm(EMPTY_INVITE);
      void queryClient.invalidateQueries({ queryKey: ['team'] });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setInviteError(message);
      toast.error(message);
    },
  });

  const [editTarget, setEditTarget] = React.useState<TenantMemberDto | null>(null);
  const [editRole, setEditRole] = React.useState('');
  const [editStatus, setEditStatus] = React.useState('');

  const updateMember = useMutation({
    mutationFn: (input: { id: string; role?: string; status?: string }) =>
      api.patch(`/team/${input.id}`, {
        ...(input.role ? { role: input.role } : {}),
        ...(input.status ? { status: input.status } : {}),
      }),
    onSuccess: () => {
      toast.success('Member updated.');
      setEditTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['team'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [revokeTarget, setRevokeTarget] = React.useState<InvitationDto | null>(null);
  const revokeInvitation = useMutation({
    mutationFn: (id: string) => api.delete(`/team/invitations/${id}`),
    onSuccess: () => {
      toast.success('Invitation revoked.');
      setRevokeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['team'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [suspendTarget, setSuspendTarget] = React.useState<TenantMemberDto | null>(null);
  const suspendMember = useMutation({
    mutationFn: (id: string) => api.delete(`/team/${id}`),
    onSuccess: () => {
      toast.success('Member suspended.');
      setSuspendTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['team'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!can('team:read')) {
    return (
      <PageContainer>
        <PageHeader eyebrow="Studio" title="Team" description="The people holding it all together." />
        <EmptyState
          className="mt-6"
          icon={Lock}
          title="Team is not part of your role"
          description="Ask a workspace owner for team access."
        />
      </PageContainer>
    );
  }

  const activeCount = members.filter((m) => m.status === 'ACTIVE').length;
  const onlineCount = members.filter((m) => m.availability === 'ONLINE').length;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Studio"
        title="Team"
        description="Invite, assign and manage the agents who keep conversations moving."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void membersQuery.refetch()}
              disabled={membersQuery.isFetching}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', membersQuery.isFetching && 'animate-spin')} />
              Refresh
            </Button>
            {can('team:manage') ? (
              <Button size="sm" onClick={() => setInviteOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Invite member
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Active members', value: String(activeCount), icon: Users, tone: 'text-primary' },
          { label: 'Online now', value: String(onlineCount), icon: CheckCircle2, tone: 'text-emerald-500' },
          { label: 'Pending invitations', value: String(invitations.length), icon: Mail, tone: 'text-gold' },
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

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="Members" description="Everyone with access to this workspace." contentClassName="p-0">
          {membersQuery.isError ? (
            <div className="p-6 text-sm text-destructive">{errorMessage(membersQuery.error)}</div>
          ) : membersQuery.isLoading ? (
            <div className="p-5">
              <TableSkeleton rows={5} />
            </div>
          ) : members.length === 0 ? (
            <EmptyState
              className="m-4 border-0 bg-transparent"
              icon={Users}
              title="No team members yet"
              description="Invite your first agent to start collaborating."
              action={
                can('team:manage') ? (
                  <Button size="sm" variant="outline" onClick={() => setInviteOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    Invite a member
                  </Button>
                ) : null
              }
            />
          ) : (
            <ul className="divide-y divide-border/50">
              {members.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                  canManage={can('team:manage')}
                  onEdit={() => {
                    setEditTarget(member);
                    setEditRole(member.role);
                    setEditStatus(member.status);
                  }}
                  onSuspend={() => setSuspendTarget(member)}
                  busy={updateMember.isPending}
                />
              ))}
            </ul>
          )}
        </Panel>

        <div className="grid gap-4">
          <Panel title="Pending invitations" description="Invitations that haven't been accepted yet.">
            {invitationsQuery.isLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading invitations…
              </div>
            ) : invitations.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border/70 px-4 py-6 text-center text-xs text-muted-foreground">
                No pending invitations. Invite someone to grow the team.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/20 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-medium text-foreground">
                        {invitation.name}
                      </p>
                      <p className="truncate text-[10px] text-muted-foreground">{invitation.email}</p>
                    </div>
                    <span className="rounded-full border border-border/70 px-1.5 py-px text-[9px] uppercase tracking-[0.06em]">
                      {invitation.role}
                    </span>
                    {can('team:manage') ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground"
                        aria-label="Revoke invitation"
                        onClick={() => setRevokeTarget(invitation)}
                      >
                        <XCircle className="h-3 w-3" />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Roles & permissions" description="What each role can do.">
            <ul className="space-y-3">
              {[
                {
                  role: 'Admin',
                  description: 'Full access: settings, billing, team management, and all features.',
                },
                {
                  role: 'Supervisor',
                  description: 'Manage conversations, assign agents, view analytics, and moderate templates.',
                },
                {
                  role: 'Agent',
                  description: 'Handle assigned conversations, view contacts, and complete tasks.',
                },
              ].map((item) => (
                <li key={item.role} className="rounded-xl border border-border/60 bg-muted/20 p-3">
                  <p className="text-xs font-semibold text-foreground">{item.role}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      {/* Invite Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto scrollbar-slim">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Invite a team member</DialogTitle>
            <DialogDescription>
              They'll receive an email with a secure link to set their password and join.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <FormRow>
              <FormField label="Full name" htmlFor="invite-name">
                <Input
                  id="invite-name"
                  value={inviteForm.name}
                  onChange={(event) => setInviteForm({ ...inviteForm, name: event.target.value })}
                  placeholder="Amina Rahman"
                  autoFocus
                />
              </FormField>
              <FormField label="Email" htmlFor="invite-email">
                <Input
                  id="invite-email"
                  type="email"
                  value={inviteForm.email}
                  onChange={(event) => setInviteForm({ ...inviteForm, email: event.target.value })}
                  placeholder="amina@example.com"
                />
              </FormField>
            </FormRow>

            <FormField label="Role">
              <SelectMenu
                value={inviteForm.role}
                onValueChange={(value) => setInviteForm({ ...inviteForm, role: value })}
                options={[...ROLE_OPTIONS]}
                className="w-full"
                ariaLabel="Role"
              />
            </FormField>

            {inviteError ? (
              <p className="rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive">
                {inviteError}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setInviteOpen(false)} disabled={inviteMutation.isPending}>
              Cancel
            </Button>
            <Button onClick={() => inviteMutation.mutate()} disabled={inviteMutation.isPending}>
              {inviteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
              Send invitation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Member Dialog */}
      <Dialog open={Boolean(editTarget)} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Edit member</DialogTitle>
            <DialogDescription>
              {editTarget?.name} · {editTarget?.email}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <FormField label="Role">
              <SelectMenu
                value={editRole}
                onValueChange={setEditRole}
                options={[...ROLE_OPTIONS]}
                className="w-full"
                ariaLabel="Role"
              />
            </FormField>
            <FormField label="Status">
              <SelectMenu
                value={editStatus}
                onValueChange={setEditStatus}
                options={[
                  { value: 'ACTIVE', label: 'Active' },
                  { value: 'SUSPENDED', label: 'Suspended' },
                ]}
                className="w-full"
                ariaLabel="Status"
              />
            </FormField>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditTarget(null)} disabled={updateMember.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (editTarget) {
                  updateMember.mutate({
                    id: editTarget.id,
                    role: editRole,
                    status: editStatus,
                  });
                }
              }}
              disabled={updateMember.isPending}
            >
              {updateMember.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suspend Confirm */}
      <ConfirmDialog
        open={Boolean(suspendTarget)}
        onOpenChange={(open) => !open && setSuspendTarget(null)}
        title="Suspend this member?"
        description={
          suspendTarget
            ? `${suspendTarget.name} will lose access immediately. You can reactivate later.`
            : undefined
        }
        confirmLabel="Suspend member"
        destructive
        loading={suspendMember.isPending}
        onConfirm={() => {
          if (suspendTarget) suspendMember.mutate(suspendTarget.id);
        }}
      />

      {/* Revoke Invitation Confirm */}
      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title="Revoke this invitation?"
        description={
          revokeTarget
            ? `The invitation for ${revokeTarget.email} will be cancelled.`
            : undefined
        }
        confirmLabel="Revoke invitation"
        destructive
        loading={revokeInvitation.isPending}
        onConfirm={() => {
          if (revokeTarget) revokeInvitation.mutate(revokeTarget.id);
        }}
      />
    </PageContainer>
  );
}

function MemberRow({
  member,
  canManage,
  onEdit,
  onSuspend,
  busy,
}: {
  member: TenantMemberDto;
  canManage: boolean;
  onEdit: () => void;
  onSuspend: () => void;
  busy: boolean;
}) {
  const availabilityTone: Record<string, string> = {
    ONLINE: 'bg-emerald-500',
    AWAY: 'bg-amber-500',
    OFFLINE: 'bg-muted-foreground/40',
  };

  return (
    <li className="group px-4 py-3.5 transition hover:bg-muted/25 sm:px-5">
      <div className="flex items-center gap-3">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border/70 bg-gradient-to-br from-primary/15 to-gold/10 text-[11px] font-semibold">
          {initials(member.name)}
          <span
            className={cn(
              'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card',
              availabilityTone[member.availability] ?? availabilityTone.OFFLINE,
            )}
            title={member.availability}
          />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-medium text-foreground">{member.name}</p>
            <span className="rounded-full border border-border/70 px-1.5 py-px text-[9px] uppercase tracking-[0.06em]">
              {member.role}
            </span>
            {member.status !== 'ACTIVE' ? (
              <span className="rounded-full border border-destructive/25 bg-destructive/10 px-1.5 py-px text-[9px] font-semibold text-destructive">
                {member.status}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Mail className="h-3 w-3" />
              {member.email}
            </span>
            {member.lastActiveAt ? (
              <span className="inline-flex items-center gap-1">
                <Clock3 className="h-3 w-3" />
                {formatRelative(member.lastActiveAt)}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3 w-3" />
              {member.openConversations} open
            </span>
          </div>
        </div>
        {canManage ? (
          <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label="Edit member"
              onClick={onEdit}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground"
              aria-label="Suspend member"
              disabled={busy}
              onClick={onSuspend}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}
