import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { paginationArgs, paginationMeta } from '../../common/utils/pagination';
import type { NotificationListQuery } from '@wa-crm/validation';
import type { NotificationDto, Paginated } from '@wa-crm/shared-types';

function toDto(notification: {
  id: string;
  type: string;
  title: string;
  body: string | null;
  data: unknown;
  readAt: Date | null;
  createdAt: Date;
}): NotificationDto {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    readAt: notification.readAt ? notification.readAt.toISOString() : null,
    data: (notification.data ?? null) as Record<string, unknown> | null,
    createdAt: notification.createdAt.toISOString(),
  };
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    tenantId: string,
    userId: string,
    query: NotificationListQuery,
  ): Promise<Paginated<NotificationDto>> {
    const where = {
      tenantId,
      userId,
      ...(query.type ? { type: query.type } : {}),
      ...(query.unreadOnly === 'true' ? { readAt: null } : {}),
    };
    const { skip, take } = paginationArgs(query);
    const [total, items] = await this.prisma.$transaction([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
    ]);
    return { data: items.map(toDto), meta: paginationMeta(total, query) };
  }

  async markRead(tenantId: string, userId: string, id: string): Promise<NotificationDto> {
    const notification = await this.prisma.notification.findFirst({
      where: { id, tenantId, userId },
    });
    if (!notification)
      throw new (await import('../../common/errors/api.exception')).ApiException(
        'NOT_FOUND',
        'Notification not found',
        404,
      );
    const updated = await this.prisma.notification.update({
      where: { id },
      data: { readAt: notification.readAt ?? new Date() },
    });
    return toDto(updated);
  }

  async markAllRead(tenantId: string, userId: string): Promise<{ success: true; count: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { tenantId, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { success: true, count: result.count };
  }

  async unreadCount(tenantId: string, userId: string): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({
      where: { tenantId, userId, readAt: null },
    });
    return { count };
  }
}
