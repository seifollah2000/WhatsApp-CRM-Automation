import { Prisma } from '@prisma/client';
import type { WhatsappAccountDto } from '@wa-crm/shared-types';
import type { ProviderCredentials } from './provider/whatsapp-provider.interface';
import type { EncryptionService } from '../../infrastructure/crypto/encryption.service';
export type WhatsappAccountRecord = Prisma.WhatsappAccountGetPayload<object>;

export function toWhatsappAccountDto(account: WhatsappAccountRecord): WhatsappAccountDto {
  return {
    id: account.id,
    name: account.name,
    phoneNumber: account.phoneNumber,
    displayName: account.displayName,
    phoneNumberId: account.phoneNumberId,
    wabaId: account.wabaId,
    businessId: account.businessId,
    apiVersion: account.apiVersion,
    status: account.status,
    isDefault: account.isDefault,
    provider: account.provider,
    configured: Boolean(account.accessTokenEncrypted),
    webhookVerifyTokenSet: Boolean(account.verifyTokenHash),
    appSecretSet: Boolean(account.appSecretEncrypted),
    accessTokenMasked: account.accessTokenEncrypted ? '••••••••' : null,
    lastVerifiedAt: account.lastVerifiedAt?.toISOString() ?? null,
    lastError: account.lastError,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export function providerCredentials(
  account: WhatsappAccountRecord,
  encryption: EncryptionService,
  fallbackAppSecret?: string,
): ProviderCredentials | null {
  if (!account.accessTokenEncrypted) return null;
  const accessToken = encryption.decrypt(account.accessTokenEncrypted);
  const appSecret = account.appSecretEncrypted
    ? encryption.decrypt(account.appSecretEncrypted)
    : fallbackAppSecret;
  return {
    phoneNumberId: account.phoneNumberId,
    wabaId: account.wabaId,
    apiVersion: account.apiVersion,
    accessToken,
    ...(appSecret ? { appSecret } : {}),
  };
}

/** WhatsApp Cloud API timestamps are seconds since epoch. */
export function metaTimestampToDate(value: string | number | undefined): Date {
  if (value === undefined) return new Date();
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return new Date();
  return new Date(numeric * 1000);
}

export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export function serviceWindow(lastInboundAt: Date | null | undefined): {
  open: boolean;
  expiresAt: Date | null;
  remainingSeconds: number;
} {
  if (!lastInboundAt) return { open: false, expiresAt: null, remainingSeconds: 0 };
  const expiresAt = new Date(lastInboundAt.getTime() + SERVICE_WINDOW_MS);
  const remainingMs = expiresAt.getTime() - Date.now();
  return {
    open: remainingMs > 0,
    expiresAt,
    remainingSeconds: Math.max(0, Math.floor(remainingMs / 1000)),
  };
}

export const OPT_OUT_KEYWORDS = new Set([
  'stop',
  'stop all',
  'unsubscribe',
  'opt out',
  'optout',
  'cancel',
  'quit',
  'end',
]);

export const OPT_IN_KEYWORDS = new Set(['start', 'unstop', 'opt in', 'optin', 'subscribe', 'yes']);

export function consentKeyword(body: string | null | undefined): 'OPTED_OUT' | 'OPTED_IN' | null {
  if (!body) return null;
  const normalized = body.trim().toLowerCase().replace(/\s+/g, ' ');
  if (OPT_OUT_KEYWORDS.has(normalized)) return 'OPTED_OUT';
  if (OPT_IN_KEYWORDS.has(normalized)) return 'OPTED_IN';
  return null;
}
