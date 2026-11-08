import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma, type WhatsappAccount } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  SOCKET_EVENTS,
  type ConversationUpdatedPayload,
  type MessageNewPayload,
  type MessageStatus,
  type MessageStatusPayload,
  type MessageType,
  type NotificationNewPayload,
} from '@wa-crm/shared-types';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { EncryptionService } from '../../infrastructure/crypto/encryption.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { env } from '../../config/env';
import { normalizePhone, waIdToPhone } from '../../common/utils/phone';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { TenantSettingsService } from '../settings/tenant-settings.service';
import { ProviderFactory } from './provider/provider.factory';
import { TemplatesService } from './templates.service';
import { MESSAGE_INCLUDE, previewForMessage, toMessageDto } from './message.mapper';
import { consentKeyword, metaTimestampToDate, providerCredentials } from './whatsapp.mapper';
import { asRecord, asString, type WebhookProcessJob } from './webhook.service';

const STATUS_RANK: Record<string, number> = {
  QUEUED: 0,
  PENDING: 1,
  SENT: 2,
  DELIVERED: 3,
  READ: 4,
  FAILED: 5,
  CANCELLED: 5,
  DRAFT: 0,
};

const MEDIA_TYPES = new Set(['image', 'document', 'audio', 'video', 'sticker']);

@Injectable()
export class WebhookProcessor implements OnModuleInit {
  private readonly logger = new Logger(WebhookProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly encryption: EncryptionService,
    private readonly storage: StorageService,
    private readonly providers: ProviderFactory,
    private readonly templates: TemplatesService,
    private readonly settings: TenantSettingsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    this.queue.register<WebhookProcessJob>(
      QUEUES.WEBHOOK_PROCESS,
      async (job) => this.process(job.data.eventId),
      { concurrency: 10, defaultAttempts: env.WEBHOOK_MAX_ATTEMPTS, backoffMs: 3000 },
    );
  }

  async process(eventId: string): Promise<void> {
    const event = await this.prisma.webhookEvent.findUnique({ where: { id: eventId } });
    if (!event) {
      this.logger.warn(`Webhook event ${eventId} no longer exists`);
      return;
    }
    if (
      event.status === 'PROCESSED' ||
      event.status === 'IGNORED' ||
      event.status === 'DUPLICATE'
    ) {
      return;
    }
    await this.prisma.webhookEvent.update({
      where: { id: event.id },
      data: { attempts: { increment: 1 } },
    });

    try {
      let outcome: 'PROCESSED' | 'IGNORED' = 'PROCESSED';
      if (event.eventType === 'message') {
        outcome = await this.handleMessage(event);
      } else if (event.eventType === 'status') {
        await this.handleStatus(event);
      } else if (event.eventType === 'template_status') {
        await this.handleTemplateStatus(event);
      } else if (event.eventType === 'error') {
        this.logger.warn(`Meta reported a delivery error (event ${event.id})`);
        outcome = 'IGNORED';
      }

      await this.prisma.webhookEvent.update({
        where: { id: event.id },
        data: { status: outcome, processedAt: new Date(), error: null },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Webhook processing failed';
      await this.prisma.webhookEvent.update({
        where: { id: event.id },
        data: { status: 'FAILED', error: message.slice(0, 1500), processedAt: new Date() },
      });
      throw error;
    }
  }

  private async handleMessage(event: {
    id: string;
    tenantId: string | null;
    whatsappAccountId: string | null;
    payload: Prisma.JsonValue;
  }): Promise<'PROCESSED' | 'IGNORED'> {
    const payload = asRecord(event.payload);
    const message = asRecord(payload.message);
    const metadata = asRecord(payload.metadata);
    const providerMessageId = asString(message.id);
    if (!providerMessageId) return 'IGNORED';

    const account = await this.resolveAccount(
      event.whatsappAccountId,
      asString(metadata.phone_number_id),
    );
    if (!account || account.deletedAt) {
      this.logger.warn(`Inbound message references an unknown WhatsApp account`);
      return 'IGNORED';
    }
    const tenantId = account.tenantId;

    const existing = await this.prisma.message.findUnique({
      where: { providerMessageId },
      select: { id: true },
    });
    if (existing) return 'IGNORED';

    const from = asString(message.from);
    if (!from) return 'IGNORED';
    const phone = normalizePhone(waIdToPhone(from));
    const profileName = this.profileName(payload.contacts, from);
    const occurredAt = metaTimestampToDate(asString(message.timestamp));
    const settings = await this.settings.get(tenantId);

    const contact = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${tenantId}:${phone}`}))`;
      const found = await tx.contact.findFirst({
        where: { tenantId, phone, deletedAt: null },
      });
      if (found) return found;
      return tx.contact.create({
        data: {
          tenantId,
          name: profileName ?? phone,
          phone,
          source: 'whatsapp',
          consentStatus: settings.defaultConsentStatus,
          consentAt: settings.defaultConsentStatus === 'UNKNOWN' ? null : new Date(),
          consentSource: settings.defaultConsentStatus === 'UNKNOWN' ? null : 'tenant_default',
        },
      });
    });

    const conversation = await this.prisma.conversation.upsert({
      where: {
        tenantId_contactId_whatsappAccountId: {
          tenantId,
          contactId: contact.id,
          whatsappAccountId: account.id,
        },
      },
      create: {
        tenantId,
        contactId: contact.id,
        whatsappAccountId: account.id,
        status: 'OPEN',
        lastMessageAt: occurredAt,
        lastInboundAt: occurredAt,
        lastMessagePreview: '',
        unreadCount: 0,
      },
      update: {
        lastMessageAt: occurredAt,
        lastInboundAt: occurredAt,
      },
    });

    const type = mapMessageType(asString(message.type));
    const body = extractBody(message, type);
    const replyToId = await this.resolveReplyTo(
      tenantId,
      asRecord(message.context),
      conversation.id,
    );

    const created = await this.prisma.message.create({
      data: {
        tenantId,
        conversationId: conversation.id,
        contactId: contact.id,
        whatsappAccountId: account.id,
        direction: 'INBOUND',
        type,
        status: 'DELIVERED',
        body,
        providerMessageId,
        replyToId,
        sentAt: occurredAt,
        deliveredAt: occurredAt,
        metadata: {
          raw: message,
          profileName,
        } as Prisma.InputJsonValue,
      },
      include: MESSAGE_INCLUDE,
    });

    const attachments = await this.persistInboundMedia(account, tenantId, created.id, message);
    const preview = previewForMessage(type, body, attachments[0]?.filename ?? null);

    const updatedConversation = await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: occurredAt,
        lastInboundAt: occurredAt,
        lastMessagePreview: preview,
        unreadCount: { increment: 1 },
        ...(conversation.status === 'RESOLVED' ? { status: 'OPEN', closedAt: null } : {}),
      },
    });
    await this.prisma.contact.update({
      where: { id: contact.id },
      data: { lastContactedAt: occurredAt },
    });

    const dto = toMessageDto({
      ...created,
      attachments,
    });
    const messagePayload: MessageNewPayload = {
      message: dto,
      conversationId: conversation.id,
      contactId: contact.id,
      unreadCount: updatedConversation.unreadCount,
    };
    this.realtime.emitToConversation(
      tenantId,
      conversation.id,
      SOCKET_EVENTS.MESSAGE_NEW,
      messagePayload,
    );
    this.realtime.emitToTenant(tenantId, SOCKET_EVENTS.CONVERSATION_UPDATED, {
      conversationId: conversation.id,
      changes: {
        unreadCount: updatedConversation.unreadCount,
        lastMessageAt: occurredAt.toISOString(),
        lastMessagePreview: preview,
        status: updatedConversation.status,
      },
    } satisfies ConversationUpdatedPayload);

    await this.applyConsentKeyword(tenantId, contact.id, conversation.id, account.id, body);
    await this.notifyAssignee(
      updatedConversation.assignedToId,
      tenantId,
      contact.name,
      conversation.id,
      preview,
    );
    await this.triggerAutomation(tenantId, conversation.id, contact.id, created.id, body);

    return 'PROCESSED';
  }

  private async handleStatus(event: {
    tenantId: string | null;
    payload: Prisma.JsonValue;
  }): Promise<void> {
    const payload = asRecord(event.payload);
    const status = asRecord(payload.status);
    const providerMessageId = asString(status.id);
    if (!providerMessageId) return;
    const message = await this.prisma.message.findUnique({
      where: { providerMessageId },
      include: { conversation: { select: { id: true, tenantId: true } } },
    });
    if (!message) {
      this.logger.warn(`Status webhook references unknown message ${providerMessageId}`);
      return;
    }

    const nextStatus = mapStatus(asString(status.status));
    if (!nextStatus) return;
    if ((STATUS_RANK[nextStatus] ?? 0) < (STATUS_RANK[message.status] ?? 0)) return;
    if (message.status === nextStatus) return;

    const occurredAt = metaTimestampToDate(asString(status.timestamp));
    const errors = Array.isArray(status.errors) ? status.errors : [];
    const firstError = asRecord(errors[0]);
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.message.update({
        where: { id: message.id },
        data: {
          status: nextStatus,
          ...(nextStatus === 'SENT' ? { sentAt: occurredAt } : {}),
          ...(nextStatus === 'DELIVERED' ? { deliveredAt: occurredAt } : {}),
          ...(nextStatus === 'READ' ? { readAt: occurredAt } : {}),
          ...(nextStatus === 'FAILED'
            ? {
                failedAt: occurredAt,
                errorCode: asString(firstError.code) ?? 'DELIVERY_FAILED',
                errorMessage:
                  asString(firstError.title) ??
                  asString(firstError.message) ??
                  'Meta reported a delivery failure',
              }
            : {}),
        },
        include: MESSAGE_INCLUDE,
      });
      await tx.messageEvent.create({
        data: {
          tenantId: message.tenantId,
          messageId: message.id,
          providerMessageId,
          status: nextStatus,
          occurredAt,
          payload: status as Prisma.InputJsonValue,
        },
      });
      await tx.campaignRecipient.updateMany({
        where: {
          tenantId: message.tenantId,
          messageId: message.id,
          status: { in: ['QUEUED', 'SENDING', 'SENT', 'DELIVERED'] },
        },
        data: {
          ...(nextStatus === 'SENT' ? { status: 'SENT' } : {}),
          ...(nextStatus === 'DELIVERED' ? { status: 'DELIVERED' } : {}),
          ...(nextStatus === 'READ' ? { status: 'READ' } : {}),
          ...(nextStatus === 'FAILED'
            ? {
                status: 'FAILED',
                errorCode: asString(firstError.code) ?? 'DELIVERY_FAILED',
                errorMessage: asString(firstError.title) ?? 'Delivery failed',
              }
            : {}),
          processedAt: occurredAt,
        },
      });
      return result;
    });

    const statusPayload: MessageStatusPayload = {
      messageId: updated.id,
      conversationId: updated.conversationId,
      providerMessageId,
      status: nextStatus,
      occurredAt: occurredAt.toISOString(),
    };
    this.realtime.emitToConversation(
      message.tenantId,
      message.conversationId,
      SOCKET_EVENTS.MESSAGE_STATUS,
      statusPayload,
    );
  }

  private async handleTemplateStatus(event: { payload: Prisma.JsonValue }): Promise<void> {
    const payload = asRecord(event.payload);
    const value = asRecord(payload.value);
    const templateId = asString(value.message_template_id);
    const status = asString(value.event);
    if (!templateId || !status) return;
    const reason = asString(value.reason);
    await this.templates.applyProviderStatus(templateId, status, reason);
  }

  private async resolveAccount(
    accountId: string | null,
    phoneNumberId?: string,
  ): Promise<WhatsappAccount | null> {
    if (accountId) {
      return this.prisma.whatsappAccount.findUnique({ where: { id: accountId } });
    }
    if (!phoneNumberId) return null;
    return this.prisma.whatsappAccount.findFirst({
      where: { phoneNumberId, deletedAt: null },
    });
  }

  private profileName(contacts: unknown, waId: string): string | null {
    if (!Array.isArray(contacts)) return null;
    for (const contact of contacts) {
      const record = asRecord(contact);
      if (asString(record.wa_id) === waId) {
        return asString(asRecord(record.profile).name) ?? null;
      }
    }
    return null;
  }

  private async resolveReplyTo(
    tenantId: string,
    context: Record<string, unknown>,
    conversationId: string,
  ): Promise<string | null> {
    const replyTo = asString(context.id);
    if (!replyTo) return null;
    const message = await this.prisma.message.findFirst({
      where: { providerMessageId: replyTo, tenantId, conversationId },
      select: { id: true },
    });
    return message?.id ?? null;
  }

  private async persistInboundMedia(
    account: WhatsappAccount,
    tenantId: string,
    messageId: string,
    message: Record<string, unknown>,
  ) {
    if (!MEDIA_TYPES.has(asString(message.type) ?? '')) return [];
    const media = asRecord(message[asString(message.type) ?? '']);
    const providerMediaId = asString(media.id);
    const mimeType = asString(media.mime_type) ?? null;
    const filename = asString(media.filename) ?? null;

    let url: string | null = null;
    if (providerMediaId) {
      url = await this.downloadInboundMedia(account, tenantId, providerMediaId);
    }

    return [
      await this.prisma.messageAttachment.create({
        data: {
          tenantId,
          messageId,
          kind: (asString(message.type) ?? 'document').toLowerCase(),
          url,
          mimeType,
          filename,
          providerMediaId,
          metadata: media as Prisma.InputJsonValue,
        },
      }),
    ];
  }

  private async downloadInboundMedia(
    account: WhatsappAccount,
    tenantId: string,
    providerMediaId: string,
  ): Promise<string | null> {
    const credentials = providerCredentials(account, this.encryption, env.META_APP_SECRET);
    if (!credentials) return null;
    const provider = this.providers.get(account.provider === 'MOCK' ? 'MOCK' : 'META_CLOUD');
    if (!provider.downloadMedia) return null;
    try {
      const media = await provider.downloadMedia(credentials, providerMediaId);
      const key = `${tenantId}/${randomUUID()}`;
      const stored = await this.storage.put(
        key,
        media.buffer,
        media.mimeType ?? 'application/octet-stream',
      );
      return stored.url;
    } catch (error) {
      this.logger.warn(
        `Could not archive inbound media ${providerMediaId}: ${(error as Error).message}`,
      );
      return null;
    }
  }

  private async applyConsentKeyword(
    tenantId: string,
    contactId: string,
    conversationId: string,
    whatsappAccountId: string,
    body: string | null,
  ): Promise<void> {
    const consent = consentKeyword(body);
    if (!consent) return;
    const contact = await this.prisma.contact.findUnique({
      where: { id: contactId },
      select: { phone: true, consentStatus: true },
    });
    if (!contact || contact.consentStatus === consent) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.contact.update({
        where: { id: contactId },
        data: {
          consentStatus: consent,
          consentAt: new Date(),
          consentSource: 'whatsapp_keyword',
        },
      });
      if (consent === 'OPTED_OUT') {
        await tx.suppressionEntry.upsert({
          where: { tenantId_phone: { tenantId, phone: contact.phone } },
          create: {
            tenantId,
            phone: contact.phone,
            reason: 'CUSTOMER_OPT_OUT',
            source: 'whatsapp_keyword',
          },
          update: { reason: 'CUSTOMER_OPT_OUT', source: 'whatsapp_keyword' },
        });
      } else {
        await tx.suppressionEntry.deleteMany({ where: { tenantId, phone: contact.phone } });
      }
      await tx.message.create({
        data: {
          tenantId,
          conversationId,
          contactId,
          whatsappAccountId,
          direction: 'OUTBOUND',
          type: 'SYSTEM',
          status: 'SENT',
          body:
            consent === 'OPTED_OUT'
              ? 'Contact opted out of WhatsApp messages'
              : 'Contact opted in to WhatsApp messages',
          sentAt: new Date(),
          metadata: { system: true, consent } as Prisma.InputJsonValue,
        },
      });
    });
    this.realtime.emitToConversation(tenantId, conversationId, SOCKET_EVENTS.CONVERSATION_UPDATED, {
      conversationId,
      changes: {},
    } satisfies ConversationUpdatedPayload);
  }

  private async notifyAssignee(
    assignedToId: string | null,
    tenantId: string,
    contactName: string,
    conversationId: string,
    preview: string,
  ): Promise<void> {
    if (!assignedToId) return;
    try {
      const notification = await this.prisma.notification.create({
        data: {
          tenantId,
          userId: assignedToId,
          type: 'NEW_MESSAGE',
          title: `New message from ${contactName}`,
          body: preview,
          data: { conversationId },
        },
      });
      const payload: NotificationNewPayload = {
        notification: {
          id: notification.id,
          type: notification.type,
          title: notification.title,
          body: notification.body,
          readAt: null,
          data: (notification.data ?? null) as Record<string, unknown> | null,
          createdAt: notification.createdAt.toISOString(),
        },
      };
      this.realtime.emitToUser(tenantId, assignedToId, SOCKET_EVENTS.NOTIFICATION_NEW, payload);
    } catch (error) {
      this.logger.warn(`Could not create new-message notification: ${(error as Error).message}`);
    }
  }

  private async triggerAutomation(
    tenantId: string,
    conversationId: string,
    contactId: string,
    messageId: string,
    text: string | null,
  ): Promise<void> {
    if (!this.queue.isRegistered(QUEUES.AUTOMATION_RUN)) return;
    try {
      await this.queue.add(
        QUEUES.AUTOMATION_RUN,
        'run',
        { tenantId, conversationId, contactId, messageId, text: text ?? '' },
        { jobId: `automation:${messageId}`, attempts: 3, backoffMs: 2000 },
      );
    } catch (error) {
      this.logger.warn(`Could not enqueue automation trigger: ${(error as Error).message}`);
    }
  }
}

function mapMessageType(value: string | undefined): MessageType {
  switch (value) {
    case 'text':
      return 'TEXT';
    case 'image':
      return 'IMAGE';
    case 'document':
      return 'DOCUMENT';
    case 'audio':
      return 'AUDIO';
    case 'video':
      return 'VIDEO';
    case 'sticker':
      return 'STICKER';
    case 'location':
      return 'LOCATION';
    case 'contacts':
      return 'CONTACT';
    case 'button':
      return 'BUTTON';
    case 'interactive':
      return 'INTERACTIVE';
    case 'template':
      return 'TEMPLATE';
    default:
      return 'UNKNOWN';
  }
}

function extractBody(message: Record<string, unknown>, type: MessageType): string | null {
  const text = asString(asRecord(message.text).body);
  if (text) return text;
  if (
    type === 'IMAGE' ||
    type === 'DOCUMENT' ||
    type === 'AUDIO' ||
    type === 'VIDEO' ||
    type === 'STICKER'
  ) {
    const key = (asString(message.type) ?? 'document') as string;
    return asString(asRecord(message[key]).caption) ?? null;
  }
  if (type === 'BUTTON') return asString(asRecord(message.button).text) ?? null;
  if (type === 'INTERACTIVE') {
    const interactive = asRecord(message.interactive);
    return (
      asString(asRecord(interactive.button_reply).title) ??
      asString(asRecord(interactive.list_reply).title) ??
      null
    );
  }
  if (type === 'LOCATION') {
    const location = asRecord(message.location);
    const latitude = asString(location.latitude);
    const longitude = asString(location.longitude);
    return latitude && longitude ? `📍 ${latitude}, ${longitude}` : 'Location';
  }
  if (type === 'CONTACT') {
    const contacts = Array.isArray(message.contacts) ? message.contacts : [];
    const names = contacts
      .map((contact) => asString(asRecord(asRecord(contact).name).formatted_name))
      .filter((name): name is string => Boolean(name));
    return names.length > 0 ? `Contact: ${names.join(', ')}` : 'Contact card';
  }
  return null;
}

function mapStatus(value: string | undefined): MessageStatus | null {
  switch (value) {
    case 'sent':
      return 'SENT';
    case 'delivered':
      return 'DELIVERED';
    case 'read':
      return 'READ';
    case 'failed':
      return 'FAILED';
    default:
      return null;
  }
}
