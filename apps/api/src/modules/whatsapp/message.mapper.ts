import { Prisma } from '@prisma/client';
import type { MessageDto } from '@wa-crm/shared-types';

export type MessageWithRelations = Prisma.MessageGetPayload<{
  include: {
    attachments: true;
    sender: { select: { id: true; name: true } };
  };
}>;

export function toMessageDto(message: MessageWithRelations): MessageDto {
  return {
    id: message.id,
    conversationId: message.conversationId,
    direction: message.direction,
    type: message.type,
    status: message.status,
    body: message.body,
    providerMessageId: message.providerMessageId,
    clientMessageId: message.clientMessageId,
    replyToId: message.replyToId,
    errorCode: message.errorCode,
    errorMessage: message.errorMessage,
    sentAt: message.sentAt?.toISOString() ?? null,
    deliveredAt: message.deliveredAt?.toISOString() ?? null,
    readAt: message.readAt?.toISOString() ?? null,
    failedAt: message.failedAt?.toISOString() ?? null,
    createdAt: message.createdAt.toISOString(),
    attachments: message.attachments.map((attachment) => ({
      id: attachment.id,
      kind: attachment.kind,
      url: attachment.url,
      mimeType: attachment.mimeType,
      filename: attachment.filename,
      size: attachment.size,
      providerMediaId: attachment.providerMediaId,
    })),
    sender: message.sender ? { id: message.sender.id, name: message.sender.name } : null,
    isInternalNote: message.isInternalNote,
    simulated: message.simulated,
  };
}

export const MESSAGE_INCLUDE = {
  attachments: true,
  sender: { select: { id: true, name: true } },
} as const satisfies Prisma.MessageInclude;

export function previewForMessage(
  type: string,
  body: string | null,
  filename?: string | null,
): string {
  if (body) return body.slice(0, 200);
  if (filename) return `📎 ${filename}`.slice(0, 200);
  const labels: Record<string, string> = {
    IMAGE: '📷 Photo',
    VIDEO: '🎥 Video',
    AUDIO: '🎙️ Audio',
    DOCUMENT: '📎 Document',
    STICKER: 'Sticker',
    LOCATION: '📍 Location',
    TEMPLATE: 'Template message',
    SYSTEM: 'System message',
    UNKNOWN: 'Unsupported message',
  };
  return labels[type] ?? 'Message';
}
