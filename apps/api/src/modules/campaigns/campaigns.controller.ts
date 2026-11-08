import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  campaignAudienceSchema,
  campaignCreateSchema,
  campaignListQuerySchema,
  campaignRecipientQuerySchema,
  campaignUpdateSchema,
  type CampaignAudienceInput,
  type CampaignCreateInput,
  type CampaignListQuery,
  type CampaignRecipientQuery,
  type CampaignUpdateInput,
} from '@wa-crm/validation';
import { CurrentTenant, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthContext, TenantContext } from '../../common/types/authenticated-request';
import { CampaignsService } from './campaigns.service';

@ApiTags('Campaigns')
@ApiBearerAuth()
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @RequirePermissions('campaigns:read')
  @ApiOperation({ summary: 'List campaigns with delivery counters' })
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(campaignListQuerySchema)) query: CampaignListQuery,
  ) {
    return this.campaigns.list(tenant.id, query);
  }

  @Post('audience/preview')
  @RequirePermissions('campaigns:read')
  @ApiOperation({ summary: 'Preview the opt-in audience for a filter before sending' })
  preview(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(campaignAudienceSchema)) body: CampaignAudienceInput,
  ) {
    return this.campaigns.previewAudience(tenant.id, body);
  }

  @Get(':id')
  @RequirePermissions('campaigns:read')
  @ApiOperation({ summary: 'Get a campaign with live recipient statistics' })
  get(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.campaigns.get(tenant.id, id);
  }

  @Get(':id/recipients')
  @RequirePermissions('campaigns:read')
  @ApiOperation({ summary: 'List per-recipient campaign delivery status' })
  recipients(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Query(new ZodValidationPipe(campaignRecipientQuerySchema)) query: CampaignRecipientQuery,
  ) {
    return this.campaigns.recipients(tenant.id, id, query.page, query.pageSize);
  }

  @Post()
  @RequirePermissions('campaigns:write')
  @ApiOperation({ summary: 'Create a draft or scheduled template campaign' })
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(campaignCreateSchema)) body: CampaignCreateInput,
  ) {
    return this.campaigns.create(tenant.id, user.userId, body);
  }

  @Patch(':id')
  @RequirePermissions('campaigns:write')
  @ApiOperation({ summary: 'Edit a draft, scheduled or paused campaign' })
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(campaignUpdateSchema)) body: CampaignUpdateInput,
  ) {
    return this.campaigns.update(tenant.id, user.userId, id, body);
  }

  @Delete(':id')
  @RequirePermissions('campaigns:write')
  @ApiOperation({ summary: 'Soft-delete a campaign that is not running' })
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    await this.campaigns.remove(tenant.id, user.userId, id);
    return { success: true };
  }

  @Post(':id/start')
  @RequirePermissions('campaigns:send')
  @ApiOperation({ summary: 'Materialise the audience and begin rate-limited sending' })
  start(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.campaigns.start(tenant.id, user.userId, id);
  }

  @Post(':id/pause')
  @RequirePermissions('campaigns:send')
  @ApiOperation({ summary: 'Pause a campaign; queued recipients are held' })
  pause(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.campaigns.pause(tenant.id, user.userId, id);
  }

  @Post(':id/resume')
  @RequirePermissions('campaigns:send')
  @ApiOperation({ summary: 'Resume a paused campaign' })
  resume(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.campaigns.resume(tenant.id, user.userId, id);
  }

  @Post(':id/cancel')
  @RequirePermissions('campaigns:send')
  @ApiOperation({ summary: 'Cancel remaining recipients without deleting history' })
  cancel(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.campaigns.cancel(tenant.id, user.userId, id);
  }
}
