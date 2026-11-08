import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { AnalyticsRangeQuery } from '@wa-crm/validation';
import type { AnalyticsOverviewDto, DashboardSummaryDto } from '@wa-crm/shared-types';

function rangeFromQuery(query: AnalyticsRangeQuery) {
  const to = query.to ? new Date(query.to) : new Date();
  const from = query.from
    ? new Date(query.from)
    : new Date(to.getTime() - (query.days ?? 30) * 86400000);
  return { from, to };
}

function toIso(d: Date) {
  return d.toISOString();
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(tenantId: string, query: AnalyticsRangeQuery): Promise<DashboardSummaryDto> {
    const { from, to } = rangeFromQuery(query);
    const [
      totalConversations,
      openConversations,
      pendingConversations,
      resolvedConversations,
      unassignedConversations,
      totalContacts,
      newContacts,
      optedInContacts,
      optedOutContacts,
      inboundMessages,
      outboundMessages,
      failedMessages,
      deliveredMessages,
      readMessages,
      campaigns,
      runningCampaigns,
      completedCampaigns,
      campaignSums,
    ] = await this.prisma.$transaction([
      this.prisma.conversation.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.conversation.count({ where: { tenantId, deletedAt: null, status: 'OPEN' } }),
      this.prisma.conversation.count({ where: { tenantId, deletedAt: null, status: 'PENDING' } }),
      this.prisma.conversation.count({ where: { tenantId, deletedAt: null, status: 'RESOLVED' } }),
      this.prisma.conversation.count({
        where: {
          tenantId,
          deletedAt: null,
          assignedToId: null,
          status: { in: ['OPEN', 'PENDING'] },
        },
      }),
      this.prisma.contact.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.contact.count({
        where: { tenantId, deletedAt: null, createdAt: { gte: from, lte: to } },
      }),
      this.prisma.contact.count({
        where: { tenantId, deletedAt: null, consentStatus: 'OPTED_IN' },
      }),
      this.prisma.contact.count({
        where: { tenantId, deletedAt: null, consentStatus: 'OPTED_OUT' },
      }),
      this.prisma.message.count({
        where: { tenantId, direction: 'INBOUND', createdAt: { gte: from, lte: to } },
      }),
      this.prisma.message.count({
        where: { tenantId, direction: 'OUTBOUND', createdAt: { gte: from, lte: to } },
      }),
      this.prisma.message.count({
        where: {
          tenantId,
          direction: 'OUTBOUND',
          status: 'FAILED',
          createdAt: { gte: from, lte: to },
        },
      }),
      this.prisma.message.count({
        where: {
          tenantId,
          direction: 'OUTBOUND',
          status: 'DELIVERED',
          createdAt: { gte: from, lte: to },
        },
      }),
      this.prisma.message.count({
        where: {
          tenantId,
          direction: 'OUTBOUND',
          status: 'READ',
          createdAt: { gte: from, lte: to },
        },
      }),
      this.prisma.campaign.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.campaign.count({ where: { tenantId, deletedAt: null, status: 'RUNNING' } }),
      this.prisma.campaign.count({ where: { tenantId, deletedAt: null, status: 'COMPLETED' } }),
      this.prisma.campaign.aggregate({
        where: { tenantId, deletedAt: null },
        _sum: { sentCount: true, deliveredCount: true, readCount: true, failedCount: true },
      }),
    ]);

    const totalMessages = inboundMessages + outboundMessages;
    const members = await this.prisma.tenantMember.findMany({
      where: { tenantId, status: 'ACTIVE' },
      include: { user: { select: { id: true, name: true } } },
      take: 10,
    });
    const agentPerformance = await Promise.all(
      members.map(async (member) => {
        const [assigned, resolved, messagesSent] = await Promise.all([
          this.prisma.conversation.count({
            where: { tenantId, assignedToId: member.userId, deletedAt: null },
          }),
          this.prisma.conversation.count({
            where: { tenantId, assignedToId: member.userId, status: 'RESOLVED', deletedAt: null },
          }),
          this.prisma.message.count({
            where: {
              tenantId,
              senderId: member.userId,
              direction: 'OUTBOUND',
              createdAt: { gte: from, lte: to },
            },
          }),
        ]);
        return {
          userId: member.userId,
          name: member.user.name,
          assigned,
          resolved,
          messagesSent,
          averageResponseSeconds: null,
        };
      }),
    );

    const days = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86400000));
    const series: Array<{
      date: string;
      inbound: number;
      outbound: number;
      conversations: number;
    }> = [];
    for (let i = 0; i < Math.min(days, 30); i += 1) {
      const day = new Date(from.getTime() + i * 86400000);
      const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
      const end = new Date(start.getTime() + 86400000);
      const [inbound, outbound, conversations] = await this.prisma.$transaction([
        this.prisma.message.count({
          where: { tenantId, direction: 'INBOUND', createdAt: { gte: start, lt: end } },
        }),
        this.prisma.message.count({
          where: { tenantId, direction: 'OUTBOUND', createdAt: { gte: start, lt: end } },
        }),
        this.prisma.conversation.count({
          where: { tenantId, createdAt: { gte: start, lt: end }, deletedAt: null },
        }),
      ]);
      series.push({ date: start.toISOString().slice(0, 10), inbound, outbound, conversations });
    }

    return {
      range: { from: toIso(from), to: toIso(to) },
      conversations: {
        total: totalConversations,
        open: openConversations,
        pending: pendingConversations,
        resolved: resolvedConversations,
        unassigned: unassignedConversations,
      },
      contacts: {
        total: totalContacts,
        newInRange: newContacts,
        optedIn: optedInContacts,
        optedOut: optedOutContacts,
      },
      messages: {
        total: totalMessages,
        inbound: inboundMessages,
        outbound: outboundMessages,
        failed: failedMessages,
        delivered: deliveredMessages,
        read: readMessages,
      },
      responseTime: { averageSeconds: null, medianSeconds: null, sampleSize: 0 },
      campaigns: {
        total: campaigns,
        running: runningCampaigns,
        completed: completedCampaigns,
        sent: campaignSums._sum.sentCount ?? 0,
        delivered: campaignSums._sum.deliveredCount ?? 0,
        read: campaignSums._sum.readCount ?? 0,
        failed: campaignSums._sum.failedCount ?? 0,
      },
      agentPerformance,
      activity: [],
      series,
    };
  }

  async overview(tenantId: string, query: AnalyticsRangeQuery): Promise<AnalyticsOverviewDto> {
    const dashboard = await this.dashboard(tenantId, query);
    const { from, to } = rangeFromQuery(query);
    const campaigns = await this.prisma.campaign.findMany({
      where: { tenantId, deletedAt: null, createdAt: { gte: from, lte: to } },
      take: 10,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        sentCount: true,
        deliveredCount: true,
        readCount: true,
        failedCount: true,
      },
    });
    const campaignOutcomes = campaigns.map((campaign) => ({
      campaignId: campaign.id,
      name: campaign.name,
      sent: campaign.sentCount,
      delivered: campaign.deliveredCount,
      read: campaign.readCount,
      failed: campaign.failedCount,
    }));

    const contactGrowth: Array<{ date: string; total: number; added: number }> = [];
    const totalSoFar = await this.prisma.contact.count({
      where: { tenantId, deletedAt: null, createdAt: { lt: from } },
    });
    let running = totalSoFar;
    const days = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86400000));
    for (let i = 0; i < Math.min(days, 30); i += 1) {
      const day = new Date(from.getTime() + i * 86400000);
      const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
      const end = new Date(start.getTime() + 86400000);
      const added = await this.prisma.contact.count({
        where: { tenantId, deletedAt: null, createdAt: { gte: start, lt: end } },
      });
      running += added;
      contactGrowth.push({ date: start.toISOString().slice(0, 10), total: running, added });
    }

    return {
      ...dashboard,
      campaignOutcomes,
      contactGrowth,
      metricsGuide: [
        {
          key: 'messages',
          label: 'Messages',
          description: 'Inbound and outbound messages in range',
        },
        {
          key: 'responseTime',
          label: 'Response time',
          description: 'First response time for agent replies',
        },
        { key: 'campaigns', label: 'Campaigns', description: 'Campaign delivery and read rates' },
      ],
    };
  }
}
