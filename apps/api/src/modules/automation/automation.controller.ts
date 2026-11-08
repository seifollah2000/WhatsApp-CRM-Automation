import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  workflowCreateSchema,
  workflowExecutionListQuerySchema,
  workflowListQuerySchema,
  workflowTestSchema,
  workflowUpdateSchema,
  type WorkflowCreateInput,
  type WorkflowExecutionListQuery,
  type WorkflowListQuery,
  type WorkflowTestInput,
  type WorkflowUpdateInput,
} from '@wa-crm/validation';
import { CurrentTenant, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthContext, TenantContext } from '../../common/types/authenticated-request';
import { AutomationService } from './automation.service';

@ApiTags('Automation')
@ApiBearerAuth()
@Controller('automation')
export class AutomationController {
  constructor(private readonly automation: AutomationService) {}

  @Get()
  @RequirePermissions('automation:read')
  @ApiOperation({ summary: 'List workflows' })
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(workflowListQuerySchema)) query: WorkflowListQuery,
  ) {
    return this.automation.list(tenant.id, query);
  }

  @Post()
  @RequirePermissions('automation:write')
  @ApiOperation({ summary: 'Create a workflow' })
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(workflowCreateSchema)) body: WorkflowCreateInput,
  ) {
    return this.automation.create(tenant.id, user.userId, body);
  }

  @Get(':id')
  @RequirePermissions('automation:read')
  @ApiOperation({ summary: 'Get a workflow' })
  get(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.automation.get(tenant.id, id);
  }

  @Patch(':id')
  @RequirePermissions('automation:write')
  @ApiOperation({ summary: 'Update a workflow' })
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(workflowUpdateSchema)) body: WorkflowUpdateInput,
  ) {
    return this.automation.update(tenant.id, user.userId, id, body);
  }

  @Post(':id/publish')
  @RequirePermissions('automation:write')
  @ApiOperation({ summary: 'Publish a workflow (activate)' })
  publish(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.automation.publish(tenant.id, user.userId, id);
  }

  @Post(':id/unpublish')
  @RequirePermissions('automation:write')
  @ApiOperation({ summary: 'Unpublish a workflow (deactivate)' })
  unpublish(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.automation.unpublish(tenant.id, user.userId, id);
  }

  @Post(':id/test')
  @RequirePermissions('automation:write')
  @ApiOperation({ summary: 'Test a workflow against sample input (dry run)' })
  test(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(workflowTestSchema)) body: WorkflowTestInput,
  ) {
    return this.automation.test(tenant.id, id, body);
  }

  @Get('executions/list')
  @RequirePermissions('automation:read')
  @ApiOperation({ summary: 'List workflow executions' })
  listExecutions(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(workflowExecutionListQuerySchema))
    query: WorkflowExecutionListQuery,
  ) {
    return this.automation.listExecutions(tenant.id, query);
  }

  @Get('executions/:id')
  @RequirePermissions('automation:read')
  @ApiOperation({ summary: 'Get workflow execution details with steps' })
  getExecution(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.automation.getExecution(tenant.id, id);
  }

  @Delete(':id')
  @RequirePermissions('automation:write')
  @ApiOperation({ summary: 'Delete a workflow' })
  remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.automation.remove(tenant.id, user.userId, id);
  }
}
