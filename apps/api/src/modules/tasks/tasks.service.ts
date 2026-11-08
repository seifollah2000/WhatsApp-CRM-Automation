import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ApiException } from '../../common/errors/api.exception';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { paginationArgs, paginationMeta } from '../../common/utils/pagination';
import type { TaskCreateInput, TaskListQuery, TaskUpdateInput } from '@wa-crm/validation';
import type { Paginated, TaskDto } from '@wa-crm/shared-types';
import { SOCKET_EVENTS } from '@wa-crm/shared-types';

type TaskWithRelations = Prisma.TaskGetPayload<{
  include: {
    contact: { select: { id: true; name: true } };
    assignedTo: { select: { id: true; name: true } };
  };
}>;

function toDto(task: TaskWithRelations): TaskDto {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    dueAt: task.dueAt ? task.dueAt.toISOString() : null,
    contact: task.contact ? { id: task.contact.id, name: task.contact.name } : null,
    conversationId: task.conversationId,
    assignee: task.assignedTo ? { id: task.assignedTo.id, name: task.assignedTo.name } : null,
    createdAt: task.createdAt.toISOString(),
  };
}

const TASK_INCLUDE = {
  contact: { select: { id: true, name: true } },
  assignedTo: { select: { id: true, name: true } },
} as const;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(tenantId: string, userId: string, query: TaskListQuery): Promise<Paginated<TaskDto>> {
    const where: Prisma.TaskWhereInput = {
      tenantId,
    };
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (query.contactId) where.contactId = query.contactId;
    if (query.conversationId) where.conversationId = query.conversationId;
    if (query.assignedToId) where.assignedToId = query.assignedToId;
    if (query.mine === 'true') where.assignedToId = userId;
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query.due === 'today') {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const end = new Date(start.getTime() + 86400000);
      where.dueAt = { gte: start, lt: end };
    } else if (query.due === 'week') {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const end = new Date(start.getTime() + 7 * 86400000);
      where.dueAt = { gte: start, lt: end };
    } else if (query.due === 'overdue') {
      where.dueAt = { lt: new Date() };
      where.status = { in: ['OPEN', 'IN_PROGRESS'] };
    }

    const { skip, take } = paginationArgs(query);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.task.count({ where }),
      this.prisma.task.findMany({
        where,
        include: TASK_INCLUDE,
        orderBy: [{ status: 'asc' }, { dueAt: 'asc' }, { createdAt: 'desc' }],
        skip,
        take,
      }),
    ]);
    return { data: items.map(toDto), meta: paginationMeta(total, query) };
  }

  async get(tenantId: string, id: string): Promise<TaskDto> {
    const task = await this.prisma.task.findFirst({
      where: { id, tenantId },
      include: TASK_INCLUDE,
    });
    if (!task) throw ApiException.notFound('Task not found');
    return toDto(task);
  }

  async create(tenantId: string, userId: string, input: TaskCreateInput): Promise<TaskDto> {
    if (input.contactId) {
      const contact = await this.prisma.contact.findFirst({
        where: { id: input.contactId, tenantId, deletedAt: null },
      });
      if (!contact) throw ApiException.notFound('Contact not found');
    }
    if (input.conversationId) {
      const conversation = await this.prisma.conversation.findFirst({
        where: { id: input.conversationId, tenantId, deletedAt: null },
      });
      if (!conversation) throw ApiException.notFound('Conversation not found');
    }
    if (input.assignedToId) {
      const member = await this.prisma.tenantMember.findFirst({
        where: { tenantId, userId: input.assignedToId, status: 'ACTIVE' },
      });
      if (!member)
        throw ApiException.validation([
          { field: 'assignedToId', message: 'Assignee is not an active team member' },
        ]);
    }

    const task = await this.prisma.task.create({
      data: {
        tenantId,
        title: input.title,
        description: input.description ?? null,
        priority: input.priority ?? 'NORMAL',
        status: 'OPEN',
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        contactId: input.contactId ?? null,
        conversationId: input.conversationId ?? null,
        assignedToId: input.assignedToId ?? null,
        createdById: userId,
      },
      include: TASK_INCLUDE,
    });

    if (task.assignedToId && task.assignedToId !== userId) {
      try {
        const notification = await this.prisma.notification.create({
          data: {
            tenantId,
            userId: task.assignedToId,
            type: 'TASK_ASSIGNED',
            title: 'Task assigned',
            body: task.title,
            data: { taskId: task.id },
          },
        });
        this.realtime.emitToUser(tenantId, task.assignedToId, SOCKET_EVENTS.NOTIFICATION_NEW, {
          notification: {
            id: notification.id,
            type: notification.type,
            title: notification.title,
            body: notification.body,
            readAt: null,
            data: (notification.data ?? null) as Record<string, unknown> | null,
            createdAt: notification.createdAt.toISOString(),
          },
        });
      } catch {
        // notifications must not block task creation
      }
    }

    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'task.created',
      entityType: 'Task',
      entityId: task.id,
      metadata: { title: task.title },
    });

    return toDto(task);
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    input: TaskUpdateInput,
  ): Promise<TaskDto> {
    const existing = await this.prisma.task.findFirst({
      where: { id, tenantId },
      include: TASK_INCLUDE,
    });
    if (!existing) throw ApiException.notFound('Task not found');

    if (input.assignedToId) {
      const member = await this.prisma.tenantMember.findFirst({
        where: { tenantId, userId: input.assignedToId, status: 'ACTIVE' },
      });
      if (!member)
        throw ApiException.validation([
          { field: 'assignedToId', message: 'Assignee is not an active team member' },
        ]);
    }

    const data: Prisma.TaskUpdateInput = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.status !== undefined
        ? {
            status: input.status,
            ...(input.status === 'DONE' ? { completedAt: new Date() } : { completedAt: null }),
          }
        : {}),
      ...(input.dueAt !== undefined ? { dueAt: input.dueAt ? new Date(input.dueAt) : null } : {}),
      ...(input.assignedToId !== undefined ? { assignedToId: input.assignedToId } : {}),
    };

    const task = await this.prisma.task.update({ where: { id }, data, include: TASK_INCLUDE });

    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'task.updated',
      entityType: 'Task',
      entityId: task.id,
      metadata: { fields: Object.keys(input) },
    });

    return toDto(task);
  }

  async remove(tenantId: string, userId: string, id: string): Promise<{ success: true }> {
    const existing = await this.prisma.task.findFirst({ where: { id, tenantId } });
    if (!existing) throw ApiException.notFound('Task not found');
    await this.prisma.task.delete({ where: { id } });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'task.deleted',
      entityType: 'Task',
      entityId: id,
    });
    return { success: true };
  }
}
