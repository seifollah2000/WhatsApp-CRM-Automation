import { Prisma, type Campaign, type Template } from '@prisma/client';
import type {
  CampaignAudienceFilter,
  CampaignDto,
  CampaignRecipientDto,
  CampaignStats,
} from '@wa-crm/shared-types';

export type CampaignWithRelations = Prisma.CampaignGetPayload<{
  include: {
    template: true;
    createdBy: { select: { id: true; name: true } };
  };
}>;

export function computeStats(recipients: Array<{ status: string }>): CampaignStats {
  const stats: CampaignStats = {
    total: recipients.length,
    queued: 0,
    sending: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    skipped: 0,
    cancelled: 0,
  };
  for (const recipient of recipients) {
    switch (recipient.status) {
      case 'QUEUED':
        stats.queued += 1;
        break;
      case 'SENDING':
        stats.sending += 1;
        break;
      case 'SENT':
        stats.sent += 1;
        break;
      case 'DELIVERED':
        stats.delivered += 1;
        break;
      case 'READ':
        stats.read += 1;
        break;
      case 'FAILED':
        stats.failed += 1;
        break;
      case 'SKIPPED':
        stats.skipped += 1;
        break;
      case 'CANCELLED':
        stats.cancelled += 1;
        break;
      default:
        break;
    }
  }
  return stats;
}

export function toCampaignDto(
  campaign: CampaignWithRelations,
  recipients?: Array<{ status: string }>,
): CampaignDto {
  const stats = recipients ? computeStats(recipients) : statsFromCounters(campaign);
  return {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    templateId: campaign.templateId,
    template: {
      id: campaign.template.id,
      name: campaign.template.name,
      language: campaign.template.language,
      status: campaign.template.status,
    },
    whatsappAccountId: campaign.whatsappAccountId,
    audienceFilter: campaign.audienceFilter as unknown as CampaignAudienceFilter,
    variableMapping: campaign.variableMapping as unknown as Record<string, string>,
    scheduledAt: campaign.scheduledAt?.toISOString() ?? null,
    timezone: campaign.timezone,
    stats,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
    startedAt: campaign.startedAt?.toISOString() ?? null,
    completedAt: campaign.completedAt?.toISOString() ?? null,
    createdBy: campaign.createdBy,
  };
}

export function toRecipientDto(
  recipient: Prisma.CampaignRecipientGetPayload<{
    include: { contact: { select: { id: true; name: true; phone: true } } };
  }>,
): CampaignRecipientDto {
  return {
    id: recipient.id,
    contact: recipient.contact,
    status: recipient.status,
    errorCode: recipient.errorCode,
    errorMessage: recipient.errorMessage,
    messageId: recipient.messageId,
    processedAt: recipient.processedAt?.toISOString() ?? null,
  };
}

export function isTemplateSendable(template: Template): boolean {
  return template.status === 'APPROVED' && !template.isLocalDraft && template.deletedAt === null;
}

/** Campaign counters are refreshed from recipient rows on every state change. */
export function statsFromCounters(campaign: Campaign): CampaignStats {
  return {
    total: campaign.totalRecipients,
    queued: campaign.queuedCount,
    sending: 0,
    sent: campaign.sentCount,
    delivered: campaign.deliveredCount,
    read: campaign.readCount,
    failed: campaign.failedCount,
    skipped: campaign.skippedCount,
    cancelled: campaign.cancelledCount,
  };
}

export function campaignCounters(stats: CampaignStats): Prisma.CampaignUpdateInput {
  return {
    totalRecipients: stats.total,
    queuedCount: stats.queued,
    sentCount: stats.sent,
    deliveredCount: stats.delivered,
    readCount: stats.read,
    failedCount: stats.failed,
    skippedCount: stats.skipped,
    cancelledCount: stats.cancelled,
  };
}

export type CampaignRecord = Campaign;
