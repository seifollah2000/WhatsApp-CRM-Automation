import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  profileUpdateSchema,
  tenantGeneralSettingsSchema,
  type ProfileUpdateInput,
  type TenantGeneralSettingsInput,
} from '@wa-crm/validation';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { TenantSettingsService } from './tenant-settings.service';
import { CurrentTenant, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ApiException } from '../../common/errors/api.exception';
import { AuditService } from '../audit/audit.service';
import type { AuthContext, TenantContext } from '../../common/types/authenticated-request';

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: TenantSettingsService,
    private readonly audit: AuditService,
  ) {}

  @Get('general')
  @RequirePermissions('settings:read')
  async getGeneral(@CurrentTenant() tenant: TenantContext) {
    const [record, settings] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: tenant.id },
        select: { id: true, name: true, slug: true, timezone: true, locale: true, createdAt: true },
      }),
      this.settings.get(tenant.id),
    ]);
    return { tenant: record, settings };
  }

  @Patch('general')
  @RequirePermissions('settings:manage')
  async updateGeneral(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(tenantGeneralSettingsSchema)) body: TenantGeneralSettingsInput,
  ) {
    const { name, timezone, locale, ...settingPatch } = body;
    if (name || timezone || locale) {
      await this.prisma.tenant.update({
        where: { id: tenant.id },
        data: {
          ...(name ? { name } : {}),
          ...(timezone ? { timezone } : {}),
          ...(locale ? { locale } : {}),
        },
      });
    }
    const updated = await this.settings.update(tenant.id, settingPatch);
    await this.audit.log({
      tenantId: tenant.id,
      actorId: user.userId,
      action: 'settings.general_updated',
      entityType: 'Tenant',
      entityId: tenant.id,
      metadata: { fields: Object.keys(body) },
    });
    return { success: true, settings: updated };
  }

  @Patch('profile')
  async updateProfile(
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(profileUpdateSchema)) body: ProfileUpdateInput,
  ) {
    const updated = await this.prisma.user.update({
      where: { id: user.userId },
      data: {
        name: body.name,
        ...(body.locale ? { locale: body.locale } : {}),
        ...(body.timezone ? { timezone: body.timezone } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        locale: true,
        timezone: true,
        avatarUrl: true,
        emailVerifiedAt: true,
      },
    });
    return {
      ...updated,
      emailVerified: Boolean(updated.emailVerifiedAt),
      emailVerifiedAt: updated.emailVerifiedAt?.toISOString() ?? null,
    };
  }

  @Get('profile')
  async getProfile(@CurrentUser() user: AuthContext) {
    const record = await this.prisma.user.findFirst({
      where: { id: user.userId, deletedAt: null },
      select: {
        id: true,
        name: true,
        email: true,
        locale: true,
        timezone: true,
        avatarUrl: true,
        emailVerifiedAt: true,
        createdAt: true,
      },
    });
    if (!record) throw ApiException.notFound('User not found');
    return {
      ...record,
      emailVerified: Boolean(record.emailVerifiedAt),
      emailVerifiedAt: record.emailVerifiedAt?.toISOString() ?? null,
      createdAt: record.createdAt.toISOString(),
    };
  }
}
