import { z } from 'zod';

export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  unreadOnly: z.enum(['true', 'false']).default('false'),
  type: z
    .enum(['NEW_MESSAGE', 'CONVERSATION_ASSIGNED', 'CAMPAIGN_COMPLETED', 'TASK_ASSIGNED', 'SYSTEM'])
    .optional(),
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;
