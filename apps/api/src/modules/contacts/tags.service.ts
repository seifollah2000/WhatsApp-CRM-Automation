import { Injectable } from '@nestjs/common';
import type { Tag } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ApiException } from '../../common/errors/api.exception';

const PALETTE = [
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#dc2626',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#0891b2',
  '#4f46e5',
  '#9333ea',
];

function colorFor(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % PALETTE.length;
  }
  return PALETTE[hash] ?? PALETTE[0] ?? '#64748b';
}

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string) {
    const tags = await this.prisma.tag.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
      include: { _count: { select: { contacts: true, conversations: true } } },
    });
    return tags.map((tag) => ({
      id: tag.id,
      name: tag.name,
      color: tag.color,
      contactsCount: tag._count.contacts,
      conversationsCount: tag._count.conversations,
    }));
  }

  async create(tenantId: string, name: string, color?: string): Promise<Tag> {
    const existing = await this.prisma.tag.findUnique({
      where: { tenantId_name: { tenantId, name } },
    });
    if (existing) throw ApiException.conflict('CONFLICT', 'A tag with this name already exists');
    return this.prisma.tag.create({
      data: { tenantId, name, color: color ?? colorFor(name) },
    });
  }

  async update(tenantId: string, id: string, name?: string, color?: string): Promise<Tag> {
    const tag = await this.prisma.tag.findFirst({ where: { id, tenantId } });
    if (!tag) throw ApiException.notFound('Tag not found');
    return this.prisma.tag.update({
      where: { id },
      data: {
        ...(name ? { name } : {}),
        ...(color ? { color } : {}),
      },
    });
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const tag = await this.prisma.tag.findFirst({ where: { id, tenantId } });
    if (!tag) throw ApiException.notFound('Tag not found');
    await this.prisma.tag.delete({ where: { id } });
  }

  /** Resolves tag names to ids, creating missing tags for the tenant. */
  async resolveNames(tenantId: string, names: string[]): Promise<string[]> {
    const unique = [...new Set(names.map((name) => name.trim()).filter(Boolean))].slice(0, 20);
    const ids: string[] = [];
    for (const name of unique) {
      const tag = await this.prisma.tag.upsert({
        where: { tenantId_name: { tenantId, name } },
        create: { tenantId, name, color: colorFor(name) },
        update: {},
      });
      ids.push(tag.id);
    }
    return ids;
  }
}
