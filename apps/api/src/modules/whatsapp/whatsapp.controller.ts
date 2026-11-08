import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  templateDraftSchema,
  templateListQuerySchema,
  whatsappAccountSchema,
  whatsappAccountUpdateSchema,
  whatsappTestSchema,
  type TemplateDraftInput,
  type TemplateListQuery,
  type WhatsappAccountInput,
} from '@wa-crm/validation';
import { CurrentTenant, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthContext, TenantContext } from '../../common/types/authenticated-request';
import { WhatsappAccountsService } from './accounts.service';
import { MessagingService } from './messaging.service';
import { TemplatesService } from './templates.service';

@ApiTags('WhatsApp')
@ApiBearerAuth()
@Controller('whatsapp/accounts')
export class WhatsappAccountsController {
  constructor(
    private readonly accounts: WhatsappAccountsService,
    private readonly messaging: MessagingService,
  ) {}

  @Get()
  @RequirePermissions('whatsapp:read')
  @ApiOperation({ summary: 'List connected WhatsApp Business accounts' })
  list(@CurrentTenant() tenant: TenantContext) {
    return this.accounts.list(tenant.id);
  }

  @Get(':id')
  @RequirePermissions('whatsapp:read')
  @ApiOperation({ summary: 'Get a WhatsApp account without exposing secrets' })
  get(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.accounts.get(tenant.id, id);
  }

  @Post()
  @RequirePermissions('whatsapp:manage')
  @ApiOperation({ summary: 'Connect a Meta WhatsApp Business account' })
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(whatsappAccountSchema)) body: WhatsappAccountInput,
  ) {
    return this.accounts.create(tenant.id, user.userId, body);
  }

  @Patch(':id')
  @RequirePermissions('whatsapp:manage')
  @ApiOperation({ summary: 'Update credentials, webhook token or defaults' })
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(whatsappAccountUpdateSchema)) body: Partial<WhatsappAccountInput>,
  ) {
    return this.accounts.update(tenant.id, user.userId, id, body);
  }

  @Post(':id/verify')
  @RequirePermissions('whatsapp:manage')
  @ApiOperation({ summary: 'Verify credentials against Meta (or the labelled mock adapter)' })
  verify(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.accounts.verify(tenant.id, user.userId, id);
  }

  @Post(':id/test')
  @RequirePermissions('whatsapp:manage')
  @ApiOperation({ summary: 'Send a test text and surface the real provider result' })
  test(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(whatsappTestSchema)) body: { to: string; body: string },
  ) {
    return this.messaging.sendTest(tenant.id, user.userId, id, body.to, body.body);
  }

  @Delete(':id')
  @RequirePermissions('whatsapp:manage')
  @ApiOperation({ summary: 'Remove a WhatsApp account after its conversations are resolved' })
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    await this.accounts.remove(tenant.id, user.userId, id);
    return { success: true };
  }
}

@ApiTags('Templates')
@ApiBearerAuth()
@Controller('templates')
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Get()
  @RequirePermissions('templates:read')
  @ApiOperation({ summary: 'List local drafts and synced Meta templates' })
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(templateListQuerySchema)) query: TemplateListQuery,
  ) {
    return this.templates.list(tenant.id, query);
  }

  @Get(':id')
  @RequirePermissions('templates:read')
  get(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.templates.get(tenant.id, id);
  }

  @Post()
  @RequirePermissions('templates:write')
  @ApiOperation({ summary: 'Create a local template draft (not yet submitted to Meta)' })
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(templateDraftSchema)) body: TemplateDraftInput,
  ) {
    return this.templates.createDraft(tenant.id, user.userId, body);
  }

  @Patch(':id')
  @RequirePermissions('templates:write')
  @ApiOperation({ summary: 'Edit a local template draft' })
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(templateDraftSchema.partial())) body: Partial<TemplateDraftInput>,
  ) {
    return this.templates.update(tenant.id, user.userId, id, body);
  }

  @Post(':id/submit')
  @RequirePermissions('templates:write')
  @ApiOperation({ summary: 'Submit a draft to Meta for review' })
  submit(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.templates.submit(tenant.id, user.userId, id);
  }

  @Post('sync')
  @RequirePermissions('templates:sync')
  @ApiOperation({ summary: 'Sync approved templates from the Meta WABA' })
  sync(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Query('accountId') accountId?: string,
  ) {
    return this.templates.sync(tenant.id, user.userId, accountId);
  }

  @Delete(':id')
  @RequirePermissions('templates:write')
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    await this.templates.remove(tenant.id, user.userId, id);
    return { success: true };
  }
}
