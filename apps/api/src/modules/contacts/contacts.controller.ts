import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  contactCreateSchema,
  contactListQuerySchema,
  contactUpdateSchema,
  type ContactCreateInput,
  type ContactListQuery,
  type ContactUpdateInput,
} from '@wa-crm/validation';
import { ContactsService } from './contacts.service';
import { ContactImportService, type UploadedCsvFile } from './contact-import.service';
import { CurrentTenant, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthContext, TenantContext } from '../../common/types/authenticated-request';

@ApiTags('Contacts')
@ApiBearerAuth()
@Controller('contacts')
export class ContactsController {
  constructor(
    private readonly contactsService: ContactsService,
    private readonly importService: ContactImportService,
  ) {}

  @Get()
  @RequirePermissions('contacts:read')
  @ApiOperation({ summary: 'List, search, filter and paginate contacts' })
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(contactListQuerySchema)) query: ContactListQuery,
  ) {
    return this.contactsService.list(tenant.id, query);
  }

  @Get('export')
  @RequirePermissions('contacts:export')
  @ApiOperation({ summary: 'Export the filtered contact list as CSV' })
  async exportCsv(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Query(new ZodValidationPipe(contactListQuerySchema)) query: ContactListQuery,
    @Res() response: Response,
  ): Promise<void> {
    const csv = await this.contactsService.exportCsv(tenant.id, user.userId, query);
    const filename = `contacts-${new Date().toISOString().slice(0, 10)}.csv`;
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    response.send(csv);
  }

  @Post('import/preview')
  @RequirePermissions('contacts:import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Validate a CSV import and report duplicates before committing' })
  preview(
    @CurrentTenant() tenant: TenantContext,
    @UploadedFile() file: UploadedCsvFile | undefined,
  ) {
    return this.importService.preview(tenant.id, this.requireFile(file));
  }

  @Post('import')
  @RequirePermissions('contacts:import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Import contacts from a validated CSV file' })
  import(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @UploadedFile() file: UploadedCsvFile | undefined,
  ) {
    return this.importService.commit(tenant.id, user.userId, this.requireFile(file));
  }

  @Post()
  @RequirePermissions('contacts:write')
  @ApiOperation({ summary: 'Create a contact' })
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(contactCreateSchema)) body: ContactCreateInput,
  ) {
    return this.contactsService.create(tenant.id, user.userId, body);
  }

  @Get(':id')
  @RequirePermissions('contacts:read')
  @ApiOperation({ summary: 'Get a contact with message statistics' })
  get(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.contactsService.getDetail(tenant.id, id);
  }

  @Get(':id/timeline')
  @RequirePermissions('contacts:read')
  @ApiOperation({
    summary: 'Unified contact timeline: messages, conversations, campaigns and tasks',
  })
  timeline(@CurrentTenant() tenant: TenantContext, @Param('id') id: string) {
    return this.contactsService.getTimeline(tenant.id, id);
  }

  @Patch(':id')
  @RequirePermissions('contacts:write')
  @ApiOperation({ summary: 'Update a contact' })
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(contactUpdateSchema)) body: ContactUpdateInput,
  ) {
    return this.contactsService.update(tenant.id, user.userId, id, body);
  }

  @Delete(':id')
  @RequirePermissions('contacts:write')
  @ApiOperation({ summary: 'Soft-delete a contact' })
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    await this.contactsService.remove(tenant.id, user.userId, id);
    return { success: true };
  }

  private requireFile(file: UploadedCsvFile | undefined): UploadedCsvFile {
    if (!file) {
      throw new BadRequestException('CSV file is required');
    }
    return file;
  }
}
