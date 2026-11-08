import { z } from 'zod';
import {
  CAMPAIGN_STATUSES,
  CONSENT_STATUSES,
  TEMPLATE_CATEGORIES,
  TEMPLATE_STATUSES,
} from '@wa-crm/shared-types';

export const campaignAudienceSchema = z.object({
  search: z.string().trim().max(120).optional(),
  tags: z.array(z.string()).max(20).optional(),
  excludeTagIds: z.array(z.string()).max(20).optional(),
  consentStatus: z.enum(CONSENT_STATUSES).optional().default('OPTED_IN'),
  source: z.string().trim().max(80).optional(),
  createdAfter: z.string().datetime().optional(),
  createdBefore: z.string().datetime().optional(),
});

export const campaignCreateSchema = z.object({
  name: z.string().trim().min(2, 'Campaign name is required').max(120),
  templateId: z.string().min(1, 'Select an approved template'),
  whatsappAccountId: z.string().min(1, 'Select a WhatsApp account'),
  audienceFilter: campaignAudienceSchema,
  variableMapping: z.record(z.string(), z.string()).default({}),
  scheduledAt: z.string().datetime().nullable().optional(),
  timezone: z.string().trim().min(1).max(80).default('UTC'),
});

export const campaignUpdateSchema = campaignCreateSchema.partial().extend({
  status: z.enum(CAMPAIGN_STATUSES).optional(),
});

export const campaignListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
});

export const campaignRecipientQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type CampaignRecipientQuery = z.infer<typeof campaignRecipientQuerySchema>;

export type CampaignCreateInput = z.infer<typeof campaignCreateSchema>;
export type CampaignUpdateInput = z.infer<typeof campaignUpdateSchema>;
export type CampaignListQuery = z.infer<typeof campaignListQuerySchema>;
export type CampaignAudienceInput = z.infer<typeof campaignAudienceSchema>;

export const templateComponentSchema = z.object({
  type: z.enum(['HEADER', 'BODY', 'FOOTER', 'BUTTONS']),
  format: z.enum(['TEXT', 'IMAGE', 'DOCUMENT', 'VIDEO']).optional(),
  text: z.string().max(1024).optional(),
  buttons: z
    .array(
      z.object({
        type: z.string().max(40),
        text: z.string().max(60),
        url: z.string().url().optional(),
        phone_number: z.string().max(30).optional(),
      }),
    )
    .max(3)
    .optional(),
  example: z
    .object({
      header: z.array(z.string()).max(3).optional(),
      body: z.array(z.string()).max(10).optional(),
    })
    .optional(),
});

export const templateDraftSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .regex(/^[a-z0-9_]+$/, 'Use lowercase letters, numbers and underscores only'),
  language: z.string().trim().min(2).max(10).default('en_US'),
  category: z.enum(TEMPLATE_CATEGORIES),
  components: z.array(templateComponentSchema).min(1).max(5),
});

export type TemplateDraftInput = z.infer<typeof templateDraftSchema>;

export const templateListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  status: z.enum(TEMPLATE_STATUSES).optional(),
  category: z.enum(TEMPLATE_CATEGORIES).optional(),
  search: z.string().trim().max(120).optional(),
});

export type TemplateListQuery = z.infer<typeof templateListQuerySchema>;

export const whatsappAccountSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phoneNumberId: z
    .string()
    .trim()
    .min(5, 'Phone number ID is required')
    .max(40)
    .regex(/^\d+$/, 'Phone number ID must contain digits only'),
  wabaId: z
    .string()
    .trim()
    .min(5, 'WhatsApp Business Account ID is required')
    .max(40)
    .regex(/^\d+$/, 'WhatsApp Business Account ID must contain digits only'),
  businessId: z.string().trim().max(40).optional(),
  phoneNumber: z.string().trim().max(30).optional(),
  displayName: z.string().trim().max(120).optional(),
  accessToken: z.string().trim().min(20).max(4096).optional(),
  appSecret: z.string().trim().min(10).max(512).optional(),
  verifyToken: z.string().trim().min(8).max(256).optional(),
  apiVersion: z
    .string()
    .trim()
    .regex(/^v\d{1,2}\.\d$/, 'API version must look like v21.0')
    .default('v21.0'),
  isDefault: z.boolean().optional().default(false),
});

export const whatsappAccountUpdateSchema = whatsappAccountSchema.partial();

export type WhatsappAccountInput = z.infer<typeof whatsappAccountSchema>;

export const whatsappTestSchema = z.object({
  to: e164PhoneSchema(),
  body: z.string().trim().min(1).max(1024).default('Test message from your WhatsApp CRM.'),
});

function e164PhoneSchema() {
  return z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{6,14}$/, 'Phone number must be in E.164 format');
}
