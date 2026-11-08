import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  teamInviteSchema,
  teamUpdateSchema,
  type TeamInviteInput,
  type TeamUpdateInput,
} from '@wa-crm/validation';
import { TeamService } from './team.service';
import {
  CurrentMembership,
  CurrentTenant,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/metadata.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type {
  AuthContext,
  MembershipContext,
  TenantContext,
} from '../../common/types/authenticated-request';

const availabilitySchema = z.object({
  availability: z.enum(['ONLINE', 'AWAY', 'OFFLINE']),
});

@ApiTags('Team')
@ApiBearerAuth()
@Controller('team')
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  @Get()
  @RequirePermissions('team:read')
  list(@CurrentTenant() tenant: TenantContext) {
    return this.teamService.list(tenant.id);
  }

  @Post('invitations')
  @RequirePermissions('team:manage')
  invite(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @CurrentMembership() membership: MembershipContext,
    @Body(new ZodValidationPipe(teamInviteSchema)) body: TeamInviteInput,
  ) {
    return this.teamService.invite(tenant.id, user.userId, membership.role, body);
  }

  @Get('invitations')
  @RequirePermissions('team:read')
  listInvitations(@CurrentTenant() tenant: TenantContext) {
    return this.teamService.listInvitations(tenant.id);
  }

  @Delete('invitations/:id')
  @RequirePermissions('team:manage')
  async revokeInvitation(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Param('id') id: string,
  ) {
    await this.teamService.revokeInvitation(tenant.id, user.userId, id);
    return { success: true };
  }

  @Patch('me/availability')
  async setAvailability(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @Body(new ZodValidationPipe(availabilitySchema)) body: z.infer<typeof availabilitySchema>,
  ) {
    await this.teamService.setOwnAvailability(tenant.id, user.userId, body.availability);
    return { success: true };
  }

  @Patch(':id')
  @RequirePermissions('team:manage')
  async update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @CurrentMembership() membership: MembershipContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(teamUpdateSchema)) body: TeamUpdateInput,
  ) {
    await this.teamService.updateMember(tenant.id, user.userId, membership.role, id, body);
    return { success: true };
  }

  @Delete(':id')
  @RequirePermissions('team:manage')
  async suspend(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthContext,
    @CurrentMembership() membership: MembershipContext,
    @Param('id') id: string,
  ) {
    await this.teamService.suspendMember(tenant.id, user.userId, membership.role, id);
    return { success: true };
  }
}
