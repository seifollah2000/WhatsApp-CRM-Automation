import type { MessageDto, NotificationDto } from './api';
import type { CampaignStatus, MessageStatus } from './enums';

/** Socket.IO event names shared between server and browser client. */
export const SOCKET_EVENTS = {
  MESSAGE_NEW: 'message:new',
  MESSAGE_STATUS: 'message:status',
  CONVERSATION_UPDATED: 'conversation:updated',
  CONVERSATION_ASSIGNED: 'conversation:assigned',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  CAMPAIGN_PROGRESS: 'campaign:progress',
  NOTIFICATION_NEW: 'notification:new',
  PRESENCE_UPDATED: 'presence:updated',
} as const;

export type SocketEvent = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

export interface MessageNewPayload {
  message: MessageDto;
  conversationId: string;
  contactId: string;
  unreadCount: number;
}

export interface MessageStatusPayload {
  messageId: string;
  conversationId: string;
  providerMessageId: string | null;
  status: MessageStatus;
  occurredAt: string;
}

export interface ConversationUpdatedPayload {
  conversationId: string;
  changes: {
    status?: string;
    priority?: string;
    assigneeId?: string | null;
    unreadCount?: number;
    lastMessageAt?: string | null;
    lastMessagePreview?: string | null;
    labels?: Array<{ id: string; name: string; color: string }>;
  };
}

export interface ConversationAssignedPayload {
  conversationId: string;
  assignee: { id: string; name: string; avatarUrl: string | null } | null;
  assignedBy: { id: string; name: string } | null;
}

export interface TypingPayload {
  conversationId: string;
  userId: string;
  name: string;
}

export interface CampaignProgressPayload {
  campaignId: string;
  status: CampaignStatus;
  counts: Record<string, number>;
}

export interface NotificationNewPayload {
  notification: NotificationDto;
}

export interface SocketAuthPayload {
  token: string;
  tenantId: string;
}

export interface SocketErrorPayload {
  code: string;
  message: string;
}
