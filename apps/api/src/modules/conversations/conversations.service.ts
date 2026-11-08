import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma, type Conversation, type WhatsappAccount } from '@prisma/client';
import type {
  ConversationDetailDto,
  ConversationSummaryDto,
  MessageDto,
  Paginated,
} from '@wa-crm/shared-types';
import type {
  ConversationListQuery,
  ConversationMessagesQuery,
  ConversationUpdateInput,
  MessageSendInput,
} from '@wa-crm/validation';
import {
  SOCKET_EVENTS,
  type ConversationAssignedPayload,
  type ConversationUpdatedPayload,
  type NotificationNewPayload,
} from '@wa-crm/shared-types';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { StorageService } from '../../infrastructure/storage/storage.service';
import { env } from '../../config/env';
import { ApiException } from '../../common/errors/api.exception';
import { paginationArgs, paginationMeta } from '../../common/utils/pagination';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { MessagingService } from '../whatsapp/messaging.service';
import { MESSAGE_INCLUDE, toMessageDto } from '../whatsapp/message.mapper';
import { serviceWindow } from '../whatsapp/whatsapp.mapper';
import {
  CONVERSATION_INCLUDE,
  toConversationContact,
  toConversationSummary,
  type ConversationWithRelations,
} from './conversation.mapper';

export interface UploadedMediaFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

@Injectable()
export class ConversationsService {
  private readonly logger = new Logger(ConversationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
    private readonly storage: StorageService,
    private readonly realtime: RealtimeGateway,
    private readonly audit: AuditService,
  ) {}

  async list(
    tenantId: string,
    userId: string,
    query: ConversationListQuery,
  ): Promise<Paginated<ConversationSummaryDto>> {
    const where: Prisma.ConversationWhereInput = {
      tenantId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.assigneeId ? { assignedToId: query.assigneeId } : {}),
      ...(query.unassigned === 'true' ? { assignedToId: null } : {}),
      ...(query.mine === 'true' ? { assignedToId: userId } : {}),
      ...(query.tag
        ? { labels: { some: { tag: { OR: [{ id: query.tag }, { name: query.tag }] } } } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { lastMessagePreview: { contains: query.search, mode: 'insensitive' } },
              { contact: { name: { contains: query.search, mode: 'insensitive' } } },
              { contact: { phone: { contains: query.search } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.ConversationOrderByWithRelationInput[] =
      query.sort === 'oldest'
        ? [{ lastMessageAt: 'asc' }, { createdAt: 'asc' }]
        : query.sort === 'unread'
          ? [{ unreadCount: 'desc' }, { lastMessageAt: 'desc' }]
          : [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }];

    const [total, conversations] = await this.prisma.$transaction([
      this.prisma.conversation.count({ where }),
      this.prisma.conversation.findMany({
        where,
        include: CONVERSATION_INCLUDE,
        orderBy,
        ...paginationArgs(query),
      }),
    ]);
    return {
      data: conversations.map((conversation) => toConversationSummary(conversation)),
      meta: paginationMeta(total, query),
    };
  }

  async get(tenantId: string, id: string): Promise<ConversationDetailDto> {
    const conversation = await this.requireConversation(tenantId, id);
    const [messages, notes] = await this.prisma.$transaction([
      this.prisma.message.findMany({
        where: { tenantId, conversationId: id, isInternalNote: false },
        include: MESSAGE_INCLUDE,
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.message.findMany({
        where: { tenantId, conversationId: id, isInternalNote: true },
        include: MESSAGE_INCLUDE,
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    const window = serviceWindow(conversation.lastInboundAt);
    return {
      ...toConversationSummary(conversation),
      contactDetail: toConversationContact(conversation),
      messages: messages.reverse().map((message) => toMessageDto(message)),
      notes: notes.map((note) => ({
        id: note.id,
        body: note.body ?? '',
        author: note.sender ? { id: note.sender.id, name: note.sender.name } : null,
        createdAt: note.createdAt.toISOString(),
      })),
      serviceWindow: {
        open: window.open,
        expiresAt: window.expiresAt?.toISOString() ?? null,
        remainingSeconds: window.remainingSeconds,
      },
    };
  }

  async listMessages(
    tenantId: string,
    id: string,
    query: ConversationMessagesQuery,
  ): Promise<MessageDto[]> {
    await this.requireConversation(tenantId, id);
    const before = query.before ? new Date(query.before) : null;
    if (query.before && Number.isNaN(before?.getTime())) {
      throw ApiException.validation([{ field: 'before', message: 'Invalid cursor timestamp' }]);
    }
    const messages = await this.prisma.message.findMany({
      where: {
        tenantId,
        conversationId: id,
        isInternalNote: false,
        ...(before ? { createdAt: { lt: before } } : {}),
      },
      include: MESSAGE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
    });
    return messages.reverse().map((message) => toMessageDto(message));
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    input: ConversationUpdateInput,
  ): Promise<ConversationSummaryDto> {
    const existing = await this.requireConversation(tenantId, id);
    const changes: ConversationUpdatedPayload['changes'] = {};

    let assignee: { id: string; name: string; avatarUrl: string | null } | null = null;
    if (input.assigneeId !== undefined) {
      const nextId = input.assigneeId === '' ? null : input.assigneeId;
      if (nextId) {
        const membership = await this.prisma.tenantMember.findFirst({
          where: {
            tenantId,
            userId: nextId,
            status: 'ACTIVE',
            user: { status: 'ACTIVE', deletedAt: null },
          },
          include: { user: { select: { id: true, name: true, avatarUrl: true } } },
        });
        if (!membership)
          throw ApiException.validation([
            { field: 'assigneeId', message: 'Assignee is not an active team member' },
          ]);
        assignee = membership.user;
      }
      changes.assigneeId = nextId;
    }

    const labelIds = input.labelIds ? [...new Set(input.labelIds)] : undefined;
    if (labelIds) {
      const tags = await this.prisma.tag.findMany({
        where: { tenantId, id: { in: labelIds } },
        select: { id: true },
      });
      if (tags.length !== labelIds.length) {
        throw ApiException.validation([
          { field: 'labelIds', message: 'One or more labels do not belong to this workspace' },
        ]);
      }
    }

    if (input.status !== undefined) changes.status = input.status;
    if (input.priority !== undefined) changes.priority = input.priority;

    const updated = await this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.update({
        where: { id },
        data: {
          ...(input.status !== undefined
            ? {
                status: input.status,
                ...(input.status === 'RESOLVED' ? { closedAt: new Date() } : { closedAt: null }),
              }
            : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.assigneeId !== undefined
            ? {
                assignedToId: input.assigneeId === '' ? null : input.assigneeId,
                assignedById: input.assigneeId === '' ? null : userId,
              }
            : {}),
          ...(labelIds
            ? {
                labels: {
                  deleteMany: {},
                  create: labelIds.map((tagId) => ({ tenantId, tagId })),
                },
              }
            : {}),
        },
        include: CONVERSATION_INCLUDE,
      });
      return conversation;
    });

    if (labelIds) {
      changes.labels = updated.labels.map((entry) => ({
        id: entry.tag.id,
        name: entry.tag.name,
        color: entry.tag.color,
      }));
    }
    this.realtime.emitToConversation(tenantId, id, SOCKET_EVENTS.CONVERSATION_UPDATED, {
      conversationId: id,
      changes,
    } satisfies ConversationUpdatedPayload);

    if (input.assigneeId !== undefined) {
      const assignedPayload: ConversationAssignedPayload = {
        conversationId: id,
        assignee,
        assignedBy: { id: userId, name: await this.userName(userId) },
      };
      this.realtime.emitToConversation(
        tenantId,
        id,
        SOCKET_EVENTS.CONVERSATION_ASSIGNED,
        assignedPayload,
      );
      if (assignee && assignee.id !== userId) {
        await this.notifyAssignment(tenantId, assignee.id, id, existing.contact.name);
      }
    }

    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'conversation.updated',
      entityType: 'Conversation',
      entityId: id,
      metadata: { fields: Object.keys(input) },
    });
    return toConversationSummary(updated);
  }

  async autoAssign(tenantId: string, userId: string, id: string): Promise<ConversationSummaryDto> {
    const agentId = await this.pickAgent(tenantId);
    if (!agentId) {
      throw ApiException.validation([{ message: 'No active agents are available for assignment' }]);
    }
    return this.update(tenantId, userId, id, { assigneeId: agentId });
  }

  async markRead(tenantId: string, id: string): Promise<{ success: true }> {
    await this.requireConversation(tenantId, id);
    await this.prisma.conversation.update({ where: { id }, data: { unreadCount: 0 } });
    this.realtime.emitToConversation(tenantId, id, SOCKET_EVENTS.CONVERSATION_UPDATED, {
      conversationId: id,
      changes: { unreadCount: 0 },
    } satisfies ConversationUpdatedPayload);
    return { success: true };
  }

  async sendMessage(
    tenantId: string,
    userId: string,
    id: string,
    input: MessageSendInput,
  ): Promise<MessageDto> {
    await this.requireConversation(tenantId, id);
    return this.messaging.sendInConversation(tenantId, userId, id, input);
  }

  async addNote(tenantId: string, userId: string, id: string, body: string): Promise<MessageDto> {
    return this.messaging.sendInConversation(tenantId, userId, id, {
      type: 'TEXT',
      body,
      internalNote: true,
    });
  }

  async sendMediaUpload(
    tenantId: string,
    userId: string,
    id: string,
    file: UploadedMediaFile,
    caption?: string,
    clientMessageId?: string,
  ): Promise<MessageDto> {
    const conversation = await this.requireConversation(tenantId, id);
    const kind = mediaKindFor(file.mimetype);
    if (!kind) {
      throw new ApiException(
        'UNSUPPORTED_MEDIA_TYPE',
        'Supported attachments are images, PDF/documents, audio and video',
        415,
      );
    }
    const maxBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new ApiException(
        'PAYLOAD_TOO_LARGE',
        `Maximum upload size is ${env.MAX_UPLOAD_MB} MB`,
        413,
      );
    }
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    const stored = await this.storage.put(
      `${conversation.whatsappAccountId}/${randomUUID()}-${safeName}`,
      file.buffer,
      file.mimetype,
    );
    return this.messaging.sendInConversation(tenantId, userId, id, {
      type: kind,
      body: caption,
      attachmentUrl: stored.url,
      attachmentMimeType: file.mimetype,
      attachmentFilename: safeName,
      ...(clientMessageId ? { clientMessageId } : {}),
    });
  }

  /** Creates (or finds) the conversation used when a campaign messages a contact. */
  async ensureConversation(
    tenantId: string,
    contactId: string,
    account: WhatsappAccount,
  ): Promise<Conversation> {
    return this.prisma.conversation.upsert({
      where: {
        tenantId_contactId_whatsappAccountId: {
          tenantId,
          contactId,
          whatsappAccountId: account.id,
        },
      },
      create: {
        tenantId,
        contactId,
        whatsappAccountId: account.id,
        status: 'OPEN',
      },
      update: {},
    });
  }

  async requireConversation(tenantId: string, id: string): Promise<ConversationWithRelations> {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: CONVERSATION_INCLUDE,
    });
    if (!conversation) throw ApiException.notFound('Conversation not found');
    return conversation;
  }

  private async pickAgent(tenantId: string): Promise<string | null> {
    const members = await this.prisma.tenantMember.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
        role: { in: ['AGENT', 'SUPERVISOR', 'ADMIN', 'OWNER'] },
        user: { status: 'ACTIVE', deletedAt: null },
      },
      select: {
        userId: true,
        availability: true,
        maxConcurrentConversations: true,
        user: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (members.length === 0) return null;

    const counts = await this.prisma.conversation.groupBy({
      by: ['assignedToId'],
      where: {
        tenantId,
        assignedToId: { in: members.map((member) => member.userId) },
        status: { not: 'RESOLVED' },
      },
      _count: { _all: true },
    });
    const countByUser = new Map(counts.map((row) => [row.assignedToId, row._count._all]));
    const eligible = members
      .filter((member) => (countByUser.get(member.userId) ?? 0) < member.maxConcurrentConversations)
      .sort((a, b) => {
        const availabilityRank = (value: string): number =>
          value === 'ONLINE' ? 0 : value === 'AWAY' ? 1 : 2;
        const availability = availabilityRank(a.availability) - availabilityRank(b.availability);
        if (availability !== 0) return availability;
        return (countByUser.get(a.userId) ?? 0) - (countByUser.get(b.userId) ?? 0);
      });
    return eligible[0]?.userId ?? null;
  }

  private async notifyAssignment(
    tenantId: string,
    userId: string,
    conversationId: string,
    contactName: string,
  ): Promise<void> {
    try {
      const notification = await this.prisma.notification.create({
        data: {
          tenantId,
          userId,
          type: 'CONVERSATION_ASSIGNED',
          title: `Conversation assigned: ${contactName}`,
          body: 'Open your inbox to reply.',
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
      this.realtime.emitToUser(tenantId, userId, SOCKET_EVENTS.NOTIFICATION_NEW, payload);
    } catch (error) {
      this.logger.warn(`Assignment notification failed: ${(error as Error).message}`);
    }
  }

  private async userName(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    return user?.name ?? 'Team member';
  }
}

function mediaKindFor(mimeType: string): 'IMAGE' | 'DOCUMENT' | 'AUDIO' | 'VIDEO' | null {
  if (mimeType.startsWith('image/')) return 'IMAGE';
  if (mimeType.startsWith('audio/')) return 'AUDIO';
  if (mimeType.startsWith('video/')) return 'VIDEO';
  if (
    mimeType === 'application/pdf' ||
    mimeType.startsWith('application/vnd.') ||
    mimeType.startsWith('application/msword') ||
    mimeType.startsWith('text/plain') ||
    mimeType === 'application/zip'
  ) {
    return 'DOCUMENT';
  }
  return null;
}
