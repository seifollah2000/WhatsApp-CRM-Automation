import { Prisma } from '@prisma/client';
import type { ContactDto, ConversationSummaryDto, MessageDto } from '@wa-crm/shared-types';
import { toContactDto } from '../contacts/contact.mapper';
import { toMessageDto } from '../whatsapp/message.mapper';

export const CONVERSATION_INCLUDE = {
  contact: { include: { tags: { include: { tag: true } } } },
  assignedTo: { select: { id: true, name: true, avatarUrl: true } },
  labels: { include: { tag: true } },
} as const satisfies Prisma.ConversationInclude;

export type ConversationWithRelations = Prisma.ConversationGetPayload<{
  include: typeof CONVERSATION_INCLUDE;
}>;

export function toConversationSummary(
  conversation: ConversationWithRelations,
): ConversationSummaryDto {
  return {
    id: conversation.id,
    status: conversation.status,
    priority: conversation.priority,
    unreadCount: conversation.unreadCount,
    subject: conversation.subject,
    lastMessagePreview: conversation.lastMessagePreview,
    lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
    lastInboundAt: conversation.lastInboundAt?.toISOString() ?? null,
    createdAt: conversation.createdAt.toISOString(),
    contact: {
      id: conversation.contact.id,
      name: conversation.contact.name,
      phone: conversation.contact.phone,
      avatarUrl: null,
      tags: conversation.contact.tags.map((entry) => ({
        id: entry.tag.id,
        name: entry.tag.name,
        color: entry.tag.color,
      })),
    },
    assignee: conversation.assignedTo,
    labels: conversation.labels.map((entry) => ({
      id: entry.tag.id,
      name: entry.tag.name,
      color: entry.tag.color,
    })),
    whatsappAccountId: conversation.whatsappAccountId,
  };
}

export function toConversationContact(conversation: ConversationWithRelations): ContactDto {
  return toContactDto(conversation.contact);
}

export function toMessageList(messages: Array<Parameters<typeof toMessageDto>[0]>): MessageDto[] {
  return messages.map((message) => toMessageDto(message));
}
