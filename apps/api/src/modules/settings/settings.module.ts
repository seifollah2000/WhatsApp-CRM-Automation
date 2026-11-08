import { Module } from '@nestjs/common';
import { SettingsController } from './settings.controller';
import { TenantSettingsService } from './tenant-settings.service';

@Module({
  controllers: [SettingsController],
  providers: [TenantSettingsService],
  exports: [TenantSettingsService],
})
export class SettingsModule {}
