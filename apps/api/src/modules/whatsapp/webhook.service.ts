import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EncryptionService } from '../../infrastructure/crypto/encryption.service';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { env } from '../../config/env';

interface MetaChange {
  field?: string;
  value?: Record<string, unknown>;
}

interface MetaEntry {
  id?: string;
  time?: number;
  changes?: MetaChange[];
}

export interface MetaWebhookPayload {
  object?: string;
  entry?: MetaEntry[];
}

export interface WebhookProcessJob {
  eventId: string;
}

interface ExtractedEvent {
  eventType: string;
  externalId: string;
  dedupeKey: string;
  payload: Prisma.InputJsonValue;
}

/**
 * Ingests Meta webhook deliveries. Signature verification happens before any
 * payload is persisted, and every delivery is written to a durable ledger so
 * retries and failures are auditable rather than silently dropped.
 */
@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly queue: QueueService,
  ) {}

  async verifyChallenge(
    mode: string | undefined,
    token: string | undefined,
    challenge: string | undefined,
  ): Promise<string> {
    if (mode !== 'subscribe' || !token || !challenge) {
      throw new ForbiddenException('Invalid WhatsApp verification request');
    }
    const tokenHash = this.encryption.hashToken(token);
    const account = await this.prisma.whatsappAccount.findFirst({
      where: { verifyTokenHash: tokenHash, deletedAt: null },
      select: { id: true },
    });
    if (!account) {
      throw new ForbiddenException('Verification token does not match any workspace');
    }
    return challenge;
  }

  /**
   * Validates X-Hub-Signature-256 using the configured app secret(s), then
   * writes one ledger row per message/status item and queues it for processing.
   */
  async receive(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    payload: MetaWebhookPayload,
  ): Promise<{ received: boolean; events: number; duplicates: number }> {
    if (!rawBody || rawBody.length === 0) {
      throw new ForbiddenException('Raw webhook body is unavailable for signature verification');
    }
    if (payload.object !== 'whatsapp_business_account' || !Array.isArray(payload.entry)) {
      throw new ForbiddenException('Unsupported webhook payload');
    }

    const wabaIds = [
      ...new Set(payload.entry.map((entry) => entry.id).filter((id): id is string => Boolean(id))),
    ];
    const accounts = await this.prisma.whatsappAccount.findMany({
      where: { wabaId: { in: wabaIds }, deletedAt: null },
      select: { id: true, tenantId: true, wabaId: true, appSecretEncrypted: true },
    });
    const accountByWaba = new Map(accounts.map((account) => [account.wabaId, account]));

    const secrets = new Set<string>();
    for (const account of accounts) {
      if (account.appSecretEncrypted) {
        try {
          secrets.add(this.encryption.decrypt(account.appSecretEncrypted));
        } catch {
          this.logger.error(`Could not decrypt app secret for account ${account.id}`);
        }
      }
    }
    if (env.META_APP_SECRET) secrets.add(env.META_APP_SECRET);

    if (secrets.size === 0) {
      throw new ForbiddenException(
        'No Meta app secret is configured; webhook signatures cannot be verified',
      );
    }
    const signatureValid = [...secrets].some((secret) =>
      this.encryption.verifyMetaSignature(rawBody, signature, secret),
    );
    if (!signatureValid) {
      this.logger.warn('Rejected WhatsApp webhook with an invalid X-Hub-Signature-256');
      throw new ForbiddenException('Invalid webhook signature');
    }

    const extracted: Array<ExtractedEvent & { accountId: string | null; tenantId: string | null }> =
      [];
    for (const entry of payload.entry) {
      const wabaId = entry.id ?? '';
      const account = accountByWaba.get(wabaId) ?? null;
      for (const change of entry.changes ?? []) {
        for (const item of this.extractEvents(change)) {
          extracted.push({
            ...item,
            accountId: account?.id ?? null,
            tenantId: account?.tenantId ?? null,
          });
        }
      }
    }

    let events = 0;
    let duplicates = 0;
    for (const item of extracted) {
      try {
        const record = await this.prisma.webhookEvent.create({
          data: {
            tenantId: item.tenantId,
            whatsappAccountId: item.accountId,
            provider: 'META_CLOUD',
            eventType: item.eventType,
            dedupeKey: item.dedupeKey,
            externalId: item.externalId,
            signatureValid: true,
            status: item.tenantId ? 'RECEIVED' : 'IGNORED',
            payload: item.payload,
            ...(item.tenantId ? {} : { error: 'No WhatsApp account matches this webhook entry' }),
            processedAt: item.tenantId ? null : new Date(),
          },
        });
        events += 1;
        if (item.tenantId) {
          await this.queue.add<WebhookProcessJob>(
            QUEUES.WEBHOOK_PROCESS,
            'process',
            { eventId: record.id },
            {
              jobId: `webhook:${record.id}`,
              attempts: env.WEBHOOK_MAX_ATTEMPTS,
              backoffMs: 3000,
            },
          );
        }
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          duplicates += 1;
          continue;
        }
        throw error;
      }
    }

    return { received: true, events, duplicates };
  }

  private extractEvents(change: MetaChange): ExtractedEvent[] {
    const field = change.field ?? 'unknown';
    const value = change.value ?? {};
    const events: ExtractedEvent[] = [];

    if (field === 'messages') {
      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const item of messages) {
        const message = asRecord(item);
        const id = asString(message.id) ?? this.encryption.redacted(item);
        events.push({
          eventType: 'message',
          externalId: id,
          dedupeKey: `meta:message:${id}`,
          payload: {
            field,
            metadata: asRecord(value.metadata),
            contacts: Array.isArray(value.contacts) ? value.contacts : [],
            message,
          } as Prisma.InputJsonValue,
        });
      }
      const statuses = Array.isArray(value.statuses) ? value.statuses : [];
      for (const item of statuses) {
        const status = asRecord(item);
        const messageId = asString(status.id) ?? this.encryption.redacted(item);
        const state = asString(status.status) ?? 'unknown';
        const timestamp = asString(status.timestamp) ?? '0';
        const key = `${messageId}:${state}:${timestamp}`;
        events.push({
          eventType: 'status',
          externalId: key,
          dedupeKey: `meta:status:${key}`,
          payload: { field, status, metadata: asRecord(value.metadata) } as Prisma.InputJsonValue,
        });
      }
      const errors = Array.isArray(value.errors) ? value.errors : [];
      for (const item of errors) {
        const error = asRecord(item);
        const id = this.encryption.redacted(item);
        events.push({
          eventType: 'error',
          externalId: id,
          dedupeKey: `meta:error:${id}`,
          payload: { field, error } as Prisma.InputJsonValue,
        });
      }
      return events;
    }

    if (field === 'message_template_status_update') {
      const templateId = asString(value.message_template_id) ?? this.encryption.redacted(value);
      const event = asString(value.event) ?? 'UNKNOWN';
      events.push({
        eventType: 'template_status',
        externalId: `${templateId}:${event}`,
        dedupeKey: `meta:template:${templateId}:${event}`,
        payload: { field, value } as Prisma.InputJsonValue,
      });
      return events;
    }

    events.push({
      eventType: field,
      externalId: this.encryption.redacted(value),
      dedupeKey: `meta:${field}:${this.encryption.redacted(value)}`,
      payload: { field, value } as Prisma.InputJsonValue,
    });
    return events;
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function asString(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}
