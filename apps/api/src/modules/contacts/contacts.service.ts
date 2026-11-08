import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ContactDetailDto, ContactDto, Paginated } from '@wa-crm/shared-types';
import type { ContactCreateInput, ContactListQuery, ContactUpdateInput } from '@wa-crm/validation';
import { stringify } from 'csv-stringify/sync';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ApiException } from '../../common/errors/api.exception';
import { normalizePhone } from '../../common/utils/phone';
import { paginationArgs, paginationMeta } from '../../common/utils/pagination';
import { AuditService } from '../audit/audit.service';
import { TenantSettingsService } from '../settings/tenant-settings.service';
import { CONTACT_CSV_HEADERS, contactCsvRow, toContactDto } from './contact.mapper';
import { TagsService } from './tags.service';

@Injectable()
export class ContactsService {
  private readonly include = {
    tags: { include: { tag: true } },
  } satisfies Prisma.ContactInclude;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: TenantSettingsService,
    private readonly tags: TagsService,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string, query: ContactListQuery): Promise<Paginated<ContactDto>> {
    const where: Prisma.ContactWhereInput = {
      tenantId,
      deletedAt: null,
      ...(query.archived === 'true'
        ? { archivedAt: { not: null } }
        : query.archived === 'false'
          ? { archivedAt: null }
          : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { company: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.tag
        ? { tags: { some: { tag: { OR: [{ id: query.tag }, { name: query.tag }] } } } }
        : {}),
      ...(query.consentStatus ? { consentStatus: query.consentStatus } : {}),
      ...(query.source ? { source: query.source } : {}),
    };

    const [total, contacts] = await this.prisma.$transaction([
      this.prisma.contact.count({ where }),
      this.prisma.contact.findMany({
        where,
        include: this.include,
        orderBy: { [query.sortBy]: query.sortOrder },
        ...paginationArgs(query),
      }),
    ]);

    return {
      data: contacts.map((contact) => toContactDto(contact)),
      meta: paginationMeta(total, query),
    };
  }

  async getDetail(tenantId: string, id: string): Promise<ContactDetailDto> {
    const contact = await this.prisma.contact.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: this.include,
    });
    if (!contact) throw ApiException.notFound('Contact not found');

    const [totalMessages, inboundMessages, outboundMessages, conversationCount] =
      await this.prisma.$transaction([
        this.prisma.message.count({ where: { tenantId, contactId: id } }),
        this.prisma.message.count({ where: { tenantId, contactId: id, direction: 'INBOUND' } }),
        this.prisma.message.count({ where: { tenantId, contactId: id, direction: 'OUTBOUND' } }),
        this.prisma.conversation.count({ where: { tenantId, contactId: id, deletedAt: null } }),
      ]);

    return {
      ...toContactDto(contact),
      stats: { totalMessages, inboundMessages, outboundMessages, conversationCount },
    };
  }

  async getTimeline(tenantId: string, id: string) {
    const contact = await this.prisma.contact.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { id: true, name: true, createdAt: true },
    });
    if (!contact) throw ApiException.notFound('Contact not found');

    const [conversations, messages, campaignRecipients, tasks] = await this.prisma.$transaction([
      this.prisma.conversation.findMany({
        where: { tenantId, contactId: id },
        orderBy: { updatedAt: 'desc' },
        take: 20,
        select: {
          id: true,
          status: true,
          priority: true,
          lastMessageAt: true,
          createdAt: true,
          whatsappAccount: { select: { id: true, name: true } },
        },
      }),
      this.prisma.message.findMany({
        where: { tenantId, contactId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          conversationId: true,
          direction: true,
          type: true,
          status: true,
          body: true,
          createdAt: true,
          sender: { select: { id: true, name: true } },
        },
      }),
      this.prisma.campaignRecipient.findMany({
        where: { tenantId, contactId: id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          status: true,
          createdAt: true,
          campaign: { select: { id: true, name: true } },
        },
      }),
      this.prisma.task.findMany({
        where: { tenantId, contactId: id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          title: true,
          status: true,
          dueAt: true,
          createdAt: true,
          assignedTo: { select: { id: true, name: true } },
        },
      }),
    ]);

    const timeline = [
      ...messages.map((message) => ({
        id: `message:${message.id}`,
        kind: 'MESSAGE' as const,
        occurredAt: message.createdAt.toISOString(),
        title: `${message.direction === 'INBOUND' ? 'Received' : 'Sent'} ${message.type.toLowerCase()} message`,
        description: message.body?.slice(0, 180) ?? null,
        metadata: {
          conversationId: message.conversationId,
          status: message.status,
          sender: message.sender?.name ?? null,
        },
      })),
      ...conversations.map((conversation) => ({
        id: `conversation:${conversation.id}`,
        kind: 'CONVERSATION' as const,
        occurredAt: (conversation.lastMessageAt ?? conversation.createdAt).toISOString(),
        title: `Conversation ${conversation.status.toLowerCase()}`,
        description: conversation.whatsappAccount.name,
        metadata: { conversationId: conversation.id, priority: conversation.priority },
      })),
      ...campaignRecipients.map((recipient) => ({
        id: `campaign:${recipient.id}`,
        kind: 'CAMPAIGN' as const,
        occurredAt: recipient.createdAt.toISOString(),
        title: `Campaign recipient ${recipient.status.toLowerCase()}`,
        description: recipient.campaign.name,
        metadata: { campaignId: recipient.campaign.id },
      })),
      ...tasks.map((task) => ({
        id: `task:${task.id}`,
        kind: 'TASK' as const,
        occurredAt: task.createdAt.toISOString(),
        title: task.title,
        description: task.assignedTo ? `Assigned to ${task.assignedTo.name}` : 'Unassigned',
        metadata: {
          taskId: task.id,
          status: task.status,
          dueAt: task.dueAt?.toISOString() ?? null,
        },
      })),
    ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

    return { contact, timeline };
  }

  async create(tenantId: string, userId: string, input: ContactCreateInput): Promise<ContactDto> {
    const phone = normalizePhone(input.phone);
    const settings = await this.settings.get(tenantId);
    const tagIds = input.tags?.length ? await this.tags.resolveNames(tenantId, input.tags) : [];
    const consentStatus = input.consentStatus ?? settings.defaultConsentStatus;
    const now = new Date();

    const contact = await this.prisma.$transaction(async (tx) => {
      await this.assertUniquePhone(tx, tenantId, phone, settings.allowDuplicatePhones);
      return tx.contact.create({
        data: {
          tenantId,
          name: input.name,
          phone,
          email: input.email || null,
          company: input.company || null,
          notes: input.notes || null,
          source: input.source || null,
          consentStatus,
          consentAt: consentStatus !== 'UNKNOWN' ? now : null,
          consentSource: input.consentSource ?? (consentStatus !== 'UNKNOWN' ? 'manual' : null),
          customFields: (input.customFields ?? {}) as Prisma.InputJsonValue,
          createdById: userId,
          tags: { create: tagIds.map((tagId) => ({ tenantId, tagId })) },
        },
        include: this.include,
      });
    });

    await this.syncSuppression(tenantId, phone, consentStatus);
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'contact.created',
      entityType: 'Contact',
      entityId: contact.id,
      metadata: { source: input.source ?? null },
    });
    return toContactDto(contact);
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    input: ContactUpdateInput,
  ): Promise<ContactDto> {
    const existing = await this.prisma.contact.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: this.include,
    });
    if (!existing) throw ApiException.notFound('Contact not found');
    const settings = await this.settings.get(tenantId);
    const phone = input.phone ? normalizePhone(input.phone) : existing.phone;
    const tagIds =
      input.tags !== undefined ? await this.tags.resolveNames(tenantId, input.tags) : undefined;

    const consentChanged =
      input.consentStatus !== undefined && input.consentStatus !== existing.consentStatus;

    const contact = await this.prisma.$transaction(async (tx) => {
      if (phone !== existing.phone) {
        await this.assertUniquePhone(tx, tenantId, phone, settings.allowDuplicatePhones, id);
      }
      return tx.contact.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.phone !== undefined ? { phone } : {}),
          ...(input.email !== undefined ? { email: input.email || null } : {}),
          ...(input.company !== undefined ? { company: input.company || null } : {}),
          ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
          ...(input.source !== undefined ? { source: input.source || null } : {}),
          ...(input.consentStatus !== undefined
            ? {
                consentStatus: input.consentStatus,
                consentAt: consentChanged ? new Date() : undefined,
                consentSource: input.consentSource ?? (consentChanged ? 'manual' : undefined),
              }
            : {}),
          ...(input.customFields !== undefined
            ? { customFields: input.customFields as Prisma.InputJsonValue }
            : {}),
          ...(input.archived !== undefined
            ? { archivedAt: input.archived ? new Date() : null }
            : {}),
          ...(tagIds !== undefined
            ? { tags: { deleteMany: {}, create: tagIds.map((tagId) => ({ tenantId, tagId })) } }
            : {}),
        },
        include: this.include,
      });
    });

    await this.syncSuppression(tenantId, phone, contact.consentStatus);
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: input.archived === true ? 'contact.archived' : 'contact.updated',
      entityType: 'Contact',
      entityId: id,
      metadata: { fields: Object.keys(input) },
    });
    return toContactDto(contact);
  }

  async remove(tenantId: string, userId: string, id: string): Promise<void> {
    const existing = await this.prisma.contact.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw ApiException.notFound('Contact not found');
    await this.prisma.contact.update({
      where: { id },
      data: { deletedAt: new Date(), archivedAt: new Date() },
    });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'contact.deleted',
      entityType: 'Contact',
      entityId: id,
    });
  }

  async exportCsv(tenantId: string, userId: string, query: ContactListQuery): Promise<string> {
    const contacts = await this.prisma.contact.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(query.archived === 'true'
          ? { archivedAt: { not: null } }
          : query.archived === 'false'
            ? { archivedAt: null }
            : {}),
        ...(query.consentStatus ? { consentStatus: query.consentStatus } : {}),
        ...(query.source ? { source: query.source } : {}),
        ...(query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                { phone: { contains: query.search } },
                { email: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: this.include,
      orderBy: { createdAt: 'desc' },
      take: 10_000,
    });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'contact.exported',
      entityType: 'Contact',
      metadata: { count: contacts.length },
    });
    const csv = stringify([
      CONTACT_CSV_HEADERS,
      ...contacts.map((contact) => contactCsvRow(contact)),
    ]);
    return `\uFEFF${csv}`;
  }

  async assertContactInTenant(tenantId: string, contactId: string) {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, tenantId, deletedAt: null },
      include: this.include,
    });
    if (!contact) throw ApiException.notFound('Contact not found');
    return contact;
  }

  private async assertUniquePhone(
    tx: Prisma.TransactionClient,
    tenantId: string,
    phone: string,
    allowDuplicates: boolean,
    excludeId?: string,
  ): Promise<void> {
    if (allowDuplicates) return;
    // Serialize concurrent inserts for the same tenant/phone pair.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${tenantId}:${phone}`}))`;
    const duplicate = await tx.contact.findFirst({
      where: {
        tenantId,
        phone,
        deletedAt: null,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true, name: true },
    });
    if (duplicate) {
      throw new ApiException(
        'DUPLICATE_CONTACT',
        `A contact with this phone number already exists (${duplicate.name})`,
        409,
      );
    }
  }

  private async syncSuppression(
    tenantId: string,
    phone: string,
    consentStatus: string,
  ): Promise<void> {
    if (consentStatus === 'OPTED_OUT') {
      await this.prisma.suppressionEntry.upsert({
        where: { tenantId_phone: { tenantId, phone } },
        create: { tenantId, phone, reason: 'CONTACT_OPT_OUT', source: 'contact' },
        update: { reason: 'CONTACT_OPT_OUT' },
      });
    } else if (consentStatus === 'OPTED_IN') {
      await this.prisma.suppressionEntry.deleteMany({ where: { tenantId, phone } });
    }
  }
}
