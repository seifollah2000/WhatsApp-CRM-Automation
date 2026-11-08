import { Module } from '@nestjs/common';
import { ConversationsModule } from '../conversations/conversations.module';
import { SettingsModule } from '../settings/settings.module';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { CampaignProcessors } from './campaign.processors';

@Module({
  imports: [ConversationsModule, WhatsappModule, SettingsModule],
  controllers: [CampaignsController],
  providers: [CampaignsService, CampaignProcessors],
  exports: [CampaignsService],
})
export class CampaignsModule {}
