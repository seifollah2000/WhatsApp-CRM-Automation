import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { validateWorkflowGraph, type WorkflowGraphInput } from '@wa-crm/validation';
import { MessagingService } from '../whatsapp/messaging.service';
import { ConversationsService } from '../conversations/conversations.service';
import { TasksService } from '../tasks/tasks.service';

interface RunJob {
  tenantId: string;
  conversationId: string;
  contactId: string;
  messageId: string;
  text: string;
}

interface ResumeJob {
  executionId: string;
}

type ExecutionWithRelations = Prisma.WorkflowExecutionGetPayload<{
  include: { workflow: true; contact: true; conversation: true };
}>;

const TASK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

@Injectable()
export class AutomationProcessor implements OnModuleInit {
  private readonly logger = new Logger(AutomationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly messaging: MessagingService,
    private readonly conversations: ConversationsService,
    private readonly tasks: TasksService,
  ) {}

  onModuleInit() {
    this.queue.register<RunJob>(
      QUEUES.AUTOMATION_RUN,
      async (job) => {
        await this.run(job.data);
      },
      { concurrency: 10 },
    );
    this.queue.register<ResumeJob>(
      QUEUES.AUTOMATION_RESUME,
      async (job) => {
        await this.resume(job.data);
      },
      { concurrency: 10 },
    );
  }

  private async run(data: RunJob) {
    const workflow = await this.prisma.workflow.findFirst({
      where: { tenantId: data.tenantId, status: 'ACTIVE', deletedAt: null },
      orderBy: { updatedAt: 'desc' },
    });
    if (!workflow) return;

    const graph = workflow.graph as unknown as WorkflowGraphInput;
    const validation = validateWorkflowGraph(graph);
    if (!validation.valid) {
      this.logger.warn(`Skipping invalid workflow ${workflow.id}: ${validation.errors.join('; ')}`);
      return;
    }

    const trigger = graph.nodes.find((node) => node.type === 'TRIGGER_MESSAGE_RECEIVED');
    if (!trigger) return;
    const triggerData = trigger.data as Record<string, unknown>;
    const keywords = Array.isArray(triggerData.keywords) ? (triggerData.keywords as string[]) : [];
    if (keywords.length > 0) {
      const text = (data.text ?? '').toLowerCase();
      const matchType = (triggerData.matchType as string) ?? 'ANY';
      const matches = keywords.map((keyword) => text.includes(String(keyword).toLowerCase()));
      const matched =
        matchType === 'ALL'
          ? matches.every(Boolean)
          : matchType === 'EXACT'
            ? keywords.some((keyword) => text === String(keyword).toLowerCase())
            : matches.some(Boolean);
      if (!matched) return;
    }

    const execution = await this.prisma.workflowExecution.create({
      data: {
        tenantId: data.tenantId,
        workflowId: workflow.id,
        workflowVersionId:
          (
            await this.prisma.workflowVersion.findFirst({
              where: { workflowId: workflow.id },
              orderBy: { version: 'desc' },
              select: { id: true },
            })
          )?.id ?? workflow.id,
        conversationId: data.conversationId,
        contactId: data.contactId,
        triggerMessageId: data.messageId,
        status: 'RUNNING',
        context: { text: data.text },
        currentNodeId: trigger.id,
      },
    });

    await this.executeNext(execution.id, trigger.id);
  }

  private async resume(data: ResumeJob) {
    const execution = await this.prisma.workflowExecution.findUnique({
      where: { id: data.executionId },
    });
    if (!execution || execution.status !== 'WAITING' || !execution.currentNodeId) return;
    await this.prisma.workflowExecution.update({
      where: { id: execution.id },
      data: { status: 'RUNNING', nextRunAt: null },
    });
    await this.executeNext(execution.id, execution.currentNodeId);
  }

  private async executeNext(executionId: string, currentNodeId: string) {
    const execution = await this.prisma.workflowExecution.findUnique({
      where: { id: executionId },
      include: { workflow: true, contact: true, conversation: true },
    });
    if (!execution || execution.status !== 'RUNNING') return;
    const graph = execution.workflow.graph as unknown as WorkflowGraphInput;
    const edges = graph.edges.filter((edge) => edge.source === currentNodeId);
    if (edges.length === 0) {
      await this.completeExecution(executionId, 'COMPLETED');
      return;
    }

    for (const edge of edges) {
      const nextNode = graph.nodes.find((node) => node.id === edge.target);
      if (!nextNode) continue;
      await this.prisma.workflowExecutionStep.create({
        data: {
          tenantId: execution.tenantId,
          executionId: execution.id,
          nodeId: nextNode.id,
          nodeType: nextNode.type,
          status: 'RUNNING',
        },
      });

      if (nextNode.type.startsWith('CONDITION_')) {
        const result = this.evaluateCondition(
          nextNode,
          execution.context as Record<string, unknown>,
        );
        await this.prisma.workflowExecutionStep.updateMany({
          where: { executionId: execution.id, nodeId: nextNode.id, status: 'RUNNING' },
          data: {
            status: result ? 'PASSED' : 'FAILED',
            completedAt: new Date(),
            output: { result },
          },
        });
        const branch = result ? 'true' : 'false';
        const branchEdge =
          edges.find((edge) => edge.sourceHandle === branch) ??
          (result
            ? undefined
            : (edges.find((edge) => edge.sourceHandle === 'false') ??
              edges.find((edge) => !edge.sourceHandle)));
        if (!branchEdge) {
          await this.completeExecution(executionId, 'SKIPPED');
          return;
        }
        await this.prisma.workflowExecution.update({
          where: { id: executionId },
          data: { currentNodeId: branchEdge.target },
        });
        await this.executeNext(executionId, branchEdge.target);
        return;
      }

      if (nextNode.type === 'ACTION_WAIT') {
        const data = nextNode.data as Record<string, unknown>;
        const amount = Number(data.amount ?? 60);
        const unit = String(data.unit ?? 'MINUTES');
        const multiplier = unit === 'HOURS' ? 3600000 : unit === 'DAYS' ? 86400000 : 60000;
        const delayMs = amount * multiplier;
        await this.prisma.workflowExecution.update({
          where: { id: executionId },
          data: {
            status: 'WAITING',
            currentNodeId: nextNode.id,
            nextRunAt: new Date(Date.now() + delayMs),
          },
        });
        await this.prisma.workflowExecutionStep.updateMany({
          where: { executionId: executionId, nodeId: nextNode.id, status: 'RUNNING' },
          data: { status: 'WAITING', completedAt: new Date() },
        });
        await this.queue.add(
          QUEUES.AUTOMATION_RESUME,
          'resume',
          { executionId },
          { jobId: `automation-resume:${executionId}:${Date.now()}`, delayMs, attempts: 3 },
        );
        return;
      }

      try {
        await this.executeAction(nextNode, execution);
        await this.prisma.workflowExecutionStep.updateMany({
          where: { executionId: executionId, nodeId: nextNode.id, status: 'RUNNING' },
          data: { status: 'COMPLETED', completedAt: new Date() },
        });
        const actionEdge = edges.find((edge) => edge.target === nextNode.id) ?? edge;
        await this.prisma.workflowExecution.update({
          where: { id: executionId },
          data: { currentNodeId: nextNode.id },
        });
        await this.executeNext(executionId, actionEdge.target);
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await this.prisma.workflowExecutionStep.updateMany({
          where: { executionId: executionId, nodeId: nextNode.id, status: 'RUNNING' },
          data: { status: 'FAILED', error: message, completedAt: new Date() },
        });
        await this.completeExecution(executionId, 'FAILED', message);
        return;
      }
    }
    await this.completeExecution(executionId, 'COMPLETED');
  }

  private evaluateCondition(
    node: WorkflowGraphInput['nodes'][number],
    context: Record<string, unknown>,
  ): boolean {
    const data = node.data as Record<string, unknown>;
    if (node.type === 'CONDITION_KEYWORD') {
      const keywords = Array.isArray(data.keywords) ? (data.keywords as string[]) : [];
      const text = String(context.text ?? '').toLowerCase();
      const matchType = (data.matchType as string) ?? 'ANY';
      const caseSensitive = Boolean(data.caseSensitive);
      const source = caseSensitive ? String(context.text ?? '') : text;
      const list = caseSensitive ? keywords : keywords.map((keyword) => keyword.toLowerCase());
      const matches = list.map((keyword) => source.includes(keyword));
      return matchType === 'ALL'
        ? matches.every(Boolean)
        : matchType === 'EXACT'
          ? list.some((keyword) => source === keyword)
          : matches.some(Boolean);
    }
    if (node.type === 'CONDITION_BUSINESS_HOURS') return true;
    if (node.type === 'CONDITION_TAG') return true;
    return false;
  }

  private async executeAction(
    node: WorkflowGraphInput['nodes'][number],
    execution: ExecutionWithRelations,
  ) {
    const data = node.data as Record<string, unknown>;
    if (node.type === 'ACTION_SEND_REPLY') {
      if (!execution.conversationId) throw new Error('No conversation for reply');
      await this.messaging.sendInConversation(
        execution.tenantId,
        execution.workflow.createdById ?? '',
        execution.conversationId,
        {
          type: 'TEXT',
          body: String(data.text ?? ''),
        },
      );
      return;
    }
    if (node.type === 'ACTION_ASSIGN_AGENT') {
      if (!execution.conversationId) throw new Error('No conversation for assignment');
      let userId = data.userId ? String(data.userId) : undefined;
      if (!userId && data.mode !== 'SPECIFIC') {
        const member = await this.prisma.tenantMember.findFirst({
          where: { tenantId: execution.tenantId, status: 'ACTIVE' },
          orderBy: { createdAt: 'asc' },
        });
        userId = member?.userId;
      }
      if (userId) {
        await this.conversations.update(execution.tenantId, userId, execution.conversationId, {
          assigneeId: userId,
        });
      }
      return;
    }
    if (node.type === 'ACTION_ADD_TAG') {
      if (!execution.conversationId) throw new Error('No conversation for tag');
      const tagId = String(data.tagId ?? '');
      if (tagId) {
        await this.prisma.conversationTag.upsert({
          where: { conversationId_tagId: { conversationId: execution.conversationId, tagId } },
          create: { tenantId: execution.tenantId, conversationId: execution.conversationId, tagId },
          update: {},
        });
      }
      return;
    }
    if (node.type === 'ACTION_SEND_TEMPLATE') {
      if (!execution.conversationId) throw new Error('No conversation for template');
      // Template sending requires approved template - handled via messaging service
      throw new Error('Template actions require manual dispatch in this implementation');
    }
    if (node.type === 'ACTION_CREATE_TASK') {
      const priority =
        typeof data.priority === 'string' &&
        (TASK_PRIORITIES as readonly string[]).includes(data.priority)
          ? (data.priority as (typeof TASK_PRIORITIES)[number])
          : 'NORMAL';
      await this.tasks.create(execution.tenantId, execution.workflow.createdById ?? 'system', {
        title: String(data.title ?? 'Automation task'),
        description: data.description ? String(data.description) : undefined,
        priority,
        assignedToId: data.assigneeId ? String(data.assigneeId) : undefined,
        contactId: execution.contactId ?? undefined,
        conversationId: execution.conversationId ?? undefined,
      });
      return;
    }
  }

  private async completeExecution(
    executionId: string,
    status: 'COMPLETED' | 'FAILED' | 'SKIPPED',
    error?: string,
  ) {
    await this.prisma.workflowExecution.update({
      where: { id: executionId },
      data: {
        status,
        error: error ?? null,
        completedAt: new Date(),
        currentNodeId: null,
      },
    });
  }
}
