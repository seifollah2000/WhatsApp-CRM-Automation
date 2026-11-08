import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { WhatsappAccountsController, TemplatesController } from './whatsapp.controller';
import { WhatsappWebhookController } from './webhook.controller';
import { WhatsappAccountsService } from './accounts.service';
import { TemplatesService } from './templates.service';
import { MessagingService } from './messaging.service';
import { WebhookService } from './webhook.service';
import { WebhookProcessor } from './webhook-processor.service';
import { DispatchProcessor } from './dispatch.processor';
import { MetaCloudProvider } from './provider/meta-cloud.provider';
import { MockWhatsappProvider } from './provider/mock.provider';
import { ProviderFactory } from './provider/provider.factory';

@Module({
  imports: [SettingsModule],
  controllers: [WhatsappAccountsController, TemplatesController, WhatsappWebhookController],
  providers: [
    MetaCloudProvider,
    MockWhatsappProvider,
    ProviderFactory,
    WhatsappAccountsService,
    TemplatesService,
    MessagingService,
    WebhookService,
    WebhookProcessor,
    DispatchProcessor,
  ],
  exports: [WhatsappAccountsService, TemplatesService, MessagingService, ProviderFactory],
})
export class WhatsappModule {}
