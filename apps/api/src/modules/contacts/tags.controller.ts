import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { TagsService } from './tags.service';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { CurrentTenant } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { TenantContext } from '../../common/types/authenticated-request';

const createTagSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

const updateTagSchema = createTagSchema.partial();

@ApiTags('Tags')
@ApiBearerAuth()
@Controller('tags')
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Get()
  @RequirePermissions('contacts:read')
  list(@CurrentTenant() tenant: TenantContext) {
    return this.tagsService.list(tenant.id);
  }

  @Post()
  @RequirePermissions('contacts:write')
  create(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodValidationPipe(createTagSchema)) body: z.infer<typeof createTagSchema>,
  ) {
    return this.tagsService.create(tenant.id, body.name, body.color);
  }

  @Patch(':id')
  @RequirePermissions('contacts:write')
  update(
    @CurrentTenant() tenant: TenantContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateTagSchema)) body: z.infer<typeof updateTagSchema>,
  ) {
    return this.tagsService.update(tenant.id, id, body.name, body.color);
  }

  @Delete(':id')
  @RequirePermissions('contacts:write')
  async remove(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    await this.tagsService.remove(tenant.id, id);
    return { success: true };
  }
}
