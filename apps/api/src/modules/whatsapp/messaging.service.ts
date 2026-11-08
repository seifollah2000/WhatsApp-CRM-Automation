import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma, type Message, type Template, type WhatsappAccount } from '@prisma/client';
import {
  SOCKET_EVENTS,
  type MessageDto,
  type MessageNewPayload,
  type MessageStatusPayload,
  type MessageStatus,
  type MessageType,
} from '@wa-crm/shared-types';
import type { MessageSendInput } from '@wa-crm/validation';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { ApiException } from '../../common/errors/api.exception';
import { normalizePhone } from '../../common/utils/phone';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditService } from '../audit/audit.service';
import { WhatsappAccountsService } from './accounts.service';
import { ProviderFactory } from './provider/provider.factory';
import {
  ProviderError,
  type ProviderCredentials,
  type WhatsAppProvider,
} from './provider/whatsapp-provider.interface';
import {
  MESSAGE_INCLUDE,
  previewForMessage,
  toMessageDto,
  type MessageWithRelations,
} from './message.mapper';
import { serviceWindow } from './whatsapp.mapper';
import type { SendMessageJob } from './dispatch.processor';

export interface CampaignMessageInput {
  tenantId: string;
  campaignId: string;
  recipientId: string;
  contactId: string;
  conversationId: string;
  account: WhatsappAccount;
  template: Template;
  variables: Record<string, string>;
}

export type OutboundContent =
  | { kind: 'TEXT'; body: string }
  | {
      kind: 'MEDIA';
      mediaKind: 'IMAGE' | 'DOCUMENT' | 'AUDIO' | 'VIDEO';
      url: string;
      caption?: string;
      filename?: string;
      mimeType?: string;
    }
  | { kind: 'TEMPLATE'; template: Template; variables: Record<string, string> };

@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly accounts: WhatsappAccountsService,
    private readonly providers: ProviderFactory,
    private readonly realtime: RealtimeGateway,
    private readonly audit: AuditService,
  ) {}

  /** Sends a message inside an existing conversation (agent console). */
  async sendInConversation(
    tenantId: string,
    userId: string,
    conversationId: string,
    input: MessageSendInput,
  ): Promise<MessageDto> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId, deletedAt: null },
      include: { contact: true, whatsappAccount: true },
    });
    if (!conversation) throw ApiException.notFound('Conversation not found');

    if (input.internalNote) {
      if (!input.body)
        throw ApiException.validation([{ field: 'body', message: 'Note body is required' }]);
      const note = await this.prisma.message.create({
        data: {
          tenantId,
          conversationId,
          contactId: conversation.contactId,
          whatsappAccountId: conversation.whatsappAccountId,
          direction: 'OUTBOUND',
          type: 'TEXT',
          status: 'SENT',
          body: input.body,
          senderId: userId,
          isInternalNote: true,
          sentAt: new Date(),
          metadata: { internalNote: true },
        },
        include: MESSAGE_INCLUDE,
      });
      const dto = toMessageDto(note);
      this.emitNewMessage(
        tenantId,
        conversationId,
        conversation.contactId,
        dto,
        conversation.unreadCount,
      );
      return dto;
    }

    const request = await this.buildOutbound(tenantId, input);
    const idempotencyKey = input.clientMessageId
      ? `direct:${conversationId}:${input.clientMessageId}`
      : `direct:${randomUUID()}`;

    const existing = await this.prisma.message.findUnique({
      where: { idempotencyKey },
      include: MESSAGE_INCLUDE,
    });
    if (existing) return toMessageDto(existing);

    await this.assertCanSend(
      tenantId,
      conversation.contact.id,
      conversation.lastInboundAt,
      request,
    );

    const message = await this.createOutboundMessage({
      tenantId,
      conversationId,
      contactId: conversation.contactId,
      account: conversation.whatsappAccount,
      senderId: userId,
      request,
      idempotencyKey,
      clientMessageId: input.clientMessageId ?? null,
      campaignId: null,
    });
    await this.enqueueDispatch(message.id);
    return toMessageDto(message);
  }

  /** Used by the campaign engine; creates one queued message per recipient. */
  async sendCampaignMessage(input: CampaignMessageInput): Promise<string> {
    const contact = await this.prisma.contact.findFirst({
      where: { id: input.contactId, tenantId: input.tenantId, deletedAt: null },
    });
    if (!contact) throw ApiException.notFound('Campaign recipient contact not found');

    const request: OutboundContent = {
      kind: 'TEMPLATE',
      template: input.template,
      variables: input.variables,
    };
    await this.assertCanSend(input.tenantId, contact.id, null, request, true);

    const message = await this.createOutboundMessage({
      tenantId: input.tenantId,
      conversationId: input.conversationId,
      contactId: input.contactId,
      account: input.account,
      senderId: null,
      request,
      idempotencyKey: `campaign:${input.campaignId}:${input.recipientId}`,
      clientMessageId: null,
      campaignId: input.campaignId,
    });
    await this.enqueueDispatch(message.id);
    return message.id;
  }

  async sendTest(
    tenantId: string,
    userId: string,
    accountId: string | undefined,
    to: string,
    body: string,
  ): Promise<{ queued: boolean; simulated: boolean; messageId: string }> {
    const account = await this.accounts.resolveAccount(tenantId, accountId);
    const credentials = await this.accounts.requireCredentials(account);
    const provider = this.providers.get(account.provider === 'MOCK' ? 'MOCK' : 'META_CLOUD');
    const result = await provider.sendText(credentials, { to: normalizePhone(to), text: body });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'whatsapp.test_message_sent',
      entityType: 'WhatsappAccount',
      entityId: account.id,
      metadata: { simulated: result.simulated, providerMessageId: result.providerMessageId },
    });
    return {
      queued: false,
      simulated: result.simulated,
      messageId: result.providerMessageId,
    };
  }

  /**
   * Executes a queued outbound message. Called by the BullMQ dispatch worker.
   * Transient provider failures are re-thrown so BullMQ retries with backoff.
   */
  async dispatch(messageId: string): Promise<void> {
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
      include: {
        whatsappAccount: true,
        contact: true,
        attachments: true,
      },
    });
    if (!message) {
      this.logger.warn(`Dispatch requested for missing message ${messageId}`);
      return;
    }
    if (message.isInternalNote) return;
    if (message.status !== 'QUEUED' && message.status !== 'FAILED') return;

    const account = message.whatsappAccount;
    if (account.deletedAt) {
      await this.failMessage(message, 'WHATSAPP_NOT_CONFIGURED', 'WhatsApp account was removed');
      return;
    }

    let credentials: ProviderCredentials;
    try {
      credentials = await this.accounts.requireCredentials(account);
    } catch (error) {
      await this.failMessage(
        message,
        'WHATSAPP_NOT_CONFIGURED',
        error instanceof Error ? error.message : 'Account is not configured',
      );
      return;
    }

    const provider = this.providers.get(account.provider === 'MOCK' ? 'MOCK' : 'META_CLOUD');
    const metadata = message.metadata as Record<string, unknown>;

    try {
      const result = await this.performSend(provider, credentials, message, metadata);
      const now = new Date();
      const updated = await this.prisma.message.update({
        where: { id: message.id },
        data: {
          providerMessageId: result.providerMessageId,
          status: 'SENT',
          sentAt: now,
          simulated: result.simulated,
          errorCode: null,
          errorMessage: null,
          metadata: {
            ...metadata,
            providerResponse: result.raw,
          } as Prisma.InputJsonValue,
        },
        include: MESSAGE_INCLUDE,
      });
      await this.prisma.contact.update({
        where: { id: message.contactId },
        data: { lastContactedAt: now },
      });
      this.emitStatus(message.tenantId, updated, 'SENT');
    } catch (error) {
      const providerError = error instanceof ProviderError ? error : null;
      const code = providerError?.code ?? 'DISPATCH_FAILED';
      const errorMessage = error instanceof Error ? error.message : 'Message dispatch failed';
      await this.failMessage(message, code, errorMessage);
      if (!providerError || providerError.transient) throw error;
    }
  }

  private async performSend(
    provider: WhatsAppProvider,
    credentials: ProviderCredentials,
    message: Prisma.MessageGetPayload<{
      include: { whatsappAccount: true; contact: true; attachments: true };
    }>,
    metadata: Record<string, unknown>,
  ) {
    const to = message.contact.phone;
    if (message.type === 'TEMPLATE') {
      return provider.sendTemplate(credentials, {
        to,
        name: String(metadata.templateName ?? ''),
        language: String(metadata.templateLanguage ?? 'en_US'),
        components: Array.isArray(metadata.templateComponents)
          ? (metadata.templateComponents as unknown[])
          : [],
      });
    }
    if (
      message.type === 'IMAGE' ||
      message.type === 'DOCUMENT' ||
      message.type === 'AUDIO' ||
      message.type === 'VIDEO'
    ) {
      const attachment = message.attachments[0];
      if (!attachment) {
        throw new ProviderError('Message has no attachment', 'ATTACHMENT_MISSING', 400, false);
      }
      const kind = message.type.toLowerCase() as 'image' | 'document' | 'audio' | 'video';
      return provider.sendMedia(credentials, {
        to,
        kind,
        ...(attachment.providerMediaId
          ? { mediaId: attachment.providerMediaId }
          : { link: attachment.url ?? undefined }),
        ...(message.body ? { caption: message.body } : {}),
        ...(attachment.filename ? { filename: attachment.filename } : {}),
      });
    }
    if (!message.body) throw new ProviderError('Message body is empty', 'BODY_MISSING', 400, false);
    return provider.sendText(credentials, { to, text: message.body });
  }

  private async buildOutbound(tenantId: string, input: MessageSendInput): Promise<OutboundContent> {
    if (input.templateId) {
      const template = await this.prisma.template.findFirst({
        where: { id: input.templateId, tenantId, deletedAt: null },
      });
      if (!template) throw ApiException.notFound('Template not found');
      if (template.status !== 'APPROVED' || template.isLocalDraft) {
        throw new ApiException(
          'TEMPLATE_NOT_APPROVED',
          'Only Meta-approved templates can be sent',
          400,
        );
      }
      return { kind: 'TEMPLATE', template, variables: input.templateVariables ?? {} };
    }
    if (input.type !== 'TEXT') {
      if (!input.attachmentUrl) {
        throw ApiException.validation([
          { field: 'attachmentUrl', message: 'An attachment URL is required for media messages' },
        ]);
      }
      return {
        kind: 'MEDIA',
        mediaKind: input.type,
        url: input.attachmentUrl,
        ...(input.body ? { caption: input.body } : {}),
        ...(input.attachmentFilename ? { filename: input.attachmentFilename } : {}),
        ...(input.attachmentMimeType ? { mimeType: input.attachmentMimeType } : {}),
      };
    }
    if (!input.body) {
      throw ApiException.validation([{ field: 'body', message: 'Message body is required' }]);
    }
    return { kind: 'TEXT', body: input.body };
  }

  private async assertCanSend(
    tenantId: string,
    contactId: string,
    lastInboundAt: Date | null,
    content: OutboundContent,
    isCampaign = false,
  ): Promise<void> {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, tenantId, deletedAt: null },
      select: { consentStatus: true, phone: true, archivedAt: true },
    });
    if (!contact) throw ApiException.notFound('Contact not found');
    if (contact.archivedAt) {
      throw ApiException.validation([
        { message: 'This contact is archived and cannot be messaged' },
      ]);
    }

    const suppression = await this.prisma.suppressionEntry.findUnique({
      where: { tenantId_phone: { tenantId, phone: contact.phone } },
      select: { id: true },
    });
    if (contact.consentStatus === 'OPTED_OUT' || suppression) {
      throw new ApiException(
        'CONSENT_REQUIRED',
        'This contact opted out of WhatsApp messages and is on the suppression list',
        409,
      );
    }

    if (content.kind === 'TEMPLATE') {
      if (contact.consentStatus !== 'OPTED_IN') {
        throw new ApiException(
          'CONSENT_REQUIRED',
          'Template messages require recorded opt-in consent for this contact',
          409,
        );
      }
      return;
    }

    if (isCampaign) {
      throw new ApiException(
        'CAMPAIGN_NOT_SENDABLE',
        'Campaigns must use an approved template',
        400,
      );
    }

    const window = serviceWindow(lastInboundAt);
    if (!window.open) {
      throw new ApiException(
        'SERVICE_WINDOW_CLOSED',
        'The 24-hour customer service window is closed. Send an approved template to reopen it.',
        409,
      );
    }
  }

  private async createOutboundMessage(params: {
    tenantId: string;
    conversationId: string;
    contactId: string;
    account: WhatsappAccount;
    senderId: string | null;
    request: OutboundContent;
    idempotencyKey: string;
    clientMessageId: string | null;
    campaignId: string | null;
  }): Promise<MessageWithRelations> {
    const { tenantId, conversationId, contactId, account, request } = params;
    const templateMetadata =
      request.kind === 'TEMPLATE'
        ? {
            templateId: request.template.id,
            templateName: request.template.name,
            templateLanguage: request.template.language,
            templateCategory: request.template.category,
            templateComponents: buildTemplateComponents(request.template, request.variables),
            campaignId: params.campaignId,
          }
        : params.campaignId
          ? { campaignId: params.campaignId }
          : {};

    const type: MessageType =
      request.kind === 'TEXT'
        ? 'TEXT'
        : request.kind === 'TEMPLATE'
          ? 'TEMPLATE'
          : request.mediaKind;
    const body =
      request.kind === 'TEXT'
        ? request.body
        : request.kind === 'MEDIA'
          ? (request.caption ?? null)
          : buildTemplatePreview(request.template);

    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          tenantId,
          conversationId,
          contactId,
          whatsappAccountId: account.id,
          direction: 'OUTBOUND',
          type,
          status: 'QUEUED',
          body,
          senderId: params.senderId,
          clientMessageId: params.clientMessageId,
          idempotencyKey: params.idempotencyKey,
          metadata: templateMetadata as Prisma.InputJsonValue,
          attachments:
            request.kind === 'MEDIA'
              ? {
                  create: {
                    tenantId,
                    kind: request.mediaKind.toLowerCase(),
                    url: request.url,
                    mimeType: request.mimeType ?? null,
                    filename: request.filename ?? null,
                  },
                }
              : undefined,
        },
        include: MESSAGE_INCLUDE,
      });
      await tx.conversation.update({
        where: { id: conversationId },
        data: {
          lastMessageAt: created.createdAt,
          lastMessagePreview: previewForMessage(
            type,
            body,
            request.kind === 'MEDIA' ? request.filename : null,
          ),
        },
      });
      return created;
    });

    this.emitNewMessage(tenantId, conversationId, contactId, toMessageDto(message), null);
    return message;
  }

  private async enqueueDispatch(messageId: string): Promise<void> {
    await this.queue.add<SendMessageJob>(
      QUEUES.MESSAGE_DISPATCH,
      'send',
      { messageId },
      { jobId: `message:${messageId}` },
    );
  }

  private async failMessage(message: Message, code: string, errorMessage: string): Promise<void> {
    const updated = await this.prisma.message.update({
      where: { id: message.id },
      data: {
        status: 'FAILED',
        failedAt: new Date(),
        errorCode: code.slice(0, 120),
        errorMessage: errorMessage.slice(0, 1000),
      },
      include: MESSAGE_INCLUDE,
    });
    this.emitStatus(message.tenantId, updated, 'FAILED');
  }

  private emitNewMessage(
    tenantId: string,
    conversationId: string,
    contactId: string,
    message: MessageDto,
    unreadCount: number | null,
  ): void {
    const payload: MessageNewPayload = {
      message,
      conversationId,
      contactId,
      unreadCount: unreadCount ?? 0,
    };
    this.realtime.emitToConversation(tenantId, conversationId, SOCKET_EVENTS.MESSAGE_NEW, payload);
  }

  private emitStatus(tenantId: string, message: Message, status: MessageStatus): void {
    const payload: MessageStatusPayload = {
      messageId: message.id,
      conversationId: message.conversationId,
      providerMessageId: message.providerMessageId,
      status,
      occurredAt: new Date().toISOString(),
    };
    this.realtime.emitToConversation(
      tenantId,
      message.conversationId,
      SOCKET_EVENTS.MESSAGE_STATUS,
      payload,
    );
  }
}

/**
 * Converts stored template components and a variable mapping into the parameter
 * array expected by the Cloud API. Supports text headers and body parameters.
 */
export function buildTemplateComponents(
  template: Template,
  variables: Record<string, string>,
): unknown[] {
  const components = (template.components ?? []) as Array<{
    type: string;
    format?: string;
    text?: string;
  }>;
  const output: unknown[] = [];
  for (const component of components) {
    const type = component.type.toLowerCase();
    if (type !== 'header' && type !== 'body') continue;
    const placeholders = [...(component.text ?? '').matchAll(/\{\{\s*(\d+)\s*\}\}/g)];
    if (placeholders.length === 0) continue;
    if (type === 'header' && component.format && component.format !== 'TEXT') continue;
    const parameters = placeholders.map((match) => {
      const key = match[1] ?? '';
      const value = variables[key] ?? variables[`${type}_${key}`] ?? '';
      if (!value) {
        throw ApiException.validation([
          { field: `templateVariables.${key}`, message: `Template variable ${key} is required` },
        ]);
      }
      return { type: 'text', text: value };
    });
    output.push({ type, parameters });
  }
  return output;
}

function buildTemplatePreview(template: Template): string {
  const components = (template.components ?? []) as Array<{ type: string; text?: string }>;
  const body = components.find((component) => component.type === 'BODY');
  return body?.text?.slice(0, 300) ?? `Template: ${template.name}`;
}
