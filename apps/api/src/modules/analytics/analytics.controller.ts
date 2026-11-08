import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { analyticsRangeQuerySchema, type AnalyticsRangeQuery } from '@wa-crm/validation';
import { CurrentTenant } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { TenantContext } from '../../common/types/authenticated-request';
import { AnalyticsService } from './analytics.service';

@ApiTags('Analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @RequirePermissions('analytics:read')
  @ApiOperation({ summary: 'Analytics overview' })
  overview(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(analyticsRangeQuerySchema)) query: AnalyticsRangeQuery,
  ) {
    return this.analytics.overview(tenant.id, query);
  }

  @Get('dashboard')
  @RequirePermissions('analytics:read')
  @ApiOperation({ summary: 'Dashboard summary' })
  dashboard(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(analyticsRangeQuerySchema)) query: AnalyticsRangeQuery,
  ) {
    return this.analytics.dashboard(tenant.id, query);
  }
}
