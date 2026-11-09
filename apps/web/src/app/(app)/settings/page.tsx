'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock3,
  Loader2,
  Lock,
  Mail,
  Save,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api-client';
import { useActiveTenant, usePermissions } from '@/lib/auth-store';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/app/panel';
import { FormField, FormRow } from '@/components/app/form';
import { SelectMenu } from '@/components/app/filters';
import { EmptyState } from '@/components/ui/empty-state';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface GeneralSettings {
  tenant: { id: string; name: string; slug: string; timezone: string; locale: string; createdAt: string };
  settings: {
    businessHours: { enabled: boolean; timezone: string; days: number[]; start: string; end: string };
    defaultConsentStatus: string;
    allowDuplicatePhones: boolean;
    retentionDays: number;
    agentAssignmentStrategy: string;
  };
}

interface ProfileData {
  id: string;
  name: string;
  email: string;
  locale: string;
  timezone: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  createdAt: string;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function SettingsPage() {
  const { can } = usePermissions();
  const tenant = useActiveTenant();
  const queryClient = useQueryClient();

  const generalQuery = useQuery({
    queryKey: queryKeys.settings.general,
    queryFn: () => api.get<GeneralSettings>('/settings/general'),
    enabled: can('settings:read'),
  });

  const profileQuery = useQuery({
    queryKey: queryKeys.settings.profile,
    queryFn: () => api.get<ProfileData>('/settings/profile'),
  });

  const [profileForm, setProfileForm] = React.useState({ name: '', locale: '', timezone: '' });
  const [generalForm, setGeneralForm] = React.useState({
    name: '',
    timezone: '',
    locale: '',
    defaultConsentStatus: 'UNKNOWN',
    allowDuplicatePhones: false,
    retentionDays: 90,
    agentAssignmentStrategy: 'MANUAL',
    businessHoursEnabled: false,
    businessHoursStart: '09:00',
    businessHoursEnd: '17:00',
    businessHoursDays: [1, 2, 3, 4, 5] as number[],
  });

  React.useEffect(() => {
    if (profileQuery.data) {
      setProfileForm({
        name: profileQuery.data.name,
        locale: profileQuery.data.locale,
        timezone: profileQuery.data.timezone,
      });
    }
  }, [profileQuery.data]);

  React.useEffect(() => {
    if (generalQuery.data) {
      const { tenant: t, settings } = generalQuery.data;
      setGeneralForm({
        name: t.name,
        timezone: t.timezone,
        locale: t.locale,
        defaultConsentStatus: settings.defaultConsentStatus,
        allowDuplicatePhones: settings.allowDuplicatePhones,
        retentionDays: settings.retentionDays,
        agentAssignmentStrategy: settings.agentAssignmentStrategy,
        businessHoursEnabled: settings.businessHours.enabled,
        businessHoursStart: settings.businessHours.start,
        businessHoursEnd: settings.businessHours.end,
        businessHoursDays: settings.businessHours.days,
      });
    }
  }, [generalQuery.data]);

  const saveProfile = useMutation({
    mutationFn: () =>
      api.patch('/settings/profile', {
        name: profileForm.name.trim(),
        locale: profileForm.locale || undefined,
        timezone: profileForm.timezone || undefined,
      }),
    onSuccess: () => {
      toast.success('Profile updated.');
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.profile });
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const saveGeneral = useMutation({
    mutationFn: () =>
      api.patch('/settings/general', {
        name: generalForm.name.trim() || undefined,
        timezone: generalForm.timezone || undefined,
        locale: generalForm.locale || undefined,
        defaultConsentStatus: generalForm.defaultConsentStatus,
        allowDuplicatePhones: generalForm.allowDuplicatePhones,
        retentionDays: generalForm.retentionDays,
        agentAssignmentStrategy: generalForm.agentAssignmentStrategy,
        businessHours: {
          enabled: generalForm.businessHoursEnabled,
          timezone: generalForm.timezone || 'UTC',
          days: generalForm.businessHoursDays,
          start: generalForm.businessHoursStart,
          end: generalForm.businessHoursEnd,
        },
      }),
    onSuccess: () => {
      toast.success('Settings saved.');
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.general });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!can('settings:read')) {
    return (
      <PageContainer>
        <PageHeader eyebrow="Studio" title="Settings" description="Workspace configuration." />
        <EmptyState
          className="mt-6"
          icon={Lock}
          title="Settings are not part of your role"
          description="Ask a workspace owner for settings access."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Studio"
        title="Settings"
        description="Configure your workspace, profile, and notification preferences."
      />

      <Tabs defaultValue="general" className="mt-6">
        <TabsList>
          <TabsTrigger value="general" className="gap-1.5">
            <Building2 className="h-3.5 w-3.5" />
            General
          </TabsTrigger>
          <TabsTrigger value="profile" className="gap-1.5">
            <User className="h-3.5 w-3.5" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="business-hours" className="gap-1.5">
            <Clock3 className="h-3.5 w-3.5" />
            Business hours
          </TabsTrigger>
        </TabsList>

        {/* General Tab */}
        <TabsContent value="general" className="mt-4">
          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Panel title="Workspace" description="Name, locale and defaults." contentClassName="p-5">
              <div className="space-y-4">
                <FormRow>
                  <FormField label="Workspace name" htmlFor="ws-name">
                    <Input
                      id="ws-name"
                      value={generalForm.name}
                      onChange={(event) => setGeneralForm({ ...generalForm, name: event.target.value })}
                      placeholder="My Company"
                    />
                  </FormField>
                  <FormField label="Slug" htmlFor="ws-slug" hint="Read-only">
                    <Input
                      id="ws-slug"
                      value={tenant?.slug ?? ''}
                      readOnly
                      className="bg-muted/40 text-muted-foreground"
                    />
                  </FormField>
                </FormRow>

                <FormRow>
                  <FormField label="Timezone" htmlFor="ws-tz">
                    <SelectMenu
                      value={generalForm.timezone}
                      onValueChange={(value) => setGeneralForm({ ...generalForm, timezone: value })}
                      options={[
                        { value: 'UTC', label: 'UTC' },
                        { value: 'Asia/Tehran', label: 'Asia/Tehran (IRST)' },
                        { value: 'Asia/Dubai', label: 'Asia/Dubai (GST)' },
                        { value: 'Europe/London', label: 'Europe/London (GMT)' },
                        { value: 'America/New_York', label: 'America/New_York (EST)' },
                        { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST)' },
                      ]}
                      className="w-full"
                      ariaLabel="Timezone"
                    />
                  </FormField>
                  <FormField label="Locale" htmlFor="ws-locale">
                    <SelectMenu
                      value={generalForm.locale}
                      onValueChange={(value) => setGeneralForm({ ...generalForm, locale: value })}
                      options={[
                        { value: 'en', label: 'English' },
                        { value: 'fa', label: 'Persian' },
                        { value: 'ar', label: 'Arabic' },
                        { value: 'tr', label: 'Turkish' },
                      ]}
                      className="w-full"
                      ariaLabel="Locale"
                    />
                  </FormField>
                </FormRow>

                <FormRow>
                  <FormField label="Default consent status">
                    <SelectMenu
                      value={generalForm.defaultConsentStatus}
                      onValueChange={(value) =>
                        setGeneralForm({ ...generalForm, defaultConsentStatus: value })
                      }
                      options={[
                        { value: 'UNKNOWN', label: 'Unknown' },
                        { value: 'OPTED_IN', label: 'Opted in' },
                        { value: 'OPTED_OUT', label: 'Opted out' },
                      ]}
                      className="w-full"
                      ariaLabel="Default consent"
                    />
                  </FormField>
                  <FormField label="Agent assignment strategy">
                    <SelectMenu
                      value={generalForm.agentAssignmentStrategy}
                      onValueChange={(value) =>
                        setGeneralForm({ ...generalForm, agentAssignmentStrategy: value })
                      }
                      options={[
                        { value: 'MANUAL', label: 'Manual' },
                        { value: 'ROUND_ROBIN', label: 'Round robin' },
                        { value: 'LEAST_BUSY', label: 'Least busy' },
                      ]}
                      className="w-full"
                      ariaLabel="Assignment strategy"
                    />
                  </FormField>
                </FormRow>

                <FormRow>
                  <FormField label="Data retention (days)" htmlFor="ws-retention" hint="30–3650">
                    <Input
                      id="ws-retention"
                      type="number"
                      min={30}
                      max={3650}
                      value={generalForm.retentionDays}
                      onChange={(event) =>
                        setGeneralForm({ ...generalForm, retentionDays: Number(event.target.value) })
                      }
                    />
                  </FormField>
                  <FormField label="Allow duplicate phones">
                    <div className="flex h-10 items-center gap-2">
                      <input
                        type="checkbox"
                        id="ws-dup"
                        checked={generalForm.allowDuplicatePhones}
                        onChange={(event) =>
                          setGeneralForm({ ...generalForm, allowDuplicatePhones: event.target.checked })
                        }
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      <label htmlFor="ws-dup" className="text-xs text-muted-foreground">
                        {generalForm.allowDuplicatePhones ? 'Allowed' : 'Not allowed'}
                      </label>
                    </div>
                  </FormField>
                </FormRow>

                <div className="flex justify-end pt-2">
                  <Button onClick={() => saveGeneral.mutate()} disabled={saveGeneral.isPending}>
                    {saveGeneral.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Save changes
                  </Button>
                </div>
              </div>
            </Panel>

            <div className="grid gap-4">
              <Panel title="Workspace info" description="Read-only details.">
                <dl className="space-y-3">
                  {[
                    { label: 'Workspace ID', value: tenant?.id ?? '—' },
                    { label: 'Created', value: generalQuery.data?.tenant.createdAt ?? '—' },
                    { label: 'Your role', value: tenant?.role ?? '—' },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-2 text-xs">
                      <dt className="text-muted-foreground">{item.label}</dt>
                      <dd className="truncate font-mono text-foreground">{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </Panel>
            </div>
          </div>
        </TabsContent>

        {/* Profile Tab */}
        <TabsContent value="profile" className="mt-4">
          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Panel title="Your profile" description="Name, locale and personal timezone." contentClassName="p-5">
              <div className="space-y-4">
                <FormRow>
                  <FormField label="Full name" htmlFor="pf-name">
                    <Input
                      id="pf-name"
                      value={profileForm.name}
                      onChange={(event) => setProfileForm({ ...profileForm, name: event.target.value })}
                      placeholder="Your name"
                    />
                  </FormField>
                  <FormField label="Email" htmlFor="pf-email" hint="Read-only">
                    <Input
                      id="pf-email"
                      value={profileQuery.data?.email ?? ''}
                      readOnly
                      className="bg-muted/40 text-muted-foreground"
                    />
                  </FormField>
                </FormRow>

                <FormRow>
                  <FormField label="Locale" htmlFor="pf-locale">
                    <SelectMenu
                      value={profileForm.locale}
                      onValueChange={(value) => setProfileForm({ ...profileForm, locale: value })}
                      options={[
                        { value: 'en', label: 'English' },
                        { value: 'fa', label: 'Persian' },
                        { value: 'ar', label: 'Arabic' },
                        { value: 'tr', label: 'Turkish' },
                      ]}
                      className="w-full"
                      ariaLabel="Locale"
                    />
                  </FormField>
                  <FormField label="Timezone" htmlFor="pf-tz">
                    <SelectMenu
                      value={profileForm.timezone}
                      onValueChange={(value) => setProfileForm({ ...profileForm, timezone: value })}
                      options={[
                        { value: 'UTC', label: 'UTC' },
                        { value: 'Asia/Tehran', label: 'Asia/Tehran' },
                        { value: 'Asia/Dubai', label: 'Asia/Dubai' },
                        { value: 'Europe/London', label: 'Europe/London' },
                        { value: 'America/New_York', label: 'America/New_York' },
                      ]}
                      className="w-full"
                      ariaLabel="Timezone"
                    />
                  </FormField>
                </FormRow>

                <div className="flex justify-end pt-2">
                  <Button onClick={() => saveProfile.mutate()} disabled={saveProfile.isPending}>
                    {saveProfile.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Save profile
                  </Button>
                </div>
              </div>
            </Panel>

            <div className="grid gap-4">
              <Panel title="Account" description="Status and verification.">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs">
                    <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-muted-foreground">Email</span>
                    <span className="ml-auto font-medium text-foreground">
                      {profileQuery.data?.emailVerified ? 'Verified' : 'Unverified'}
                    </span>
                    {profileQuery.data?.emailVerified ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 text-gold" />
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <Clock3 className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-muted-foreground">Member since</span>
                    <span className="ml-auto font-medium text-foreground">
                      {profileQuery.data?.createdAt
                        ? new Date(profileQuery.data.createdAt).toLocaleDateString()
                        : '—'}
                    </span>
                  </div>
                </div>
              </Panel>

              <Panel title="Danger zone" description="Irreversible actions.">
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Contact an administrator to delete your account or workspace. This cannot be undone.
                </p>
              </Panel>
            </div>
          </div>
        </TabsContent>

        {/* Business Hours Tab */}
        <TabsContent value="business-hours" className="mt-4">
          <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Panel title="Business hours" description="When your team is available to respond." contentClassName="p-5">
              <div className="space-y-4">
                <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/20 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">Enable business hours</p>
                    <p className="text-[11px] text-muted-foreground">
                      Outside these hours, customers see an away message.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setGeneralForm({ ...generalForm, businessHoursEnabled: !generalForm.businessHoursEnabled })
                    }
                    className={cn(
                      'relative h-6 w-11 shrink-0 rounded-full transition',
                      generalForm.businessHoursEnabled ? 'bg-primary' : 'bg-muted',
                    )}
                    aria-label="Toggle business hours"
                  >
                    <span
                      className={cn(
                        'absolute top-0.5 h-5 w-5 rounded-full bg-background shadow transition',
                        generalForm.businessHoursEnabled ? 'left-[22px]' : 'left-0.5',
                      )}
                    />
                  </button>
                </div>

                <FormField label="Start time" htmlFor="bh-start">
                  <Input
                    id="bh-start"
                    type="time"
                    value={generalForm.businessHoursStart}
                    onChange={(event) =>
                      setGeneralForm({ ...generalForm, businessHoursStart: event.target.value })
                    }
                    disabled={!generalForm.businessHoursEnabled}
                  />
                </FormField>

                <FormField label="End time" htmlFor="bh-end">
                  <Input
                    id="bh-end"
                    type="time"
                    value={generalForm.businessHoursEnd}
                    onChange={(event) =>
                      setGeneralForm({ ...generalForm, businessHoursEnd: event.target.value })
                    }
                    disabled={!generalForm.businessHoursEnabled}
                  />
                </FormField>

                <FormField label="Active days">
                  <div className="flex flex-wrap gap-1.5">
                    {DAY_LABELS.map((day, index) => {
                      const active = generalForm.businessHoursDays.includes(index);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => {
                            const days = active
                              ? generalForm.businessHoursDays.filter((d) => d !== index)
                              : [...generalForm.businessHoursDays, index].sort();
                            setGeneralForm({ ...generalForm, businessHoursDays: days });
                          }}
                          disabled={!generalForm.businessHoursEnabled}
                          className={cn(
                            'h-9 w-11 rounded-lg border text-xs font-medium transition',
                            active
                              ? 'border-primary/30 bg-primary/10 text-primary'
                              : 'border-border/70 text-muted-foreground hover:text-foreground',
                            !generalForm.businessHoursEnabled && 'opacity-50',
                          )}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                </FormField>

                <div className="flex justify-end pt-2">
                  <Button onClick={() => saveGeneral.mutate()} disabled={saveGeneral.isPending}>
                    {saveGeneral.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Save business hours
                  </Button>
                </div>
              </div>
            </Panel>

            <div className="grid gap-4">
              <Panel title="Preview" description="How customers see it.">
                <div className="rounded-xl border border-border/60 bg-muted/20 p-4 text-center">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    Current status
                  </p>
                  <p className="mt-2 font-display text-2xl text-foreground">
                    {isWithinBusinessHours(generalForm.businessHoursDays, generalForm.businessHoursStart, generalForm.businessHoursEnd)
                      ? 'Open'
                      : 'Closed'}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {generalForm.businessHoursEnabled
                      ? `${generalForm.businessHoursStart} – ${generalForm.businessHoursEnd}`
                      : 'Business hours disabled'}
                  </p>
                </div>
              </Panel>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}

function isWithinBusinessHours(days: number[], start: string, end: string): boolean {
  const now = new Date();
  const day = now.getDay();
  if (!days.includes(day)) return false;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = (sh ?? 0) * 60 + (sm ?? 0);
  const endMinutes = (eh ?? 0) * 60 + (em ?? 0);
  return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
}
