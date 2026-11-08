import { Injectable } from '@nestjs/common';
import { Prisma, type Campaign, type CampaignRecipientStatus, type Contact } from '@prisma/client';
import type {
  CampaignAudienceFilter,
  CampaignDto,
  CampaignProgressPayload,
  CampaignRecipientDto,
  Paginated,
} from '@wa-crm/shared-types';
import { SOCKET_EVENTS } from '@wa-crm/shared-types';
import type {
  CampaignCreateInput,
  CampaignListQuery,
  CampaignUpdateInput,
} from '@wa-crm/validation';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { ApiException } from '../../common/errors/api.exception';
import { paginationArgs, paginationMeta } from '../../common/utils/pagination';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { TenantSettingsService } from '../settings/tenant-settings.service';
import { WhatsappAccountsService } from '../whatsapp/accounts.service';
import { MessagingService } from '../whatsapp/messaging.service';
import { ConversationsService } from '../conversations/conversations.service';
import {
  campaignCounters,
  computeStats,
  isTemplateSendable,
  statsFromCounters,
  toCampaignDto,
  toRecipientDto,
  type CampaignWithRelations,
} from './campaign.mapper';

const CAMPAIGN_INCLUDE = {
  template: true,
  createdBy: { select: { id: true, name: true } },
} as const satisfies Prisma.CampaignInclude;

const TERMINAL_RECIPIENT_STATUSES: CampaignRecipientStatus[] = [
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
  'SKIPPED',
  'CANCELLED',
];

const AUTOMATION_FIELD_PREFIX = 'contact.';

@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly accounts: WhatsappAccountsService,
    private readonly messaging: MessagingService,
    private readonly conversations: ConversationsService,
    private readonly settings: TenantSettingsService,
    private readonly realtime: RealtimeGateway,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string, query: CampaignListQuery): Promise<Paginated<CampaignDto>> {
    const where: Prisma.CampaignWhereInput = {
      tenantId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [total, campaigns] = await this.prisma.$transaction([
      this.prisma.campaign.count({ where }),
      this.prisma.campaign.findMany({
        where,
        include: CAMPAIGN_INCLUDE,
        orderBy: { createdAt: 'desc' },
        ...paginationArgs(query),
      }),
    ]);
    return {
      data: campaigns.map((campaign) => toCampaignDto(campaign)),
      meta: paginationMeta(total, query),
    };
  }

  async get(tenantId: string, id: string): Promise<CampaignDto> {
    const campaign = await this.requireCampaign(tenantId, id);
    const recipients = await this.prisma.campaignRecipient.findMany({
      where: { tenantId, campaignId: id },
      select: { status: true },
    });
    return toCampaignDto(campaign, recipients);
  }

  async recipients(
    tenantId: string,
    id: string,
    page: number,
    pageSize: number,
  ): Promise<Paginated<CampaignRecipientDto>> {
    await this.requireCampaign(tenantId, id);
    const where: Prisma.CampaignRecipientWhereInput = { tenantId, campaignId: id };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.campaignRecipient.count({ where }),
      this.prisma.campaignRecipient.findMany({
        where,
        include: { contact: { select: { id: true, name: true, phone: true } } },
        orderBy: { createdAt: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      data: rows.map(toRecipientDto),
      meta: paginationMeta(total, { page, pageSize }),
    };
  }

  async previewAudience(
    tenantId: string,
    filter: CampaignAudienceFilter,
  ): Promise<{ total: number; sample: Array<{ id: string; name: string; phone: string }> }> {
    const where = await this.buildAudienceWhere(tenantId, filter);
    const [total, sample] = await this.prisma.$transaction([
      this.prisma.contact.count({ where }),
      this.prisma.contact.findMany({
        where,
        select: { id: true, name: true, phone: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);
    return { total, sample };
  }

  async create(tenantId: string, userId: string, input: CampaignCreateInput): Promise<CampaignDto> {
    const template = await this.prisma.template.findFirst({
      where: { id: input.templateId, tenantId, deletedAt: null },
    });
    if (!template) throw ApiException.notFound('Template not found');
    if (!isTemplateSendable(template)) {
      throw new ApiException(
        'TEMPLATE_NOT_APPROVED',
        'Only Meta-approved templates can be used in campaigns',
        400,
      );
    }
    const account = await this.accounts.requireAccount(tenantId, input.whatsappAccountId);
    if (account.deletedAt || account.status === 'DISABLED') {
      throw new ApiException(
        'WHATSAPP_NOT_CONFIGURED',
        'The selected WhatsApp account is disabled',
        400,
      );
    }
    const audience = await this.previewAudience(tenantId, input.audienceFilter);
    const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    const status = scheduledAt ? 'SCHEDULED' : 'DRAFT';

    const campaign = await this.prisma.campaign.create({
      data: {
        tenantId,
        name: input.name,
        status,
        templateId: input.templateId,
        whatsappAccountId: input.whatsappAccountId,
        audienceFilter: input.audienceFilter as unknown as Prisma.InputJsonValue,
        variableMapping: input.variableMapping as Prisma.InputJsonValue,
        scheduledAt,
        timezone: input.timezone,
        totalRecipients: audience.total,
        queuedCount: audience.total,
        createdById: userId,
      },
      include: CAMPAIGN_INCLUDE,
    });
    if (scheduledAt && scheduledAt.getTime() > Date.now()) {
      await this.enqueueScheduled(campaign.id, scheduledAt, userId);
    }
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'campaign.created',
      entityType: 'Campaign',
      entityId: campaign.id,
      metadata: { audienceSize: audience.total, scheduledAt: scheduledAt?.toISOString() ?? null },
    });
    return toCampaignDto(campaign);
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    input: CampaignUpdateInput,
  ): Promise<CampaignDto> {
    const campaign = await this.requireCampaign(tenantId, id);
    if (!['DRAFT', 'SCHEDULED', 'PAUSED'].includes(campaign.status)) {
      throw new ApiException(
        'CAMPAIGN_NOT_SENDABLE',
        'Only draft, scheduled or paused campaigns can be edited',
        409,
      );
    }
    if (input.templateId && input.templateId !== campaign.templateId) {
      const template = await this.prisma.template.findFirst({
        where: { id: input.templateId, tenantId, deletedAt: null },
      });
      if (!template || !isTemplateSendable(template)) {
        throw new ApiException('TEMPLATE_NOT_APPROVED', 'Select an approved template', 400);
      }
    }
    if (input.whatsappAccountId) {
      await this.accounts.requireAccount(tenantId, input.whatsappAccountId);
    }

    let scheduledAt: Date | null | undefined;
    if (input.scheduledAt !== undefined) {
      scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    }
    const audienceFilter =
      input.audienceFilter ?? (campaign.audienceFilter as unknown as CampaignAudienceFilter);
    const totalRecipients = await this.prisma.contact.count({
      where: await this.buildAudienceWhere(tenantId, audienceFilter),
    });

    const updated = await this.prisma.campaign.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.templateId !== undefined ? { templateId: input.templateId } : {}),
        ...(input.whatsappAccountId !== undefined
          ? { whatsappAccountId: input.whatsappAccountId }
          : {}),
        ...(input.audienceFilter !== undefined
          ? {
              audienceFilter: input.audienceFilter as unknown as Prisma.InputJsonValue,
              totalRecipients,
              queuedCount: totalRecipients,
            }
          : {}),
        ...(input.variableMapping !== undefined
          ? { variableMapping: input.variableMapping as Prisma.InputJsonValue }
          : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(scheduledAt !== undefined
          ? { scheduledAt, status: scheduledAt ? 'SCHEDULED' : 'DRAFT' }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
      include: CAMPAIGN_INCLUDE,
    });
    if (scheduledAt) await this.enqueueScheduled(id, scheduledAt, userId);
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'campaign.updated',
      entityType: 'Campaign',
      entityId: id,
      metadata: { fields: Object.keys(input) },
    });
    return toCampaignDto(updated);
  }

  async remove(tenantId: string, userId: string, id: string): Promise<void> {
    const campaign = await this.requireCampaign(tenantId, id);
    if (campaign.status === 'RUNNING') {
      throw new ApiException(
        'CAMPAIGN_NOT_SENDABLE',
        'Pause or cancel the campaign before deleting it',
        409,
      );
    }
    await this.prisma.campaign.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'campaign.deleted',
      entityType: 'Campaign',
      entityId: id,
    });
  }

  async start(tenantId: string, userId: string, id: string): Promise<CampaignDto> {
    const campaign = await this.requireCampaign(tenantId, id);
    if (!['DRAFT', 'SCHEDULED', 'PAUSED', 'FAILED'].includes(campaign.status)) {
      throw new ApiException(
        'CAMPAIGN_NOT_SENDABLE',
        `Cannot start a ${campaign.status} campaign`,
        409,
      );
    }
    if (!isTemplateSendable(campaign.template)) {
      throw new ApiException(
        'TEMPLATE_NOT_APPROVED',
        'The campaign template is no longer approved by Meta',
        409,
      );
    }
    const account = await this.accounts.requireAccount(tenantId, campaign.whatsappAccountId);

    const where = await this.buildAudienceWhere(
      tenantId,
      campaign.audienceFilter as unknown as CampaignAudienceFilter,
    );
    const contacts = await this.prisma.contact.findMany({
      where,
      select: { id: true },
      take: 50_000,
    });
    if (contacts.length > 0) {
      await this.prisma.campaignRecipient.createMany({
        data: contacts.map((contact) => ({
          tenantId,
          campaignId: id,
          contactId: contact.id,
        })),
        skipDuplicates: true,
      });
    }

    await this.prisma.campaign.update({
      where: { id },
      data: {
        status: 'RUNNING',
        startedAt: campaign.startedAt ?? new Date(),
        completedAt: null,
        pausedAt: null,
      },
    });
    const stats = await this.refreshStats(id);
    if (stats.total === 0) {
      await this.completeCampaign(id);
      return this.get(tenantId, id);
    }

    await this.enqueueQueuedRecipients(id);
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'campaign.started',
      entityType: 'Campaign',
      entityId: id,
      metadata: { recipients: stats.total, accountId: account.id },
    });
    return this.get(tenantId, id);
  }

  async pause(tenantId: string, userId: string, id: string): Promise<CampaignDto> {
    const campaign = await this.requireCampaign(tenantId, id);
    if (campaign.status !== 'RUNNING' && campaign.status !== 'SCHEDULED') {
      throw new ApiException(
        'CAMPAIGN_NOT_SENDABLE',
        'Only running or scheduled campaigns can be paused',
        409,
      );
    }
    await this.prisma.campaign.update({
      where: { id },
      data: { status: 'PAUSED', pausedAt: new Date() },
    });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'campaign.paused',
      entityType: 'Campaign',
      entityId: id,
    });
    return this.get(tenantId, id);
  }

  async resume(tenantId: string, userId: string, id: string): Promise<CampaignDto> {
    const campaign = await this.requireCampaign(tenantId, id);
    if (campaign.status !== 'PAUSED') {
      throw new ApiException('CAMPAIGN_NOT_SENDABLE', 'Only paused campaigns can be resumed', 409);
    }
    await this.prisma.campaign.update({
      where: { id },
      data: { status: 'RUNNING', pausedAt: null },
    });
    await this.enqueueQueuedRecipients(id);
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'campaign.resumed',
      entityType: 'Campaign',
      entityId: id,
    });
    return this.get(tenantId, id);
  }

  async cancel(tenantId: string, userId: string, id: string): Promise<CampaignDto> {
    const campaign = await this.requireCampaign(tenantId, id);
    if (['COMPLETED', 'CANCELLED'].includes(campaign.status)) {
      return this.get(tenantId, id);
    }
    await this.prisma.$transaction([
      this.prisma.campaignRecipient.updateMany({
        where: { tenantId, campaignId: id, status: { in: ['QUEUED', 'SENDING'] } },
        data: { status: 'CANCELLED', processedAt: new Date() },
      }),
      this.prisma.campaign.update({
        where: { id },
        data: { status: 'CANCELLED', completedAt: new Date() },
      }),
    ]);
    await this.refreshStats(id);
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'campaign.cancelled',
      entityType: 'Campaign',
      entityId: id,
    });
    return this.get(tenantId, id);
  }

  /** Scheduled-queue handler. */
  async processSchedule(campaignId: string, userId?: string): Promise<void> {
    const campaign = await this.prisma.campaign.findUnique({ where: { id: campaignId } });
    if (!campaign || campaign.deletedAt || campaign.status !== 'SCHEDULED') return;
    if (campaign.scheduledAt && campaign.scheduledAt.getTime() > Date.now() + 60_000) {
      await this.enqueueScheduled(
        campaign.id,
        campaign.scheduledAt,
        userId ?? campaign.createdById ?? campaign.tenantId,
      );
      return;
    }
    await this.start(
      campaign.tenantId,
      userId ?? campaign.createdById ?? campaign.tenantId,
      campaign.id,
    );
  }

  /** Campaign-send-queue handler; sends a single recipient. */
  async sendRecipient(recipientId: string): Promise<void> {
    const recipient = await this.prisma.campaignRecipient.findUnique({
      where: { id: recipientId },
      include: {
        contact: true,
        campaign: { include: { template: true, whatsappAccount: true } },
      },
    });
    if (!recipient) return;
    if (recipient.status !== 'QUEUED') return;
    const campaign = recipient.campaign;
    if (campaign.deletedAt || campaign.status !== 'RUNNING') return;
    if (!isTemplateSendable(campaign.template)) {
      await this.markRecipient(
        recipient.id,
        'SKIPPED',
        'TEMPLATE_NOT_APPROVED',
        'Template is not approved',
      );
      await this.afterRecipient(campaign.id);
      return;
    }

    await this.prisma.campaignRecipient.update({
      where: { id: recipientId },
      data: { status: 'SENDING' },
    });

    try {
      const conversation = await this.conversations.ensureConversation(
        campaign.tenantId,
        recipient.contactId,
        campaign.whatsappAccount,
      );
      const variables = this.resolveVariables(
        recipient.contact,
        campaign.variableMapping as unknown as Record<string, string>,
      );
      const messageId = await this.messaging.sendCampaignMessage({
        tenantId: campaign.tenantId,
        campaignId: campaign.id,
        recipientId: recipient.id,
        contactId: recipient.contactId,
        conversationId: conversation.id,
        account: campaign.whatsappAccount,
        template: campaign.template,
        variables,
      });
      await this.prisma.campaignRecipient.update({
        where: { id: recipient.id },
        data: { messageId, processedAt: new Date(), errorCode: null, errorMessage: null },
      });
    } catch (error) {
      const code = error instanceof ApiException ? error.code : 'SEND_FAILED';
      const message = error instanceof Error ? error.message : 'Campaign send failed';
      const status =
        code === 'CONSENT_REQUIRED' || code === 'SERVICE_WINDOW_CLOSED' ? 'SKIPPED' : 'FAILED';
      await this.markRecipient(recipient.id, status, code, message);
    }
    await this.afterRecipient(campaign.id);
  }

  private async enqueueQueuedRecipients(campaignId: string): Promise<void> {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { tenantId: true, startedAt: true },
    });
    if (!campaign) return;
    const settings = await this.settings.get(campaign.tenantId);
    const perMinute = Math.max(1, settings.messagesPerMinute);
    const intervalMs = Math.ceil(60_000 / perMinute);
    const recipients = await this.prisma.campaignRecipient.findMany({
      where: { campaignId, status: 'QUEUED' },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 50_000,
    });
    const stamp = Date.now();
    for (const [index, recipient] of recipients.entries()) {
      await this.queue.add(
        QUEUES.CAMPAIGN_SEND,
        'send',
        { recipientId: recipient.id },
        {
          jobId: `campaign:${campaignId}:${recipient.id}:${stamp}`,
          delayMs: index * intervalMs,
          attempts: 3,
          backoffMs: 5000,
        },
      );
    }
  }

  private async enqueueScheduled(
    campaignId: string,
    scheduledAt: Date,
    userId: string,
  ): Promise<void> {
    const delayMs = Math.max(0, scheduledAt.getTime() - Date.now());
    await this.queue.add(
      QUEUES.CAMPAIGN_SCHEDULE,
      'start',
      { campaignId, userId },
      {
        jobId: `campaign-schedule:${campaignId}:${scheduledAt.getTime()}`,
        delayMs,
        attempts: 3,
        backoffMs: 10_000,
      },
    );
  }

  private async afterRecipient(campaignId: string): Promise<void> {
    const stats = await this.refreshStats(campaignId);
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { status: true, tenantId: true },
    });
    if (!campaign) return;
    const payload: CampaignProgressPayload = {
      campaignId,
      status: campaign.status,
      counts: stats as unknown as Record<string, number>,
    };
    this.realtime.emitToTenant(campaign.tenantId, SOCKET_EVENTS.CAMPAIGN_PROGRESS, payload);

    if (campaign.status === 'RUNNING' && stats.total > 0) {
      const remaining = await this.prisma.campaignRecipient.count({
        where: { campaignId, status: { notIn: TERMINAL_RECIPIENT_STATUSES } },
      });
      if (remaining === 0) await this.completeCampaign(campaignId);
    }
  }

  private async completeCampaign(campaignId: string): Promise<void> {
    const campaign = await this.prisma.campaign.update({
      where: { id: campaignId },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
    this.realtime.emitToTenant(campaign.tenantId, SOCKET_EVENTS.CAMPAIGN_PROGRESS, {
      campaignId,
      status: 'COMPLETED',
      counts: statsFromCounters(campaign) as unknown as Record<string, number>,
    } satisfies CampaignProgressPayload);
  }

  private async refreshStats(campaignId: string) {
    const rows = await this.prisma.campaignRecipient.findMany({
      where: { campaignId },
      select: { status: true },
    });
    const stats = computeStats(rows);
    await this.prisma.campaign.update({
      where: { id: campaignId },
      data: campaignCounters(stats),
    });
    return stats;
  }

  private async markRecipient(
    id: string,
    status: 'SKIPPED' | 'FAILED',
    code: string,
    message: string,
  ): Promise<void> {
    await this.prisma.campaignRecipient.update({
      where: { id },
      data: {
        status,
        errorCode: code.slice(0, 120),
        errorMessage: message.slice(0, 1000),
        processedAt: new Date(),
      },
    });
  }

  private resolveVariables(
    contact: Contact,
    mapping: Record<string, string>,
  ): Record<string, string> {
    const values: Record<string, string> = {};
    const custom = (contact.customFields ?? {}) as Record<string, unknown>;
    for (const [key, expression] of Object.entries(mapping)) {
      if (expression.startsWith('literal:')) {
        values[key] = expression.slice('literal:'.length);
        continue;
      }
      const field = expression.startsWith(AUTOMATION_FIELD_PREFIX)
        ? expression.slice(AUTOMATION_FIELD_PREFIX.length)
        : expression;
      switch (field) {
        case 'name':
          values[key] = contact.name;
          break;
        case 'phone':
          values[key] = contact.phone;
          break;
        case 'email':
          values[key] = contact.email ?? '';
          break;
        case 'company':
          values[key] = contact.company ?? '';
          break;
        default: {
          const customKey = field.startsWith('custom.') ? field.slice('custom.'.length) : field;
          const customValue = custom[customKey];
          values[key] =
            customValue === undefined || customValue === null ? '' : String(customValue);
          break;
        }
      }
    }
    return values;
  }

  private async buildAudienceWhere(
    tenantId: string,
    filter: CampaignAudienceFilter,
  ): Promise<Prisma.ContactWhereInput> {
    const suppressed = await this.prisma.suppressionEntry.findMany({
      where: { tenantId },
      select: { phone: true },
    });
    const tagFilters = filter.tags ?? [];
    const excludeTagIds = filter.excludeTagIds ?? [];
    return {
      tenantId,
      deletedAt: null,
      archivedAt: null,
      consentStatus: filter.consentStatus ?? 'OPTED_IN',
      ...(suppressed.length > 0
        ? { phone: { notIn: suppressed.map((entry) => entry.phone) } }
        : {}),
      ...(filter.search
        ? {
            OR: [
              { name: { contains: filter.search, mode: 'insensitive' } },
              { phone: { contains: filter.search } },
              { email: { contains: filter.search, mode: 'insensitive' } },
              { company: { contains: filter.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(tagFilters.length > 0
        ? {
            tags: {
              some: {
                tag: {
                  OR: tagFilters.flatMap((tag) => [{ id: tag }, { name: tag }]),
                },
              },
            },
          }
        : {}),
      ...(excludeTagIds.length > 0
        ? { NOT: { tags: { some: { tagId: { in: excludeTagIds } } } } }
        : {}),
      ...(filter.source ? { source: filter.source } : {}),
      ...(filter.createdAfter || filter.createdBefore
        ? {
            createdAt: {
              ...(filter.createdAfter ? { gte: new Date(filter.createdAfter) } : {}),
              ...(filter.createdBefore ? { lte: new Date(filter.createdBefore) } : {}),
            },
          }
        : {}),
    };
  }

  private async requireCampaign(tenantId: string, id: string): Promise<CampaignWithRelations> {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: CAMPAIGN_INCLUDE,
    });
    if (!campaign) throw ApiException.notFound('Campaign not found');
    return campaign;
  }

  async requireCampaignRecord(tenantId: string, id: string): Promise<Campaign> {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!campaign) throw ApiException.notFound('Campaign not found');
    return campaign;
  }
}
