import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { BusinessHours } from '@wa-crm/validation';

export interface TenantSettings {
  businessHours: BusinessHours;
  defaultConsentStatus: 'UNKNOWN' | 'OPTED_IN' | 'OPTED_OUT';
  allowDuplicatePhones: boolean;
  retentionDays: number;
  agentAssignmentStrategy: 'MANUAL' | 'ROUND_ROBIN' | 'LEAST_BUSY';
  messagesPerMinute: number;
}

export const DEFAULT_BUSINESS_HOURS: BusinessHours = {
  enabled: false,
  timezone: 'UTC',
  days: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '17:00',
};

const SETTING_KEY = 'tenant.general';

export const DEFAULT_TENANT_SETTINGS: TenantSettings = {
  businessHours: DEFAULT_BUSINESS_HOURS,
  defaultConsentStatus: 'UNKNOWN',
  allowDuplicatePhones: false,
  retentionDays: 365,
  agentAssignmentStrategy: 'MANUAL',
  messagesPerMinute: 60,
};

/**
 * Tenant-scoped application settings stored as JSON. Reads are cached in memory
 * for a short period to avoid a database round-trip on every inbound message.
 */
@Injectable()
export class TenantSettingsService {
  private readonly cache = new Map<string, { value: TenantSettings; expiresAt: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async get(tenantId: string): Promise<TenantSettings> {
    const cached = this.cache.get(tenantId);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    const setting = await this.prisma.appSetting.findUnique({
      where: { tenantId_key: { tenantId, key: SETTING_KEY } },
    });
    const stored = (setting?.value ?? {}) as Partial<TenantSettings>;
    const value: TenantSettings = {
      ...DEFAULT_TENANT_SETTINGS,
      ...stored,
      businessHours: {
        ...DEFAULT_BUSINESS_HOURS,
        ...(stored.businessHours ?? {}),
      },
    };
    this.cache.set(tenantId, { value, expiresAt: Date.now() + 15_000 });
    return value;
  }

  async update(tenantId: string, patch: Partial<TenantSettings>): Promise<TenantSettings> {
    const current = await this.get(tenantId);
    const next: TenantSettings = {
      ...current,
      ...patch,
      businessHours: {
        ...current.businessHours,
        ...(patch.businessHours ?? {}),
      },
    };
    await this.prisma.appSetting.upsert({
      where: { tenantId_key: { tenantId, key: SETTING_KEY } },
      create: { tenantId, key: SETTING_KEY, value: next as unknown as Prisma.InputJsonValue },
      update: { value: next as unknown as Prisma.InputJsonValue },
    });
    this.cache.delete(tenantId);
    return next;
  }

  invalidate(tenantId: string): void {
    this.cache.delete(tenantId);
  }

  isWithinBusinessHours(settings: TenantSettings, now = new Date()): boolean {
    const hours = settings.businessHours;
    if (!hours.enabled) return true;
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: hours.timezone,
      hour12: false,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    const parts = formatter.formatToParts(now);
    const weekday = parts.find((part) => part.type === 'weekday')?.value ?? '';
    const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0');
    const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '0');
    const dayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const day = dayMap[weekday] ?? 0;
    if (!hours.days.includes(day)) return false;
    const current = hour * 60 + minute;
    const [startHour = '0', startMinute = '0'] = hours.start.split(':');
    const [endHour = '0', endMinute = '0'] = hours.end.split(':');
    const start = Number(startHour) * 60 + Number(startMinute);
    const end = Number(endHour) * 60 + Number(endMinute);
    if (start <= end) return current >= start && current < end;
    // Overnight window, e.g. 22:00 - 06:00
    return current >= start || current < end;
  }
}
