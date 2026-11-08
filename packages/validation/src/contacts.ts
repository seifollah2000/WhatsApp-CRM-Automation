import { z } from 'zod';
import {
  CONSENT_STATUSES,
  CONVERSATION_PRIORITIES,
  CONVERSATION_STATUSES,
} from '@wa-crm/shared-types';
import { e164Schema } from './auth';

export const tagNameSchema = z.string().trim().min(1).max(40);

export const contactCreateSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  phone: e164Schema,
  email: z.union([z.string().trim().toLowerCase().email(), z.literal('')]).optional(),
  company: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(4000).optional(),
  source: z.string().trim().max(80).optional(),
  consentStatus: z.enum(CONSENT_STATUSES).optional(),
  consentSource: z.string().trim().max(120).optional(),
  tags: z.array(tagNameSchema).max(20).optional(),
  customFields: z
    .record(z.string().max(60), z.union([z.string().max(500), z.number(), z.boolean(), z.null()]))
    .optional(),
});

export const contactUpdateSchema = contactCreateSchema.partial().extend({
  archived: z.boolean().optional(),
});

export const contactListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
  tag: z.string().optional(),
  consentStatus: z.enum(CONSENT_STATUSES).optional(),
  source: z.string().optional(),
  archived: z.enum(['true', 'false', 'all']).optional().default('false'),
  sortBy: z.enum(['createdAt', 'name', 'lastContactedAt', 'updatedAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const contactImportRowSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: e164Schema,
  email: z.union([z.string().trim().toLowerCase().email(), z.literal('')]).optional(),
  company: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(4000).optional(),
  source: z.string().trim().max(80).optional(),
  tags: z.array(tagNameSchema).max(20).optional(),
  consentStatus: z.enum(CONSENT_STATUSES).optional(),
});

export type ContactCreateInput = z.infer<typeof contactCreateSchema>;
export type ContactUpdateInput = z.infer<typeof contactUpdateSchema>;
export type ContactListQuery = z.infer<typeof contactListQuerySchema>;
export type ContactImportRow = z.infer<typeof contactImportRowSchema>;

export const conversationUpdateSchema = z.object({
  status: z.enum(CONVERSATION_STATUSES).optional(),
  priority: z.enum(CONVERSATION_PRIORITIES).optional(),
  assigneeId: z.union([z.string().cuid(), z.literal(''), z.null()]).optional(),
  labelIds: z.array(z.string()).max(20).optional(),
});

export const conversationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(CONVERSATION_STATUSES).optional(),
  priority: z.enum(CONVERSATION_PRIORITIES).optional(),
  assigneeId: z.string().optional(),
  unassigned: z.enum(['true', 'false']).optional(),
  mine: z.enum(['true', 'false']).optional(),
  tag: z.string().optional(),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(['recent', 'oldest', 'unread']).default('recent'),
});

export const conversationMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.string().optional(),
});

export type ConversationListQuery = z.infer<typeof conversationListQuerySchema>;
export type ConversationMessagesQuery = z.infer<typeof conversationMessagesQuerySchema>;
export type ConversationUpdateInput = z.infer<typeof conversationUpdateSchema>;

export const messageSendSchema = z.object({
  type: z.enum(['TEXT', 'IMAGE', 'DOCUMENT', 'AUDIO', 'VIDEO']).default('TEXT'),
  body: z.string().trim().max(4096).optional(),
  clientMessageId: z.string().trim().min(8).max(80).optional(),
  attachmentUrl: z.string().url().optional(),
  attachmentMimeType: z.string().max(120).optional(),
  attachmentFilename: z.string().max(255).optional(),
  templateId: z.string().optional(),
  templateVariables: z.record(z.string(), z.string()).optional(),
  internalNote: z.boolean().optional(),
});

export type MessageSendInput = z.infer<typeof messageSendSchema>;

export const internalNoteSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

export const teamInviteSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(2).max(120),
  role: z.enum(['ADMIN', 'SUPERVISOR', 'AGENT']),
});

export const teamUpdateSchema = z.object({
  role: z.enum(['ADMIN', 'SUPERVISOR', 'AGENT']).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  availability: z.enum(['ONLINE', 'AWAY', 'OFFLINE']).optional(),
  maxConcurrentConversations: z.number().int().min(1).max(200).optional(),
});

export type TeamInviteInput = z.infer<typeof teamInviteSchema>;
export type TeamUpdateInput = z.infer<typeof teamUpdateSchema>;
