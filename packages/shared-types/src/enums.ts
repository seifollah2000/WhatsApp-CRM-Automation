/**
 * Domain enums shared by the API and the web client.
 * Values intentionally match the Prisma schema enums one-to-one.
 */

export const TENANT_ROLES = ['OWNER', 'ADMIN', 'SUPERVISOR', 'AGENT'] as const;
export type TenantRole = (typeof TENANT_ROLES)[number];

export const MEMBER_STATUSES = ['ACTIVE', 'INVITED', 'SUSPENDED'] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const USER_STATUSES = ['ACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const AGENT_AVAILABILITY = ['ONLINE', 'AWAY', 'OFFLINE'] as const;
export type AgentAvailability = (typeof AGENT_AVAILABILITY)[number];

export const CONSENT_STATUSES = ['UNKNOWN', 'OPTED_IN', 'OPTED_OUT'] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

export const WHATSAPP_ACCOUNT_STATUSES = [
  'UNCONFIGURED',
  'PENDING_VERIFICATION',
  'CONNECTED',
  'ERROR',
  'DISABLED',
] as const;
export type WhatsappAccountStatus = (typeof WHATSAPP_ACCOUNT_STATUSES)[number];

export const CONVERSATION_STATUSES = ['OPEN', 'PENDING', 'RESOLVED'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const CONVERSATION_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export type ConversationPriority = (typeof CONVERSATION_PRIORITIES)[number];

export const MESSAGE_DIRECTIONS = ['INBOUND', 'OUTBOUND'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

export const MESSAGE_TYPES = [
  'TEXT',
  'IMAGE',
  'DOCUMENT',
  'AUDIO',
  'VIDEO',
  'STICKER',
  'LOCATION',
  'CONTACT',
  'BUTTON',
  'INTERACTIVE',
  'TEMPLATE',
  'SYSTEM',
  'UNKNOWN',
] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const MESSAGE_STATUSES = [
  'DRAFT',
  'QUEUED',
  'PENDING',
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
  'CANCELLED',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const TEMPLATE_STATUSES = [
  'DRAFT',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'PAUSED',
  'DISABLED',
  'UNKNOWN',
] as const;
export type TemplateStatus = (typeof TEMPLATE_STATUSES)[number];

export const TEMPLATE_CATEGORIES = ['MARKETING', 'UTILITY', 'AUTHENTICATION'] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export const CAMPAIGN_STATUSES = [
  'DRAFT',
  'SCHEDULED',
  'RUNNING',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
  'FAILED',
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_RECIPIENT_STATUSES = [
  'QUEUED',
  'SENDING',
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
  'SKIPPED',
  'CANCELLED',
] as const;
export type CampaignRecipientStatus = (typeof CAMPAIGN_RECIPIENT_STATUSES)[number];

export const WORKFLOW_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE'] as const;
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];

export const WORKFLOW_NODE_TYPES = [
  'TRIGGER_MESSAGE_RECEIVED',
  'CONDITION_KEYWORD',
  'CONDITION_TAG',
  'CONDITION_BUSINESS_HOURS',
  'ACTION_ASSIGN_AGENT',
  'ACTION_ADD_TAG',
  'ACTION_SEND_TEMPLATE',
  'ACTION_SEND_REPLY',
  'ACTION_WAIT',
  'ACTION_CREATE_TASK',
] as const;
export type WorkflowNodeType = (typeof WORKFLOW_NODE_TYPES)[number];

export const WORKFLOW_EXECUTION_STATUSES = [
  'RUNNING',
  'WAITING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'SKIPPED',
] as const;
export type WorkflowExecutionStatus = (typeof WORKFLOW_EXECUTION_STATUSES)[number];

export const TASK_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const WEBHOOK_EVENT_STATUSES = [
  'RECEIVED',
  'PROCESSED',
  'FAILED',
  'IGNORED',
  'DUPLICATE',
] as const;
export type WebhookEventStatus = (typeof WEBHOOK_EVENT_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  'NEW_MESSAGE',
  'CONVERSATION_ASSIGNED',
  'CAMPAIGN_COMPLETED',
  'TASK_ASSIGNED',
  'SYSTEM',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
