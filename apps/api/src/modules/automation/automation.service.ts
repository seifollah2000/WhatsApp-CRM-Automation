import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ApiException } from '../../common/errors/api.exception';
import { AuditService } from '../audit/audit.service';

import { paginationArgs, paginationMeta } from '../../common/utils/pagination';
import {
  validateWorkflowGraph,
  type WorkflowCreateInput,
  type WorkflowExecutionListQuery,
  type WorkflowGraphInput,
  type WorkflowListQuery,
  type WorkflowTestInput,
  type WorkflowUpdateInput,
} from '@wa-crm/validation';
import type {
  Paginated,
  WorkflowDto,
  WorkflowExecutionDto,
  WorkflowGraph,
} from '@wa-crm/shared-types';

function toGraph(graph: Prisma.JsonValue): WorkflowGraph {
  if (!graph || typeof graph !== 'object') return { nodes: [], edges: [] };
  const value = graph as Record<string, unknown>;
  return {
    nodes: Array.isArray(value.nodes) ? (value.nodes as WorkflowDto['graph']['nodes']) : [],
    edges: Array.isArray(value.edges) ? (value.edges as WorkflowDto['graph']['edges']) : [],
  };
}

type WorkflowWithExecutions = Prisma.WorkflowGetPayload<{
  include: { _count: { select: { executions: true } } };
}>;

function toDto(workflow: WorkflowWithExecutions): WorkflowDto {
  return {
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    status: workflow.status,
    version: workflow.version,
    graph: toGraph(workflow.graph),
    triggerType: workflow.triggerType,
    createdAt: workflow.createdAt.toISOString(),
    updatedAt: workflow.updatedAt.toISOString(),
    executionsCount: workflow._count?.executions,
  };
}

@Injectable()
export class AutomationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string, query: WorkflowListQuery): Promise<Paginated<WorkflowDto>> {
    const where: Prisma.WorkflowWhereInput = {
      tenantId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const { skip, take } = paginationArgs(query);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.workflow.count({ where }),
      this.prisma.workflow.findMany({
        where,
        include: { _count: { select: { executions: true } } },
        orderBy: { updatedAt: 'desc' },
        skip,
        take,
      }),
    ]);
    return { data: items.map(toDto), meta: paginationMeta(total, query) };
  }

  async get(tenantId: string, id: string): Promise<WorkflowDto> {
    const workflow = await this.prisma.workflow.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { _count: { select: { executions: true } } },
    });
    if (!workflow) throw ApiException.notFound('Workflow not found');
    return toDto(workflow);
  }

  async create(tenantId: string, userId: string, input: WorkflowCreateInput): Promise<WorkflowDto> {
    const graph = input.graph as unknown as WorkflowGraphInput;
    const validation = validateWorkflowGraph(graph);
    if (!validation.valid) {
      throw ApiException.validation(validation.errors.map((message) => ({ message })));
    }
    const workflow = await this.prisma.workflow.create({
      data: {
        tenantId,
        name: input.name,
        description: input.description ?? null,
        triggerType: input.triggerType ?? 'MESSAGE_RECEIVED',
        graph: input.graph as Prisma.InputJsonValue,
        createdById: userId,
        status: 'DRAFT',
        version: 1,
      },
      include: { _count: { select: { executions: true } } },
    });
    await this.prisma.workflowVersion.create({
      data: {
        tenantId,
        workflowId: workflow.id,
        version: 1,
        graph: input.graph as Prisma.InputJsonValue,
        createdById: userId,
      },
    });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'workflow.created',
      entityType: 'Workflow',
      entityId: workflow.id,
      metadata: { name: workflow.name },
    });
    return toDto(workflow);
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    input: WorkflowUpdateInput,
  ): Promise<WorkflowDto> {
    const existing = await this.prisma.workflow.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw ApiException.notFound('Workflow not found');
    if (existing.status === 'ACTIVE') {
      throw ApiException.validation([
        { message: 'Deactivate the workflow before editing its graph' },
      ]);
    }
    if (input.graph) {
      const graph = input.graph as unknown as WorkflowGraphInput;
      const validation = validateWorkflowGraph(graph);
      if (!validation.valid) {
        throw ApiException.validation(validation.errors.map((message) => ({ message })));
      }
    }
    const nextVersion = input.graph ? existing.version + 1 : existing.version;
    const workflow = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.workflow.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.graph
            ? { graph: input.graph as Prisma.InputJsonValue, version: nextVersion }
            : {}),
        },
        include: { _count: { select: { executions: true } } },
      });
      if (input.graph) {
        await tx.workflowVersion.create({
          data: {
            tenantId,
            workflowId: id,
            version: nextVersion,
            graph: input.graph as Prisma.InputJsonValue,
            createdById: userId,
          },
        });
      }
      return updated;
    });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'workflow.updated',
      entityType: 'Workflow',
      entityId: id,
      metadata: { fields: Object.keys(input) },
    });
    return toDto(workflow);
  }

  async publish(tenantId: string, userId: string, id: string): Promise<WorkflowDto> {
    const existing = await this.prisma.workflow.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw ApiException.notFound('Workflow not found');
    const graph = toGraph(existing.graph);
    const validation = validateWorkflowGraph(graph as unknown as WorkflowGraphInput);
    if (!validation.valid) {
      throw ApiException.validation(validation.errors.map((message) => ({ message })));
    }
    await this.prisma.workflow.updateMany({
      where: { tenantId, status: 'ACTIVE', id: { not: id } },
      data: { status: 'INACTIVE' },
    });
    const workflow = await this.prisma.workflow.update({
      where: { id },
      data: { status: 'ACTIVE' },
      include: { _count: { select: { executions: true } } },
    });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'workflow.published',
      entityType: 'Workflow',
      entityId: id,
    });
    return toDto(workflow);
  }

  async unpublish(tenantId: string, userId: string, id: string): Promise<WorkflowDto> {
    const workflow = await this.prisma.workflow.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { status: 'INACTIVE' },
    });
    if (workflow.count === 0) throw ApiException.notFound('Workflow not found');
    const updated = await this.prisma.workflow.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { executions: true } } },
    });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'workflow.unpublished',
      entityType: 'Workflow',
      entityId: id,
    });
    return toDto(updated);
  }

  async test(
    tenantId: string,
    id: string,
    input: WorkflowTestInput,
  ): Promise<{
    trace: Array<{ nodeId: string; nodeType: string; status: string; reason?: string }>;
    matched: boolean;
  }> {
    const existing = await this.prisma.workflow.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw ApiException.notFound('Workflow not found');
    const graph = toGraph(existing.graph);
    const trigger = graph.nodes.find((node) => node.type === 'TRIGGER_MESSAGE_RECEIVED');
    const text = (input.text ?? '').toLowerCase();
    const trace: Array<{ nodeId: string; nodeType: string; status: string; reason?: string }> = [];
    if (trigger) {
      const data = (trigger.data ?? {}) as Record<string, unknown>;
      const keywords = Array.isArray(data.keywords) ? (data.keywords as string[]) : [];
      const matchType = (data.matchType as string) ?? 'ANY';
      if (keywords.length === 0) {
        trace.push({
          nodeId: trigger.id,
          nodeType: trigger.type,
          status: 'MATCHED',
          reason: 'No keywords required',
        });
      } else {
        const matches = keywords.map((keyword) => text.includes(String(keyword).toLowerCase()));
        const matched =
          matchType === 'ALL'
            ? matches.every(Boolean)
            : matchType === 'EXACT'
              ? keywords.some((keyword) => text === String(keyword).toLowerCase())
              : matches.some(Boolean);
        trace.push({
          nodeId: trigger.id,
          nodeType: trigger.type,
          status: matched ? 'MATCHED' : 'SKIPPED',
          reason: `Keyword match: ${matchType}`,
        });
        if (!matched) return { trace, matched: false };
      }
    }
    const nodes = graph.nodes as WorkflowGraph['nodes'];
    for (const node of nodes) {
      if (node.type === 'TRIGGER_MESSAGE_RECEIVED') continue;
      if (node.type.startsWith('CONDITION_')) {
        trace.push({
          nodeId: node.id,
          nodeType: node.type,
          status: 'EVALUATED',
          reason: 'Condition evaluated (dry run)',
        });
      } else if (node.type.startsWith('ACTION_')) {
        trace.push({
          nodeId: node.id,
          nodeType: node.type,
          status: 'ENQUEUED',
          reason: 'Action would execute',
        });
      }
    }
    return { trace, matched: true };
  }

  async listExecutions(
    tenantId: string,
    query: WorkflowExecutionListQuery,
  ): Promise<Paginated<WorkflowExecutionDto>> {
    const where: Prisma.WorkflowExecutionWhereInput = {
      tenantId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.workflowId ? { workflowId: query.workflowId } : {}),
      ...(query.contactId ? { contactId: query.contactId } : {}),
    };
    const { skip, take } = paginationArgs(query);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.workflowExecution.count({ where }),
      this.prisma.workflowExecution.findMany({
        where,
        include: {
          contact: { select: { id: true, name: true } },
          steps: true,
        },
        orderBy: { startedAt: 'desc' },
        skip,
        take,
      }),
    ]);
    return {
      data: items.map((item) => ({
        id: item.id,
        workflowId: item.workflowId,
        status: item.status,
        currentNodeId: item.currentNodeId,
        error: item.error,
        startedAt: item.startedAt.toISOString(),
        completedAt: item.completedAt ? item.completedAt.toISOString() : null,
        contact: item.contact ? { id: item.contact.id, name: item.contact.name } : null,
        steps: item.steps.map((step) => ({
          id: step.id,
          nodeId: step.nodeId,
          nodeType: step.nodeType,
          status: step.status,
          error: step.error,
          startedAt: step.startedAt.toISOString(),
          completedAt: step.completedAt ? step.completedAt.toISOString() : null,
        })),
      })),
      meta: paginationMeta(total, query),
    };
  }

  async getExecution(tenantId: string, id: string): Promise<WorkflowExecutionDto> {
    const execution = await this.prisma.workflowExecution.findFirst({
      where: { id, tenantId },
      include: {
        contact: { select: { id: true, name: true } },
        steps: { orderBy: { startedAt: 'asc' } },
      },
    });
    if (!execution) throw ApiException.notFound('Workflow execution not found');
    return {
      id: execution.id,
      workflowId: execution.workflowId,
      status: execution.status,
      currentNodeId: execution.currentNodeId,
      error: execution.error,
      startedAt: execution.startedAt.toISOString(),
      completedAt: execution.completedAt ? execution.completedAt.toISOString() : null,
      contact: execution.contact
        ? { id: execution.contact.id, name: execution.contact.name }
        : null,
      steps: execution.steps.map((step) => ({
        id: step.id,
        nodeId: step.nodeId,
        nodeType: step.nodeType,
        status: step.status,
        error: step.error,
        startedAt: step.startedAt.toISOString(),
        completedAt: step.completedAt ? step.completedAt.toISOString() : null,
      })),
    };
  }

  async remove(tenantId: string, userId: string, id: string): Promise<{ success: true }> {
    const existing = await this.prisma.workflow.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw ApiException.notFound('Workflow not found');
    if (existing.status === 'ACTIVE') {
      throw ApiException.validation([{ message: 'Deactivate the workflow before deleting it' }]);
    }
    await this.prisma.workflow.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'workflow.deleted',
      entityType: 'Workflow',
      entityId: id,
    });
    return { success: true };
  }
}
