import { z } from 'zod';

export const businessHoursSchema = z.object({
  enabled: z.boolean().default(false),
  timezone: z.string().trim().min(1).max(80).default('UTC'),
  days: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5]),
  start: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm (24h)')
    .default('09:00'),
  end: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm (24h)')
    .default('17:00'),
});

export const tenantGeneralSettingsSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
  locale: z.string().trim().min(2).max(10).optional(),
  businessHours: businessHoursSchema.optional(),
  defaultConsentStatus: z.enum(['UNKNOWN', 'OPTED_IN', 'OPTED_OUT']).optional(),
  allowDuplicatePhones: z.boolean().optional(),
  retentionDays: z.number().int().min(30).max(3650).optional(),
  agentAssignmentStrategy: z.enum(['MANUAL', 'ROUND_ROBIN', 'LEAST_BUSY']).optional(),
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  locale: z.string().trim().min(2).max(10).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(6).max(128),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const sessionRevokeSchema = z.object({
  sessionId: z.string().min(1).optional(),
  allOtherSessions: z.boolean().optional(),
});

export type BusinessHours = z.infer<typeof businessHoursSchema>;
export type TenantGeneralSettingsInput = z.infer<typeof tenantGeneralSettingsSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
