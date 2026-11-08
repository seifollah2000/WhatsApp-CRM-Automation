import { z } from 'zod';

const positionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

const baseNode = {
  id: z.string().trim().min(1).max(80),
  position: positionSchema,
  data: z.record(z.string(), z.unknown()).default({}),
};

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must use HH:mm (24h)');

const scheduleSchema = z.object({
  timezone: z.string().trim().min(1).max(80),
  days: z.array(z.number().int().min(0).max(6)).min(1),
  start: timeSchema,
  end: timeSchema,
});

export const triggerMessageNodeSchema = z.object({
  ...baseNode,
  type: z.literal('TRIGGER_MESSAGE_RECEIVED'),
  data: z
    .object({
      keywords: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
      matchType: z.enum(['ANY', 'ALL', 'EXACT']).optional().default('ANY'),
    })
    .default({ matchType: 'ANY' }),
});

export const keywordConditionNodeSchema = z.object({
  ...baseNode,
  type: z.literal('CONDITION_KEYWORD'),
  data: z.object({
    keywords: z.array(z.string().trim().min(1).max(60)).min(1).max(20),
    matchType: z.enum(['ANY', 'ALL', 'EXACT']).default('ANY'),
    caseSensitive: z.boolean().default(false),
  }),
});

export const tagConditionNodeSchema = z.object({
  ...baseNode,
  type: z.literal('CONDITION_TAG'),
  data: z.object({
    tagIds: z.array(z.string()).min(1).max(20),
    mode: z.enum(['HAS_ANY', 'HAS_ALL', 'NOT_HAS']).default('HAS_ANY'),
  }),
});

export const businessHoursConditionNodeSchema = z.object({
  ...baseNode,
  type: z.literal('CONDITION_BUSINESS_HOURS'),
  data: z
    .object({
      useTenantSchedule: z.boolean().default(true),
      schedule: scheduleSchema.optional(),
    })
    .default({ useTenantSchedule: true }),
});

export const assignAgentActionNodeSchema = z.object({
  ...baseNode,
  type: z.literal('ACTION_ASSIGN_AGENT'),
  data: z.object({
    mode: z.enum(['SPECIFIC', 'ROUND_ROBIN', 'LEAST_BUSY']).default('ROUND_ROBIN'),
    userId: z.string().optional(),
  }),
});

export const addTagActionNodeSchema = z.object({
  ...baseNode,
  type: z.literal('ACTION_ADD_TAG'),
  data: z.object({
    tagId: z.string().min(1),
  }),
});

export const sendTemplateActionNodeSchema = z.object({
  ...baseNode,
  type: z.literal('ACTION_SEND_TEMPLATE'),
  data: z.object({
    templateId: z.string().min(1),
    variableMapping: z.record(z.string(), z.string()).default({}),
  }),
});

export const sendReplyActionNodeSchema = z.object({
  ...baseNode,
  type: z.literal('ACTION_SEND_REPLY'),
  data: z.object({
    text: z.string().trim().min(1).max(4096),
  }),
});

export const waitActionNodeSchema = z.object({
  ...baseNode,
  type: z.literal('ACTION_WAIT'),
  data: z.object({
    amount: z.number().int().min(1).max(43200),
    unit: z.enum(['MINUTES', 'HOURS', 'DAYS']).default('MINUTES'),
  }),
});

export const createTaskActionNodeSchema = z.object({
  ...baseNode,
  type: z.literal('ACTION_CREATE_TASK'),
  data: z.object({
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(2000).optional(),
    assigneeId: z.string().optional(),
    dueInHours: z.number().int().min(0).max(720).optional(),
    priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  }),
});

export const workflowNodeSchema = z.discriminatedUnion('type', [
  triggerMessageNodeSchema,
  keywordConditionNodeSchema,
  tagConditionNodeSchema,
  businessHoursConditionNodeSchema,
  assignAgentActionNodeSchema,
  addTagActionNodeSchema,
  sendTemplateActionNodeSchema,
  sendReplyActionNodeSchema,
  waitActionNodeSchema,
  createTaskActionNodeSchema,
]);

export const workflowEdgeSchema = z.object({
  id: z.string().trim().min(1).max(80),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().max(40).nullable().optional(),
  label: z.string().max(80).nullable().optional(),
});

export const workflowGraphSchema = z.object({
  nodes: z.array(workflowNodeSchema).min(2, 'Add a trigger and at least one action').max(60),
  edges: z.array(workflowEdgeSchema).max(120),
});

export type WorkflowNodeInput = z.infer<typeof workflowNodeSchema>;
export type WorkflowEdgeInput = z.infer<typeof workflowEdgeSchema>;
export type WorkflowGraphInput = z.infer<typeof workflowGraphSchema>;

export const workflowCreateSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  description: z.string().trim().max(2000).optional(),
  graph: workflowGraphSchema,
  triggerType: z.string().trim().max(60).default('MESSAGE_RECEIVED'),
});

export const workflowUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  graph: workflowGraphSchema.optional(),
});

export const workflowListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(['DRAFT', 'ACTIVE', 'INACTIVE']).optional(),
  search: z.string().trim().max(120).optional(),
});

export const workflowTestSchema = z.object({
  text: z.string().trim().max(4096).default(''),
  contactId: z.string().min(1).optional(),
  conversationId: z.string().min(1).optional(),
});

export const workflowExecutionListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(['RUNNING', 'WAITING', 'COMPLETED', 'FAILED', 'CANCELLED', 'SKIPPED']).optional(),
  contactId: z.string().optional(),
  workflowId: z.string().optional(),
});

export type WorkflowCreateInput = z.infer<typeof workflowCreateSchema>;
export type WorkflowUpdateInput = z.infer<typeof workflowUpdateSchema>;
export type WorkflowListQuery = z.infer<typeof workflowListQuerySchema>;
export type WorkflowTestInput = z.infer<typeof workflowTestSchema>;
export type WorkflowExecutionListQuery = z.infer<typeof workflowExecutionListQuerySchema>;

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const CONDITION_TYPES = new Set(['CONDITION_KEYWORD', 'CONDITION_TAG', 'CONDITION_BUSINESS_HOURS']);

/**
 * Structural validation beyond Zod: single trigger, no cycles, reachable nodes,
 * valid edge references, and well-formed condition branches.
 */
export function validateWorkflowGraph(graph: WorkflowGraphInput): WorkflowValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const ids = new Set<string>();
  for (const node of graph.nodes) {
    if (ids.has(node.id)) errors.push(`Duplicate node id "${node.id}"`);
    ids.add(node.id);
  }

  const triggers = graph.nodes.filter((node) => node.type === 'TRIGGER_MESSAGE_RECEIVED');
  if (triggers.length !== 1) {
    errors.push('A workflow must contain exactly one message-received trigger');
  }
  if (!graph.nodes.some((node) => node.type.startsWith('ACTION_'))) {
    errors.push('A workflow must contain at least one action');
  }

  const trigger = triggers[0];
  if (trigger) {
    if (graph.edges.some((edge) => edge.target === trigger.id)) {
      errors.push('The trigger node cannot have incoming connections');
    }
  }

  for (const edge of graph.edges) {
    if (!ids.has(edge.source))
      errors.push(`Edge "${edge.id}" references unknown source "${edge.source}"`);
    if (!ids.has(edge.target))
      errors.push(`Edge "${edge.id}" references unknown target "${edge.target}"`);
    if (edge.source === edge.target) errors.push(`Node "${edge.source}" cannot connect to itself`);
  }

  // Cycle detection (iterative DFS colouring).
  const adjacency = new Map<string, string[]>();
  for (const id of ids) adjacency.set(id, []);
  for (const edge of graph.edges) {
    adjacency.get(edge.source)?.push(edge.target);
  }
  const colour = new Map<string, 0 | 1 | 2>();
  for (const id of ids) colour.set(id, 0);
  let cycleFound = false;
  const visit = (start: string): void => {
    const stack: Array<{ id: string; index: number }> = [{ id: start, index: 0 }];
    colour.set(start, 1);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (!frame) break;
      const neighbours = adjacency.get(frame.id) ?? [];
      if (frame.index >= neighbours.length) {
        colour.set(frame.id, 2);
        stack.pop();
        continue;
      }
      const next = neighbours[frame.index];
      frame.index += 1;
      if (!next) continue;
      const nextColour = colour.get(next) ?? 0;
      if (nextColour === 1) {
        cycleFound = true;
        return;
      }
      if (nextColour === 0) {
        colour.set(next, 1);
        stack.push({ id: next, index: 0 });
      }
    }
  };
  for (const id of ids) {
    if (colour.get(id) === 0) visit(id);
  }
  if (cycleFound) errors.push('Workflow graphs cannot contain cycles; use a WAIT node instead');

  // Reachability from trigger.
  if (trigger) {
    const reachable = new Set<string>([trigger.id]);
    const queue = [trigger.id];
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) break;
      for (const next of adjacency.get(current) ?? []) {
        if (!reachable.has(next)) {
          reachable.add(next);
          queue.push(next);
        }
      }
    }
    for (const node of graph.nodes) {
      if (!reachable.has(node.id))
        warnings.push(`Node "${node.id}" is unreachable from the trigger`);
    }
  }

  for (const node of graph.nodes) {
    const outgoing = graph.edges.filter((edge) => edge.source === node.id);
    if (CONDITION_TYPES.has(node.type)) {
      const hasTrue = outgoing.some((edge) => edge.sourceHandle === 'true');
      const hasFalse = outgoing.some((edge) => edge.sourceHandle === 'false');
      if (!hasTrue) errors.push(`Condition "${node.id}" needs a "true" branch`);
      if (!hasFalse)
        warnings.push(`Condition "${node.id}" has no "false" branch; it will stop when false`);
    } else if (node.type !== 'ACTION_WAIT' && outgoing.length > 1) {
      errors.push(`Node "${node.id}" can only have one outgoing connection`);
    } else if (outgoing.length > 1) {
      errors.push(`WAIT node "${node.id}" can only have one outgoing connection`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}
