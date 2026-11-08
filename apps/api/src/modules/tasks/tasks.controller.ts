import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  taskCreateSchema,
  taskListQuerySchema,
  taskUpdateSchema,
  type TaskCreateInput,
  type TaskListQuery,
  type TaskUpdateInput,
} from '@wa-crm/validation';
import { CurrentTenant, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthContext, TenantContext } from '../../common/types/authenticated-request';
import { TasksService } from './tasks.service';

@ApiTags('Tasks')
@ApiBearerAuth()
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @RequirePermissions('tasks:read')
  @ApiOperation({ summary: 'List tasks' })
  list(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Query(new ZodValidationPipe(taskListQuerySchema)) query: TaskListQuery,
  ) {
    return this.tasks.list(tenant.id, user.userId, query);
  }

  @Post()
  @RequirePermissions('tasks:write')
  @ApiOperation({ summary: 'Create a task' })
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(taskCreateSchema)) body: TaskCreateInput,
  ) {
    return this.tasks.create(tenant.id, user.userId, body);
  }

  @Get(':id')
  @RequirePermissions('tasks:read')
  @ApiOperation({ summary: 'Get a task' })
  get(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.tasks.get(tenant.id, id);
  }

  @Patch(':id')
  @RequirePermissions('tasks:write')
  @ApiOperation({ summary: 'Update a task' })
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(taskUpdateSchema)) body: TaskUpdateInput,
  ) {
    return this.tasks.update(tenant.id, user.userId, id, body);
  }

  @Delete(':id')
  @RequirePermissions('tasks:write')
  @ApiOperation({ summary: 'Delete a task' })
  remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    return this.tasks.remove(tenant.id, user.userId, id);
  }
}
