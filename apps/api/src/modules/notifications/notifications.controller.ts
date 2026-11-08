import { Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { notificationListQuerySchema, type NotificationListQuery } from '@wa-crm/validation';
import { CurrentTenant, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthContext, TenantContext } from '../../common/types/authenticated-request';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @RequirePermissions('notifications:read')
  @ApiOperation({ summary: 'List notifications for the current user' })
  list(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Query(new ZodValidationPipe(notificationListQuerySchema)) query: NotificationListQuery,
  ) {
    return this.notifications.list(tenant.id, user.userId, query);
  }

  @Patch(':id/read')
  @RequirePermissions('notifications:read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  markRead(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.notifications.markRead(tenant.id, user.userId, id);
  }

  @Post('read-all')
  @RequirePermissions('notifications:read')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  markAllRead(@CurrentTenant() tenant: TenantContext, @CurrentUser() user: AuthContext) {
    return this.notifications.markAllRead(tenant.id, user.userId);
  }

  @Get('unread-count')
  @RequirePermissions('notifications:read')
  @ApiOperation({ summary: 'Unread notification count' })
  unreadCount(@CurrentTenant() tenant: TenantContext, @CurrentUser() user: AuthContext) {
    return this.notifications.unreadCount(tenant.id, user.userId);
  }
}
