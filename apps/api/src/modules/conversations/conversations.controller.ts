import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  conversationListQuerySchema,
  conversationMessagesQuerySchema,
  conversationUpdateSchema,
  internalNoteSchema,
  messageSendSchema,
  type ConversationListQuery,
  type ConversationMessagesQuery,
  type ConversationUpdateInput,
  type MessageSendInput,
} from '@wa-crm/validation';
import { CurrentTenant, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthContext, TenantContext } from '../../common/types/authenticated-request';
import { env } from '../../config/env';
import { ConversationsService, type UploadedMediaFile } from './conversations.service';

@ApiTags('Inbox')
@ApiBearerAuth()
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  @RequirePermissions('inbox:read')
  @ApiOperation({ summary: 'List tenant conversations with filters and unread counts' })
  list(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Query(new ZodValidationPipe(conversationListQuerySchema)) query: ConversationListQuery,
  ) {
    return this.conversations.list(tenant.id, user.userId, query);
  }

  @Get(':id')
  @RequirePermissions('inbox:read')
  @ApiOperation({ summary: 'Get a conversation, recent messages, notes and service window' })
  get(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.conversations.get(tenant.id, id);
  }

  @Get(':id/messages')
  @RequirePermissions('inbox:read')
  @ApiOperation({ summary: 'Page older messages with a timestamp cursor' })
  messages(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(conversationMessagesQuerySchema)) query: ConversationMessagesQuery,
  ) {
    return this.conversations.listMessages(tenant.id, id, query);
  }

  @Patch(':id')
  @RequirePermissions('conversations:manage')
  @ApiOperation({ summary: 'Update status, priority, assignee or labels' })
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(conversationUpdateSchema)) body: ConversationUpdateInput,
  ) {
    return this.conversations.update(tenant.id, user.userId, id, body);
  }

  @Post(':id/assign')
  @RequirePermissions('inbox:assign')
  @ApiOperation({ summary: 'Assign to yourself, a team member, or the least-busy agent' })
  assign(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body() body: { assigneeId?: string | null },
  ) {
    if (body.assigneeId === undefined || body.assigneeId === null) {
      return this.conversations.autoAssign(tenant.id, user.userId, id);
    }
    return this.conversations.update(tenant.id, user.userId, id, {
      assigneeId: body.assigneeId,
    });
  }

  @Post(':id/read')
  @RequirePermissions('inbox:read')
  @ApiOperation({ summary: 'Reset the unread counter' })
  markRead(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.conversations.markRead(tenant.id, id);
  }

  @Post(':id/messages')
  @RequirePermissions('inbox:write')
  @ApiOperation({ summary: 'Send text, media by URL, or an approved template' })
  send(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(messageSendSchema)) body: MessageSendInput,
  ) {
    return this.conversations.sendMessage(tenant.id, user.userId, id, body);
  }

  @Post(':id/notes')
  @RequirePermissions('inbox:write')
  @ApiOperation({ summary: 'Add an internal note (never sent to WhatsApp)' })
  note(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(internalNoteSchema)) body: { body: string },
  ) {
    return this.conversations.addNote(tenant.id, user.userId, id, body.body);
  }

  @Post(':id/media')
  @RequirePermissions('inbox:write')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload and send an attachment in the conversation' })
  media(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @UploadedFile() file: UploadedMediaFile | undefined,
    @Body() body: { caption?: string; clientMessageId?: string },
  ) {
    if (!file) throw new BadRequestException('Attachment file is required');
    return this.conversations.sendMediaUpload(
      tenant.id,
      user.userId,
      id,
      file,
      body.caption,
      body.clientMessageId,
    );
  }
}
