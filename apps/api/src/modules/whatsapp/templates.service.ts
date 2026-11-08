import { Injectable, Logger } from '@nestjs/common';
import { Prisma, type Template } from '@prisma/client';
import type { Paginated, TemplateDto } from '@wa-crm/shared-types';
import type { TemplateDraftInput, TemplateListQuery } from '@wa-crm/validation';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ApiException } from '../../common/errors/api.exception';
import { paginationArgs, paginationMeta } from '../../common/utils/pagination';
import { AuditService } from '../audit/audit.service';
import { WhatsappAccountsService } from './accounts.service';
import { ProviderFactory } from './provider/provider.factory';
import { ProviderError } from './provider/whatsapp-provider.interface';
import { env } from '../../config/env';

export function toTemplateDto(template: Template): TemplateDto {
  return {
    id: template.id,
    name: template.name,
    language: template.language,
    category: template.category,
    status: template.status,
    isLocalDraft: template.isLocalDraft,
    components: (template.components ?? []) as unknown as TemplateDto['components'],
    variables: (template.variables ?? []) as unknown as TemplateDto['variables'],
    rejectionReason: template.rejectionReason,
    providerTemplateId: template.providerTemplateId,
    syncedAt: template.syncedAt?.toISOString() ?? null,
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString(),
  };
}

@Injectable()
export class TemplatesService {
  private readonly logger = new Logger(TemplatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: WhatsappAccountsService,
    private readonly providers: ProviderFactory,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string, query: TemplateListQuery): Promise<Paginated<TemplateDto>> {
    const where: Prisma.TemplateWhereInput = {
      tenantId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [total, templates] = await this.prisma.$transaction([
      this.prisma.template.count({ where }),
      this.prisma.template.findMany({
        where,
        orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
        ...paginationArgs(query),
      }),
    ]);
    return { data: templates.map(toTemplateDto), meta: paginationMeta(total, query) };
  }

  async get(tenantId: string, id: string): Promise<TemplateDto> {
    return toTemplateDto(await this.requireTemplate(tenantId, id));
  }

  async createDraft(
    tenantId: string,
    userId: string,
    input: TemplateDraftInput,
  ): Promise<TemplateDto> {
    const duplicate = await this.prisma.template.findFirst({
      where: { tenantId, name: input.name, language: input.language, deletedAt: null },
      select: { id: true },
    });
    if (duplicate) {
      throw ApiException.conflict(
        'CONFLICT',
        'A template with this name and language already exists',
      );
    }
    const variables = deriveVariables(input.components);
    const template = await this.prisma.template.create({
      data: {
        tenantId,
        name: input.name,
        language: input.language,
        category: input.category,
        status: 'DRAFT',
        isLocalDraft: true,
        components: input.components as unknown as Prisma.InputJsonValue,
        variables: variables as unknown as Prisma.InputJsonValue,
      },
    });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'template.draft_created',
      entityType: 'Template',
      entityId: template.id,
      metadata: { name: template.name, language: template.language },
    });
    return toTemplateDto(template);
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    input: Partial<TemplateDraftInput>,
  ): Promise<TemplateDto> {
    const template = await this.requireTemplate(tenantId, id);
    if (!template.isLocalDraft) {
      throw ApiException.conflict(
        'CONFLICT',
        'Only local drafts can be edited. Synced Meta templates are read-only.',
      );
    }
    const components =
      input.components ?? (template.components as unknown as TemplateDraftInput['components']);
    const updated = await this.prisma.template.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.language !== undefined ? { language: input.language } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.components !== undefined
          ? {
              components: input.components as unknown as Prisma.InputJsonValue,
              variables: deriveVariables(components) as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
    });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'template.updated',
      entityType: 'Template',
      entityId: id,
    });
    return toTemplateDto(updated);
  }

  async remove(tenantId: string, userId: string, id: string): Promise<void> {
    const template = await this.requireTemplate(tenantId, id);
    if (!template.isLocalDraft) {
      throw ApiException.conflict(
        'CONFLICT',
        'Synced Meta templates cannot be deleted locally; disable or pause them in Meta Business Manager.',
      );
    }
    const campaigns = await this.prisma.campaign.count({
      where: { tenantId, templateId: id, deletedAt: null },
    });
    if (campaigns > 0) {
      throw ApiException.conflict('CONFLICT', 'This template is used by a campaign');
    }
    await this.prisma.template.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'template.deleted',
      entityType: 'Template',
      entityId: id,
    });
  }

  /** Submits a local draft to Meta for review. Mock provider submissions are rejected. */
  async submit(tenantId: string, userId: string, id: string): Promise<TemplateDto> {
    const template = await this.requireTemplate(tenantId, id);
    if (!template.isLocalDraft) {
      throw ApiException.conflict('CONFLICT', 'This template has already been submitted to Meta');
    }
    if (env.WHATSAPP_PROVIDER === 'mock') {
      throw new ApiException(
        'WHATSAPP_NOT_CONFIGURED',
        'Template submission is unavailable while the mock WhatsApp provider is active',
        400,
      );
    }
    const account = await this.accounts.resolveAccount(tenantId);
    const credentials = await this.accounts.requireCredentials(account);
    const provider = this.providers.get(account.provider === 'MOCK' ? 'MOCK' : 'META_CLOUD');

    try {
      const created = await provider.createTemplate(credentials, {
        name: template.name,
        language: template.language,
        category: template.category,
        components: (template.components ?? []) as unknown[],
      });
      const updated = await this.prisma.template.update({
        where: { id },
        data: {
          isLocalDraft: false,
          status: mapProviderStatus(created.status),
          providerTemplateId: created.id,
          whatsappAccountId: account.id,
          syncedAt: new Date(),
          rejectionReason: created.rejectedReason ?? null,
        },
      });
      await this.audit.log({
        tenantId,
        actorId: userId,
        action: 'template.submitted',
        entityType: 'Template',
        entityId: id,
        metadata: { providerTemplateId: created.id },
      });
      return toTemplateDto(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Template submission failed';
      const code = error instanceof ProviderError ? error.code : 'TEMPLATE_SUBMIT_FAILED';
      throw new ApiException('WHATSAPP_PROVIDER_ERROR', `${code}: ${message}`, 502);
    }
  }

  /** Pulls the authoritative template list for a WABA and upserts it locally. */
  async sync(
    tenantId: string,
    userId: string,
    accountId?: string,
  ): Promise<{ imported: number; updated: number; total: number; simulated: boolean }> {
    const account = await this.accounts.resolveAccount(tenantId, accountId);
    const credentials = await this.accounts.requireCredentials(account);
    const provider = this.providers.get(account.provider === 'MOCK' ? 'MOCK' : 'META_CLOUD');
    const remote = await provider.listTemplates(credentials);
    let imported = 0;
    let updated = 0;

    for (const item of remote) {
      const existing = await this.prisma.template.findFirst({
        where: {
          tenantId,
          OR: [{ providerTemplateId: item.id }, { name: item.name, language: item.language }],
        },
      });
      const data = {
        tenantId,
        whatsappAccountId: account.id,
        name: item.name,
        language: item.language,
        category: mapCategory(item.category),
        status: mapProviderStatus(item.status),
        isLocalDraft: false,
        components: item.components as unknown as Prisma.InputJsonValue,
        providerTemplateId: item.id,
        rejectionReason: item.rejectedReason ?? null,
        syncedAt: new Date(),
        deletedAt: null,
      } satisfies Prisma.TemplateUncheckedCreateInput;
      if (existing) {
        await this.prisma.template.update({ where: { id: existing.id }, data });
        updated += 1;
      } else {
        await this.prisma.template.create({ data });
        imported += 1;
      }
    }

    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'template.synced',
      entityType: 'Template',
      metadata: { imported, updated, accountId: account.id },
    });
    return {
      imported,
      updated,
      total: remote.length,
      simulated: provider.kind === 'MOCK',
    };
  }

  async applyProviderStatus(
    providerTemplateId: string,
    status: string,
    reason?: string,
  ): Promise<void> {
    const template = await this.prisma.template.findFirst({
      where: { providerTemplateId },
      select: { id: true },
    });
    if (!template) {
      this.logger.warn(`Received template status for unknown template ${providerTemplateId}`);
      return;
    }
    await this.prisma.template.update({
      where: { id: template.id },
      data: {
        status: mapProviderStatus(status),
        ...(reason ? { rejectionReason: reason } : {}),
        syncedAt: new Date(),
      },
    });
  }

  async requireTemplate(tenantId: string, id: string): Promise<Template> {
    const template = await this.prisma.template.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!template) throw ApiException.notFound('Template not found');
    return template;
  }
}

function deriveVariables(components: TemplateDraftInput['components']): TemplateDto['variables'] {
  const variables: TemplateDto['variables'] = [];
  let index = 0;
  for (const component of components) {
    const text = component.text ?? '';
    const placeholders = text.match(/\{\{\s*(\d+)\s*\}\}/g) ?? [];
    const examples = component.example?.body ?? component.example?.header ?? [];
    for (const placeholder of placeholders) {
      index += 1;
      const key = (placeholder.match(/\d+/) ?? [String(index)])[0] ?? String(index);
      variables.push({
        key,
        label: `Variable ${key}`,
        example: examples[Number(key) - 1] ?? `value${key}`,
      });
    }
  }
  const seen = new Set<string>();
  return variables.filter((variable) => {
    if (seen.has(variable.key)) return false;
    seen.add(variable.key);
    return true;
  });
}

export function mapProviderStatus(status: string): Template['status'] {
  const normalized = status.toUpperCase();
  if (normalized === 'APPROVED') return 'APPROVED';
  if (normalized === 'REJECTED') return 'REJECTED';
  if (normalized === 'PENDING') return 'PENDING';
  if (normalized === 'PAUSED') return 'PAUSED';
  if (normalized === 'DISABLED') return 'DISABLED';
  return 'UNKNOWN';
}

function mapCategory(category: string): Template['category'] {
  const normalized = category.toUpperCase();
  if (normalized === 'MARKETING') return 'MARKETING';
  if (normalized === 'AUTHENTICATION') return 'AUTHENTICATION';
  return 'UTILITY';
}
