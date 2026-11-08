import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { CommonModule } from './common/common.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { CryptoModule } from './infrastructure/crypto/crypto.module';
import { MailModule } from './infrastructure/mail/mail.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { TokensModule } from './infrastructure/tokens/token.module';

import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { ConversationsModule } from './modules/conversations/conversations.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { CampaignsModule } from './modules/campaigns/campaigns.module';
import { AutomationModule } from './modules/automation/automation.module';
import { TeamModule } from './modules/team/team.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { SettingsModule } from './modules/settings/settings.module';
import { AuditModule } from './modules/audit/audit.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { PublicModule } from './modules/public/public.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    CommonModule,
    RedisModule,
    QueueModule,
    CryptoModule,
    MailModule,
    StorageModule,
    TokensModule,

    // Public / unauthenticated endpoints.
    HealthModule,
    PublicModule,

    // Feature modules.
    AuthModule,
    ContactsModule,
    ConversationsModule,
    WhatsappModule,
    CampaignsModule,
    AutomationModule,
    TeamModule,
    AnalyticsModule,
    NotificationsModule,
    TasksModule,
    SettingsModule,
    AuditModule,
    RealtimeModule,
  ],
})
export class AppModule {}
