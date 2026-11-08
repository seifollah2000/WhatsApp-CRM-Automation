import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { QueueService } from '../../infrastructure/queue/queue.service';
import { QUEUES } from '../../infrastructure/queue/queue.constants';
import { MessagingService } from './messaging.service';

export interface SendMessageJob {
  messageId: string;
}

@Injectable()
export class DispatchProcessor implements OnModuleInit {
  private readonly logger = new Logger(DispatchProcessor.name);

  constructor(
    private readonly queue: QueueService,
    private readonly messaging: MessagingService,
  ) {}

  onModuleInit(): void {
    this.queue.register<SendMessageJob>(
      QUEUES.MESSAGE_DISPATCH,
      async (job) => {
        this.logger.debug(`Dispatching message ${job.data.messageId}`);
        await this.messaging.dispatch(job.data.messageId);
      },
      { concurrency: 10, defaultAttempts: 4, backoffMs: 2000 },
    );
  }
}
