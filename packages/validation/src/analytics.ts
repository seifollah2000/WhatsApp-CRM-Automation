import { z } from 'zod';

export const analyticsRangeQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});

export type AnalyticsRangeQuery = z.infer<typeof analyticsRangeQuerySchema>;
