import type {
  AgentAvailability,
  CampaignRecipientStatus,
  CampaignStatus,
  ConsentStatus,
  ConversationPriority,
  ConversationStatus,
  MemberStatus,
  MessageDirection,
  MessageStatus,
  MessageType,
  TaskPriority,
  TaskStatus,
  TemplateCategory,
  TemplateStatus,
  TenantRole,
  UserStatus,
  WorkflowExecutionStatus,
  WorkflowStatus,
} from './enums';
import type { Permission } from './permissions';

/** ISO-8601 timestamp serialized by the API. */
export type IsoDateString = string;

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: Array<{ field?: string; message: string }>;
  requestId?: string;
  timestamp: string;
  path: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  status: UserStatus;
  emailVerifiedAt: string | null;
  locale: string;
  timezone: string;
  createdAt: IsoDateString;
  lastLoginAt: string | null;
}

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  role: TenantRole;
  timezone: string;
  locale: string;
  status: string;
  logoUrl: string | null;
  permissions: Permission[];
}

export interface AuthSession {
  accessToken: string;
  accessTokenExpiresIn: number;
  user: AuthUser;
  tenants: TenantSummary[];
  activeTenant: TenantSummary | null;
}

export interface TenantMemberDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: TenantRole;
  status: MemberStatus;
  availability: AgentAvailability;
  maxConcurrentConversations: number;
  openConversations: number;
  joinedAt: IsoDateString | null;
  lastActiveAt: IsoDateString | null;
}

export interface ContactTagDto {
  id: string;
  name: string;
  color: string;
}

export interface ContactDto {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  company: string | null;
  notes: string | null;
  source: string | null;
  consentStatus: ConsentStatus;
  consentAt: IsoDateString | null;
  consentSource: string | null;
  customFields: Record<string, string | number | boolean | null>;
  tags: ContactTagDto[];
  archivedAt: IsoDateString | null;
  lastContactedAt: IsoDateString | null;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

export interface ContactDetailDto extends ContactDto {
  stats: {
    totalMessages: number;
    inboundMessages: number;
    outboundMessages: number;
    conversationCount: number;
  };
}

export interface ConversationSummaryDto {
  id: string;
  status: ConversationStatus;
  priority: ConversationPriority;
  unreadCount: number;
  subject: string | null;
  lastMessagePreview: string | null;
  lastMessageAt: IsoDateString | null;
  lastInboundAt: IsoDateString | null;
  createdAt: IsoDateString;
  contact: {
    id: string;
    name: string;
    phone: string;
    avatarUrl: string | null;
    tags: ContactTagDto[];
  };
  assignee: { id: string; name: string; avatarUrl: string | null } | null;
  labels: ContactTagDto[];
  whatsappAccountId: string;
}

export interface MessageAttachmentDto {
  id: string;
  kind: string;
  url: string | null;
  mimeType: string | null;
  filename: string | null;
  size: number | null;
  providerMediaId: string | null;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  direction: MessageDirection;
  type: MessageType;
  status: MessageStatus;
  body: string | null;
  providerMessageId: string | null;
  clientMessageId: string | null;
  replyToId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  sentAt: IsoDateString | null;
  deliveredAt: IsoDateString | null;
  readAt: IsoDateString | null;
  failedAt: IsoDateString | null;
  createdAt: IsoDateString;
  attachments: MessageAttachmentDto[];
  sender: { id: string; name: string } | null;
  isInternalNote: boolean;
  simulated: boolean;
}

export interface ConversationDetailDto extends ConversationSummaryDto {
  contactDetail: ContactDto;
  messages: MessageDto[];
  notes: Array<{
    id: string;
    body: string;
    author: { id: string; name: string } | null;
    createdAt: IsoDateString;
  }>;
  serviceWindow: {
    open: boolean;
    expiresAt: IsoDateString | null;
    remainingSeconds: number;
  };
}

export interface WhatsappAccountDto {
  id: string;
  name: string;
  phoneNumber: string | null;
  displayName: string | null;
  phoneNumberId: string;
  wabaId: string;
  businessId: string | null;
  apiVersion: string;
  status: string;
  isDefault: boolean;
  provider: string;
  configured: boolean;
  webhookVerifyTokenSet: boolean;
  appSecretSet: boolean;
  accessTokenMasked: string | null;
  lastVerifiedAt: IsoDateString | null;
  lastError: string | null;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

export interface TemplateDto {
  id: string;
  name: string;
  language: string;
  category: TemplateCategory;
  status: TemplateStatus;
  isLocalDraft: boolean;
  components: TemplateComponent[];
  variables: TemplateVariable[];
  rejectionReason: string | null;
  providerTemplateId: string | null;
  syncedAt: IsoDateString | null;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
}

export interface TemplateComponentExample {
  header?: string[];
  body?: string[];
}

export interface TemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
  format?: 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'VIDEO';
  text?: string;
  buttons?: Array<{ type: string; text: string; url?: string; phone_number?: string }>;
  example?: TemplateComponentExample;
}

export interface TemplateVariable {
  key: string;
  label: string;
  example: string;
}

export interface CampaignDto {
  id: string;
  name: string;
  status: CampaignStatus;
  templateId: string;
  template: { id: string; name: string; language: string; status: TemplateStatus };
  whatsappAccountId: string;
  audienceFilter: CampaignAudienceFilter;
  variableMapping: Record<string, string>;
  scheduledAt: IsoDateString | null;
  timezone: string;
  stats: CampaignStats;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
  startedAt: IsoDateString | null;
  completedAt: IsoDateString | null;
  createdBy: { id: string; name: string } | null;
}

export interface CampaignStats {
  total: number;
  queued: number;
  sending: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  skipped: number;
  cancelled: number;
}

export interface CampaignAudienceFilter {
  search?: string;
  tags?: string[];
  consentStatus?: ConsentStatus;
  source?: string;
  createdAfter?: string;
  createdBefore?: string;
  excludeTagIds?: string[];
}

export interface CampaignRecipientDto {
  id: string;
  contact: { id: string; name: string; phone: string };
  status: CampaignRecipientStatus;
  errorCode: string | null;
  errorMessage: string | null;
  messageId: string | null;
  processedAt: IsoDateString | null;
}

export interface WorkflowNodeDto {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
}

export interface WorkflowEdgeDto {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  label?: string | null;
}

export interface WorkflowGraph {
  nodes: WorkflowNodeDto[];
  edges: WorkflowEdgeDto[];
}

export interface WorkflowDto {
  id: string;
  name: string;
  description: string | null;
  status: WorkflowStatus;
  version: number;
  graph: WorkflowGraph;
  triggerType: string;
  createdAt: IsoDateString;
  updatedAt: IsoDateString;
  executionsCount?: number;
}

export interface WorkflowExecutionDto {
  id: string;
  workflowId: string;
  status: WorkflowExecutionStatus;
  currentNodeId: string | null;
  error: string | null;
  startedAt: IsoDateString;
  completedAt: IsoDateString | null;
  contact: { id: string; name: string } | null;
  steps: Array<{
    id: string;
    nodeId: string;
    nodeType: string;
    status: string;
    error: string | null;
    startedAt: IsoDateString;
    completedAt: IsoDateString | null;
  }>;
}

export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: IsoDateString | null;
  contact: { id: string; name: string } | null;
  conversationId: string | null;
  assignee: { id: string; name: string } | null;
  createdAt: IsoDateString;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string | null;
  readAt: IsoDateString | null;
  data: Record<string, unknown> | null;
  createdAt: IsoDateString;
}

export interface AuditLogDto {
  id: string;
  action: string;
  actor: { id: string; name: string } | null;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  createdAt: IsoDateString;
}

export interface DashboardSummaryDto {
  range: { from: IsoDateString; to: IsoDateString };
  conversations: {
    total: number;
    open: number;
    pending: number;
    resolved: number;
    unassigned: number;
  };
  contacts: { total: number; newInRange: number; optedIn: number; optedOut: number };
  messages: {
    total: number;
    inbound: number;
    outbound: number;
    failed: number;
    delivered: number;
    read: number;
  };
  responseTime: { averageSeconds: number | null; medianSeconds: number | null; sampleSize: number };
  campaigns: {
    total: number;
    running: number;
    completed: number;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
  };
  agentPerformance: Array<{
    userId: string;
    name: string;
    assigned: number;
    resolved: number;
    messagesSent: number;
    averageResponseSeconds: number | null;
  }>;
  activity: Array<{
    id: string;
    type: string;
    title: string;
    description: string | null;
    occurredAt: IsoDateString;
  }>;
  series: Array<{ date: string; inbound: number; outbound: number; conversations: number }>;
}

export interface AnalyticsOverviewDto extends DashboardSummaryDto {
  campaignOutcomes: Array<{
    campaignId: string;
    name: string;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
  }>;
  contactGrowth: Array<{ date: string; total: number; added: number }>;
  metricsGuide: Array<{ key: string; label: string; description: string }>;
}

export interface HealthStatusDto {
  status: 'ok' | 'degraded' | 'error';
  version: string;
  uptimeSeconds: number;
  checks: Array<{ name: string; status: 'up' | 'down'; message?: string; latencyMs?: number }>;
  timestamp: IsoDateString;
}
