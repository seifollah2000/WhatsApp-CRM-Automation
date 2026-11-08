import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { CampaignsService } from './campaigns.service';

interface CampaignSendJob {
  recipientId: string;
}

interface CampaignScheduleJob {
  campaignId: string;
  userId?: string;
}

@Injectable()
export class CampaignProcessors implements OnModuleInit {
  private readonly logger = new Logger(CampaignProcessors.name);

  constructor(
    private readonly queue: QueueService,
    private readonly campaigns: CampaignsService,
  ) {}

  onModuleInit(): void {
    this.queue.register<CampaignSendJob>(
      QUEUES.CAMPAIGN_SEND,
      async (job) => {
        await this.campaigns.sendRecipient(job.data.recipientId);
      },
      { concurrency: 5, defaultAttempts: 3, backoffMs: 5000 },
    );
    this.queue.register<CampaignScheduleJob>(
      QUEUES.CAMPAIGN_SCHEDULE,
      async (job) => {
        this.logger.debug(`Scheduled campaign ${job.data.campaignId} is due`);
        await this.campaigns.processSchedule(job.data.campaignId, job.data.userId);
      },
      { concurrency: 2, defaultAttempts: 3, backoffMs: 10_000 },
    );
  }
}
