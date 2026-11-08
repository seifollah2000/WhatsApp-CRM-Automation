import { z } from 'zod';

export const TASK_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
export const TASK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

export const taskCreateSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(160),
  description: z.string().trim().max(4000).optional(),
  priority: z.enum(TASK_PRIORITIES).default('NORMAL'),
  dueAt: z.string().datetime({ offset: true }).optional(),
  contactId: z.string().min(1).optional(),
  conversationId: z.string().min(1).optional(),
  assignedToId: z.string().min(1).optional(),
});

export const taskUpdateSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  dueAt: z.string().datetime({ offset: true }).nullable().optional(),
  assignedToId: z.string().min(1).nullable().optional(),
});

export const taskListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assignedToId: z.string().optional(),
  contactId: z.string().optional(),
  conversationId: z.string().optional(),
  mine: z.enum(['true', 'false']).optional(),
  due: z.enum(['all', 'today', 'week', 'overdue']).default('all'),
  search: z.string().trim().max(120).optional(),
});

export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export type TaskUpdateInput = z.infer<typeof taskUpdateSchema>;
export type TaskListQuery = z.infer<typeof taskListQuerySchema>;
