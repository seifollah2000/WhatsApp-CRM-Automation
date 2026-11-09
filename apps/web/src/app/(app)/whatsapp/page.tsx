'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { WhatsappAccountDto } from '@wa-crm/shared-types';
import { API_BASE_URL, api, errorMessage } from '@/lib/api-client';
import { usePermissions } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';
import { formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Panel } from '@/components/app/panel';
import { FormField, FormRow } from '@/components/app/form';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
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

const WEBHOOK_URL = `${API_BASE_URL}/webhooks/whatsapp`;

interface AccountFormState {
  name: string;
  phoneNumberId: string;
  wabaId: string;
  businessId: string;
  phoneNumber: string;
  displayName: string;
  accessToken: string;
  appSecret: string;
  verifyToken: string;
  apiVersion: string;
  isDefault: boolean;
}

const EMPTY_FORM: AccountFormState = {
  name: '',
  phoneNumberId: '',
  wabaId: '',
  businessId: '',
  phoneNumber: '',
  displayName: '',
  accessToken: '',
  appSecret: '',
  verifyToken: '',
  apiVersion: 'v21.0',
  isDefault: false,
};

interface VerifyResult {
  status: string;
  simulated: boolean;
  displayName?: string;
  phoneNumber?: string;
  qualityRating?: string;
  message: string;
}

interface TestResult {
  queued: boolean;
  simulated: boolean;
  messageId: string;
}

export default function WhatsappPage() {
  const { can } = usePermissions();
  const queryClient = useQueryClient();
  const canManage = can('whatsapp:manage');

  const accountsQuery = useQuery({
    queryKey: queryKeys.whatsapp.accounts,
    queryFn: () => api.get<WhatsappAccountDto[]>('/whatsapp/accounts'),
    enabled: can('whatsapp:read'),
    refetchInterval: 30_000,
  });

  const accounts = accountsQuery.data ?? [];
  const connectedCount = accounts.filter((account) => account.status === 'CONNECTED').length;
  const defaultAccount = accounts.find((account) => account.isDefault) ?? accounts[0] ?? null;
  const mockMode = accounts.some((account) => account.provider === 'MOCK');

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<WhatsappAccountDto | null>(null);
  const [form, setForm] = React.useState<AccountFormState>(EMPTY_FORM);
  const [formError, setFormError] = React.useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (account: WhatsappAccountDto) => {
    setEditing(account);
    setForm({
      name: account.name,
      phoneNumberId: account.phoneNumberId,
      wabaId: account.wabaId,
      businessId: account.businessId ?? '',
      phoneNumber: account.phoneNumber ?? '',
      displayName: account.displayName ?? '',
      accessToken: '',
      appSecret: '',
      verifyToken: '',
      apiVersion: account.apiVersion,
      isDefault: account.isDefault,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const saveAccount = useMutation({
    mutationFn: () => {
      const name = form.name.trim();
      const phoneNumberId = form.phoneNumberId.trim();
      const wabaId = form.wabaId.trim();
      const apiVersion = form.apiVersion.trim();

      if (name.length < 2) throw new Error('Account name must be at least 2 characters.');
      if (!/^\d{5,40}$/.test(phoneNumberId))
        throw new Error('Phone number ID must be 5–40 digits, numbers only.');
      if (!/^\d{5,40}$/.test(wabaId))
        throw new Error('WhatsApp Business Account ID must be 5–40 digits, numbers only.');
      if (!/^v\d{1,2}\.\d$/.test(apiVersion))
        throw new Error('API version must look like v21.0.');
      if (form.verifyToken && form.verifyToken.trim().length < 8)
        throw new Error('Verify token must be at least 8 characters.');
      if (!editing && form.accessToken.trim().length < 20)
        throw new Error(
          'An access token of at least 20 characters is required before an account can be verified.',
        );
      if (editing && form.accessToken && form.accessToken.trim().length < 20)
        throw new Error('Access token must be at least 20 characters.');

      const payload = {
        name,
        phoneNumberId,
        wabaId,
        apiVersion,
        ...(form.businessId.trim() ? { businessId: form.businessId.trim() } : {}),
        ...(form.phoneNumber.trim() ? { phoneNumber: form.phoneNumber.trim() } : {}),
        ...(form.displayName.trim() ? { displayName: form.displayName.trim() } : {}),
        ...(form.accessToken.trim() ? { accessToken: form.accessToken.trim() } : {}),
        ...(form.appSecret.trim() ? { appSecret: form.appSecret.trim() } : {}),
        ...(form.verifyToken.trim() ? { verifyToken: form.verifyToken.trim() } : {}),
        isDefault: form.isDefault,
      };

      return editing
        ? api.patch<WhatsappAccountDto>(`/whatsapp/accounts/${editing.id}`, payload)
        : api.post<WhatsappAccountDto>('/whatsapp/accounts', payload);
    },
    onSuccess: (account) => {
      toast.success(
        editing
          ? 'WhatsApp account updated.'
          : `“${account.name}” added. Verify it to go live.`,
      );
      setDialogOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsapp.accounts });
    },
    onError: (error) => {
      const message = errorMessage(error);
      setFormError(message);
      toast.error(message);
    },
  });

  const verifyAccount = useMutation({
    mutationFn: (id: string) => api.post<VerifyResult>(`/whatsapp/accounts/${id}/verify`),
    onSuccess: (result) => {
      toast.success(result.message);
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsapp.accounts });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const makeDefault = useMutation({
    mutationFn: (id: string) =>
      api.patch<WhatsappAccountDto>(`/whatsapp/accounts/${id}`, { isDefault: true }),
    onSuccess: () => {
      toast.success('Default WhatsApp number updated.');
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsapp.accounts });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [deleteTarget, setDeleteTarget] = React.useState<WhatsappAccountDto | null>(null);
  const deleteAccount = useMutation({
    mutationFn: (id: string) => api.delete(`/whatsapp/accounts/${id}`),
    onSuccess: () => {
      toast.success('WhatsApp account removed.');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsapp.accounts });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const [testTarget, setTestTarget] = React.useState<WhatsappAccountDto | null>(null);

  if (!can('whatsapp:read')) {
    return (
      <PageContainer>
        <PageHeader eyebrow="Workspace" title="WhatsApp" description="Connect your business number." />
        <EmptyState
          className="mt-6"
          icon={Lock}
          title="WhatsApp settings are not part of your role"
          description="Ask a workspace owner for WhatsApp access."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Workspace"
        title="WhatsApp"
        description="Connect a Meta WhatsApp Business number, verify its credentials and route every conversation through the CRM."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void accountsQuery.refetch()}
              disabled={accountsQuery.isFetching}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', accountsQuery.isFetching && 'animate-spin')} />
              Refresh
            </Button>
            {canManage ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                Connect account
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <SummaryTile
          label="Connected numbers"
          value={`${connectedCount}/${accounts.length}`}
          icon={Radio}
          tone={connectedCount > 0 ? 'text-primary' : 'text-muted-foreground'}
        />
        <SummaryTile
          label="Default number"
          value={defaultAccount?.displayName ?? defaultAccount?.phoneNumber ?? defaultAccount?.name ?? 'None'}
          icon={Smartphone}
          tone="text-gold"
        />
        <SummaryTile
          label="Provider"
          value={mockMode ? 'Mock (simulated)' : accounts.length > 0 ? 'Meta Cloud API' : 'Not configured'}
          icon={ShieldCheck}
          tone={mockMode ? 'text-info' : 'text-primary'}
        />
      </div>

      {mockMode ? (
        <div className="mt-4 flex items-start gap-3 rounded-2xl border border-info/25 bg-info/[0.06] p-4 text-xs leading-relaxed text-info">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Mock provider is active</p>
            <p className="mt-1 text-info/90">
              The API is running with <span className="font-mono">WHATSAPP_PROVIDER=mock</span>. Accounts
              verify and send messages in simulation and no live Meta credentials are checked. Switch the
              API to <span className="font-mono">WHATSAPP_PROVIDER=meta</span> with real credentials to go
              live.
            </p>
          </div>
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel
          title="Connected accounts"
          description="Every WhatsApp Business number in this workspace."
          contentClassName="p-0"
        >
          {accountsQuery.isError ? (
            <div className="p-6 text-sm text-destructive">{errorMessage(accountsQuery.error)}</div>
          ) : accountsQuery.isLoading ? (
            <div className="p-5">
              <TableSkeleton rows={3} />
            </div>
          ) : accounts.length === 0 ? (
            <EmptyState
              className="m-4 border-0 bg-transparent"
              icon={MessageCircle}
              title="No WhatsApp number connected yet"
              description="Add your Meta phone number ID, WABA ID and access token to start receiving messages."
              action={
                canManage ? (
                  <Button size="sm" onClick={openCreate}>
                    <Plus className="h-3.5 w-3.5" />
                    Connect your first account
                  </Button>
                ) : null
              }
            />
          ) : (
            <ul className="divide-y divide-border/50">
              {accounts.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  canManage={canManage}
                  onVerify={() => verifyAccount.mutate(account.id)}
                  onTest={() => setTestTarget(account)}
                  onEdit={() => openEdit(account)}
                  onMakeDefault={() => makeDefault.mutate(account.id)}
                  onDelete={() => setDeleteTarget(account)}
                  busy={verifyAccount.isPending || makeDefault.isPending}
                />
              ))}
            </ul>
          )}
        </Panel>

        <div className="grid gap-4">
          <Panel title="Webhook" description="Paste this into the Meta App Dashboard.">
            <div className="space-y-3">
              <div>
                <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Callback URL
                </p>
                <CopyRow value={WEBHOOK_URL} />
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-[11px] leading-relaxed text-muted-foreground">
                Subscribe to the <span className="font-mono text-foreground">messages</span> field. Meta
                calls this URL for verification and delivery. The verify token must match the one you set
                on the account.
              </div>
              <a
                href="https://developers.facebook.com/apps"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground hover:text-primary"
              >
                Open Meta App Dashboard
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </Panel>

          <Panel title="Connection checklist" description="Five steps from Meta to the inbox.">
            <ol className="space-y-2.5">
              {[
                'Create a Meta app and add the WhatsApp product.',
                'Copy the Phone number ID, WhatsApp Business Account ID and a permanent access token.',
                'Add the account here with your chosen verify token.',
                'In Meta → WhatsApp → Configuration, set the callback URL above and the same verify token.',
                'Verify the account, then send a test message to confirm delivery.',
              ].map((step, index) => (
                <li key={step} className="flex items-start gap-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/12 text-[9px] font-semibold text-primary">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>

      <AccountDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        form={form}
        setForm={setForm}
        error={formError}
        saving={saveAccount.isPending}
        onSubmit={() => saveAccount.mutate()}
      />

      <TestMessageDialog
        account={testTarget}
        onClose={() => setTestTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Remove this WhatsApp account?"
        description={
          deleteTarget
            ? `“${deleteTarget.name}” will stop receiving messages. Resolve its open conversations first — the API rejects removal while any remain.`
            : undefined
        }
        confirmLabel="Remove account"
        destructive
        loading={deleteAccount.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteAccount.mutate(deleteTarget.id);
        }}
      />
    </PageContainer>
  );
}

function SummaryTile({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  tone: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-luxe">
      <span
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/40',
          tone,
        )}
      >
        <Icon className="h-5 w-5" strokeWidth={1.7} />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
        <p className="truncate font-display text-lg text-foreground">{value}</p>
      </div>
    </div>
  );
}

function CopyRow({ value }: { value: string }) {
  const [copied, setCopied] = React.useState(false);

  const copy = () => {
    void navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopied(true);
        toast.success('Copied to clipboard.');
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => toast.error('Could not copy to the clipboard.'));
  };

  return (
    <div className="mt-1 flex items-center gap-2 rounded-lg border border-border/80 bg-muted/30 px-2.5 py-1.5">
      <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <code className="min-w-0 flex-1 truncate text-[11px] text-foreground">{value}</code>
      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={copy} aria-label="Copy webhook URL">
        {copied ? <Check className="h-3 w-3 text-primary" /> : <Copy className="h-3 w-3" />}
      </Button>
    </div>
  );
}

function AccountRow({
  account,
  canManage,
  onVerify,
  onTest,
  onEdit,
  onMakeDefault,
  onDelete,
  busy,
}: {
  account: WhatsappAccountDto;
  canManage: boolean;
  onVerify: () => void;
  onTest: () => void;
  onEdit: () => void;
  onMakeDefault: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  return (
    <li className="group px-4 py-4 transition hover:bg-muted/25 sm:px-5">
      <div className="flex flex-wrap items-start gap-3">
        <span
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-muted/40',
            account.status === 'CONNECTED' ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          <MessageCircle className="h-5 w-5" strokeWidth={1.7} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-medium text-foreground">
              {account.displayName ?? account.name}
            </p>
            <StatusBadge status={account.status} />
            {account.isDefault ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold/30 bg-gold/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-[0.06em] text-gold">
                <Star className="h-2.5 w-2.5 fill-current" />
                Default
              </span>
            ) : null}
            <span className="rounded-full border border-border/70 px-1.5 py-px text-[9px] uppercase tracking-[0.06em] text-muted-foreground">
              {account.provider === 'MOCK' ? 'Mock' : 'Meta Cloud'}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            {account.phoneNumber ? (
              <span className="inline-flex items-center gap-1 font-mono">{account.phoneNumber}</span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <KeyRound className="h-3 w-3" />
              Phone ID <span className="font-mono text-foreground">{account.phoneNumberId}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              WABA <span className="font-mono text-foreground">{account.wabaId}</span>
            </span>
            <span className="font-mono">{account.apiVersion}</span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
            <span className={account.configured ? 'text-primary' : 'text-gold'}>
              {account.configured ? 'Access token set' : 'Access token missing'}
            </span>
            <span>{account.appSecretSet ? 'App secret set' : 'No app secret'}</span>
            <span>{account.webhookVerifyTokenSet ? 'Verify token set' : 'No verify token'}</span>
            {account.lastVerifiedAt ? <span>Verified {formatRelative(account.lastVerifiedAt)}</span> : null}
          </div>

          {account.lastError ? (
            <p className="mt-2 rounded-lg border border-destructive/25 bg-destructive/[0.06] px-2.5 py-1.5 text-[11px] text-destructive">
              {account.lastError}
            </p>
          ) : null}
        </div>

        {canManage ? (
          <div className="flex flex-wrap items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={onVerify}
              disabled={busy || !account.configured}
              title={account.configured ? 'Verify credentials' : 'Add an access token first'}
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
              Verify
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={onTest}
              disabled={!account.configured}
              title={account.configured ? 'Send a test message' : 'Add an access token first'}
            >
              <Send className="h-3.5 w-3.5" />
              Test
            </Button>
            {!account.isDefault ? (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={onMakeDefault}
                disabled={busy}
                aria-label="Make default account"
                title="Make default"
              >
                <Star className="h-3.5 w-3.5" />
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onEdit}
              aria-label="Edit account"
              title="Edit"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground"
              onClick={onDelete}
              aria-label="Remove account"
              title="Remove"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function AccountDialog({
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
  editing: WhatsappAccountDto | null;
  form: AccountFormState;
  setForm: React.Dispatch<React.SetStateAction<AccountFormState>>;
  error: string | null;
  saving: boolean;
  onSubmit: () => void;
}) {
  const update = (patch: Partial<AccountFormState>) =>
    setForm((current) => ({ ...current, ...patch }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto scrollbar-slim">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {editing ? 'Edit WhatsApp account' : 'Connect a WhatsApp account'}
          </DialogTitle>
          <DialogDescription>
            Values come from Meta → App Dashboard → WhatsApp → API Setup. Secrets are encrypted at rest
            and never returned to the browser.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <FormRow>
            <FormField label="Account name" htmlFor="wa-name" hint="Internal label, e.g. “Support”">
              <Input
                id="wa-name"
                value={form.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder="Support line"
                autoFocus
              />
            </FormField>
            <FormField label="Phone number" htmlFor="wa-phone" hint="E.164, e.g. +15551234567">
              <Input
                id="wa-phone"
                value={form.phoneNumber}
                onChange={(event) => update({ phoneNumber: event.target.value })}
                placeholder="+15551234567"
                inputMode="tel"
              />
            </FormField>
          </FormRow>

          <FormRow>
            <FormField
              label="Phone number ID"
              htmlFor="wa-phone-id"
              hint="Digits only, from API Setup"
            >
              <Input
                id="wa-phone-id"
                value={form.phoneNumberId}
                onChange={(event) => update({ phoneNumberId: event.target.value })}
                placeholder="123456789012345"
                inputMode="numeric"
              />
            </FormField>
            <FormField
              label="WhatsApp Business Account ID"
              htmlFor="wa-waba-id"
              hint="Digits only, the WABA ID"
            >
              <Input
                id="wa-waba-id"
                value={form.wabaId}
                onChange={(event) => update({ wabaId: event.target.value })}
                placeholder="123456789012345"
                inputMode="numeric"
              />
            </FormField>
          </FormRow>

          <FormRow>
            <FormField label="Business ID" htmlFor="wa-business-id" hint="Optional">
              <Input
                id="wa-business-id"
                value={form.businessId}
                onChange={(event) => update({ businessId: event.target.value })}
                placeholder="Meta Business Suite ID"
              />
            </FormField>
            <FormField label="Display name" htmlFor="wa-display-name" hint="Optional, overridden on verify">
              <Input
                id="wa-display-name"
                value={form.displayName}
                onChange={(event) => update({ displayName: event.target.value })}
                placeholder="Acme Support"
              />
            </FormField>
          </FormRow>

          <FormField
            label="Permanent access token"
            htmlFor="wa-access-token"
            hint={
              editing
                ? 'Leave empty to keep the current token. Required before verification.'
                : 'At least 20 characters. Required before the account can be verified.'
            }
          >
            <Input
              id="wa-access-token"
              type="password"
              value={form.accessToken}
              onChange={(event) => update({ accessToken: event.target.value })}
              placeholder={editing?.configured ? '•••••••• (unchanged)' : 'EAAG…'}
              autoComplete="off"
            />
          </FormField>

          <FormRow>
            <FormField
              label="App secret"
              htmlFor="wa-app-secret"
              hint={editing?.appSecretSet ? 'Leave empty to keep the current secret.' : 'Optional, used for webhook signatures.'}
            >
              <Input
                id="wa-app-secret"
                type="password"
                value={form.appSecret}
                onChange={(event) => update({ appSecret: event.target.value })}
                placeholder={editing?.appSecretSet ? '•••••••• (unchanged)' : 'Meta app secret'}
                autoComplete="off"
              />
            </FormField>
            <FormField
              label="Webhook verify token"
              htmlFor="wa-verify-token"
              hint={
                editing?.webhookVerifyTokenSet
                  ? 'Leave empty to keep the current token.'
                  : 'Minimum 8 characters. Use the same value in Meta.'
              }
            >
              <Input
                id="wa-verify-token"
                type="password"
                value={form.verifyToken}
                onChange={(event) => update({ verifyToken: event.target.value })}
                placeholder={editing?.webhookVerifyTokenSet ? '•••••••• (unchanged)' : 'A shared secret'}
                autoComplete="off"
              />
            </FormField>
          </FormRow>

          <FormRow>
            <FormField label="API version" htmlFor="wa-api-version" hint="Format v21.0">
              <Input
                id="wa-api-version"
                value={form.apiVersion}
                onChange={(event) => update({ apiVersion: event.target.value })}
                placeholder="v21.0"
              />
            </FormField>
            <FormField label="Default account">
              <label className="flex h-10 items-center gap-2 rounded-lg border border-border/80 bg-muted/20 px-3 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(event) => update({ isDefault: event.target.checked })}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                Use for new conversations and campaigns
              </label>
            </FormField>
          </FormRow>

          <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-[11px] leading-relaxed text-muted-foreground">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
              After saving
            </p>
            <p className="mt-1">
              Press <span className="font-semibold text-foreground">Verify</span> on the account card. In
              mock mode verification is simulated; with Meta it calls the Graph API and marks the account
              connected. Then send a test message to your own number.
            </p>
          </div>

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
            {editing ? 'Save changes' : 'Add account'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TestMessageDialog({
  account,
  onClose,
}: {
  account: WhatsappAccountDto | null;
  onClose: () => void;
}) {
  const [to, setTo] = React.useState('');
  const [body, setBody] = React.useState('Test message from your WhatsApp CRM.');
  const [result, setResult] = React.useState<TestResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (account) {
      setTo('');
      setBody('Test message from your WhatsApp CRM.');
      setResult(null);
      setError(null);
    }
  }, [account]);

  const sendTest = useMutation({
    mutationFn: () => {
      if (!account) throw new Error('No account selected.');
      const phone = to.trim();
      if (!/^\+?\d{7,15}$/.test(phone))
        throw new Error('Enter a phone number in E.164 format, e.g. +15551234567.');
      return api.post<TestResult>(`/whatsapp/accounts/${account.id}/test`, {
        to: phone,
        body: body.trim(),
      });
    },
    onSuccess: (data) => {
      setResult(data);
      setError(null);
      toast.success(data.simulated ? 'Simulated test message sent.' : 'Test message sent.');
    },
    onError: (mutationError) => {
      const message = errorMessage(mutationError);
      setError(message);
      setResult(null);
      toast.error(message);
    },
  });

  return (
    <Dialog open={Boolean(account)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Send a test message</DialogTitle>
          <DialogDescription>
            {account ? `Uses “${account.displayName ?? account.name}” and the saved credentials.` : null}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <FormField label="Recipient" htmlFor="test-to" hint="E.164, e.g. +15551234567">
            <Input
              id="test-to"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              placeholder="+15551234567"
              inputMode="tel"
              autoFocus
            />
          </FormField>
          <FormField label="Message" htmlFor="test-body">
            <Textarea
              id="test-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={3}
            />
          </FormField>

          {result ? (
            <div className="rounded-xl border border-primary/25 bg-primary/[0.06] p-3 text-[11px] leading-relaxed text-primary">
              <p className="font-semibold">
                {result.simulated ? 'Simulated delivery' : 'Delivered to the provider'}
              </p>
              <p className="mt-1 break-all font-mono text-primary/90">{result.messageId}</p>
            </div>
          ) : null}

          {error ? (
            <p className="rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={sendTest.isPending}>
            Close
          </Button>
          <Button onClick={() => sendTest.mutate()} disabled={sendTest.isPending}>
            {sendTest.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Send test
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
