import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker, type JobsOptions, type Job } from 'bullmq';
import { env } from '../../config/env';
import { DEAD_LETTER_SUFFIX } from './queue.constants';

export interface JobContext<T = unknown> {
  id: string | undefined;
  name: string;
  data: T;
  attemptsMade: number;
  maxAttempts: number;
}

export type JobHandler<T = unknown> = (job: JobContext<T>) => Promise<void>;

export interface QueueOptions {
  concurrency?: number;
  limiter?: { max: number; duration: number };
  defaultAttempts?: number;
  backoffMs?: number;
}

interface RegisteredQueue {
  handler: JobHandler<unknown>;
  options: QueueOptions;
}

function connectionFromUrl(url: string) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    db: parsed.pathname && parsed.pathname !== '/' ? Number(parsed.pathname.slice(1)) : 0,
    maxRetriesPerRequest: null as null,
    ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

/**
 * BullMQ-backed job runner with an inline driver for local development and
 * integration tests. In production the BullMQ driver is mandatory (enforced by
 * environment validation), while WAIT nodes still use delayed jobs.
 */
@Injectable()
export class QueueService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly connection = connectionFromUrl(env.REDIS_URL);
  private readonly registered = new Map<string, RegisteredQueue>();
  private readonly queues = new Map<string, Queue>();
  private readonly workers = new Map<string, Worker>();

  get driver(): 'bullmq' | 'inline' {
    return env.QUEUE_DRIVER;
  }

  isRegistered(name: string): boolean {
    return this.registered.has(name);
  }

  register<T>(name: string, handler: JobHandler<T>, options: QueueOptions = {}): void {
    if (this.registered.has(name)) {
      this.logger.warn(`Handler for queue "${name}" was already registered; ignoring duplicate`);
      return;
    }
    this.registered.set(name, { handler: handler as JobHandler<unknown>, options });
  }

  onApplicationBootstrap(): void {
    if (this.driver === 'inline') {
      this.logger.warn('Queue driver is "inline" - use BullMQ in production');
      return;
    }
    for (const [name, registration] of this.registered) {
      const queue = new Queue(name, { connection: this.connection });
      this.queues.set(name, queue);

      const worker = new Worker(
        name,
        async (job: Job) => {
          const registrationEntry = this.registered.get(name);
          if (!registrationEntry) throw new Error(`No handler registered for queue ${name}`);
          await registrationEntry.handler({
            id: job.id,
            name: job.name,
            data: job.data,
            attemptsMade: job.attemptsMade,
            maxAttempts: job.opts.attempts ?? 1,
          });
        },
        {
          connection: this.connection,
          concurrency: registration.options.concurrency ?? 5,
          limiter: registration.options.limiter,
        },
      );

      worker.on('failed', (job, error) => {
        if (!job) return;
        const maxAttempts = job.opts.attempts ?? 1;
        const isFinal = job.attemptsMade >= maxAttempts;
        this.logger.error(
          `Job ${name}:${job.id} failed (attempt ${job.attemptsMade}/${maxAttempts}): ${error.message}`,
        );
        if (isFinal) {
          void this.moveToDeadLetter(name, job, error).catch((deadLetterError: Error) => {
            this.logger.error(
              `Failed to move job to dead letter queue: ${deadLetterError.message}`,
            );
          });
        }
      });

      worker.on('error', (error) => {
        this.logger.error(`Worker ${name} error: ${error.message}`);
      });

      this.workers.set(name, worker);
    }
    this.logger.log(
      `Started ${this.queues.size} BullMQ queue worker(s)${env.REDIS_URL ? '' : ' without Redis configuration'}`,
    );
  }

  async add<T>(
    name: string,
    jobName: string,
    data: T,
    options: {
      jobId?: string;
      delayMs?: number;
      attempts?: number;
      backoffMs?: number;
      priority?: number;
    } = {},
  ): Promise<void> {
    if (this.driver === 'inline') {
      const registration = this.registered.get(name);
      if (!registration) throw new Error(`No handler registered for queue ${name}`);
      const run = async (): Promise<void> => {
        try {
          await registration.handler({
            id: options.jobId,
            name: jobName,
            data,
            attemptsMade: 0,
            maxAttempts: options.attempts ?? 1,
          });
        } catch (error) {
          this.logger.error(`Inline job ${name}:${jobName} failed: ${(error as Error).message}`);
        }
      };
      if (options.delayMs && options.delayMs > 0) {
        const timer = setTimeout(() => {
          void run();
        }, options.delayMs);
        timer.unref();
        return;
      }
      await run();
      return;
    }

    const registration = this.registered.get(name);
    if (!registration) throw new Error(`No handler registered for queue ${name}`);
    const queue = this.queues.get(name) ?? new Queue(name, { connection: this.connection });
    this.queues.set(name, queue);

    const attempts = options.attempts ?? registration.options.defaultAttempts ?? 3;
    const jobOptions: JobsOptions = {
      jobId: options.jobId,
      delay: options.delayMs,
      attempts,
      priority: options.priority,
      backoff: {
        type: 'exponential',
        delay: options.backoffMs ?? registration.options.backoffMs ?? 2000,
      },
      removeOnComplete: { count: 2000, age: 86400 },
      removeOnFail: { count: 5000, age: 604800 },
    };
    await queue.add(jobName, data, jobOptions);
  }

  async counts(name: string): Promise<Record<string, number>> {
    if (this.driver === 'inline')
      return { waiting: 0, active: 0, failed: 0, completed: 0, delayed: 0 };
    const queue = this.queues.get(name) ?? new Queue(name, { connection: this.connection });
    this.queues.set(name, queue);
    const [waiting, active, failed, completed, delayed] = await Promise.all([
      queue.getWaitingCount(),
      queue.getActiveCount(),
      queue.getFailedCount(),
      queue.getCompletedCount(),
      queue.getDelayedCount(),
    ]);
    return { waiting, active, failed, completed, delayed };
  }

  private async moveToDeadLetter(name: string, job: Job, error: Error): Promise<void> {
    const deadQueue = new Queue(`${name}${DEAD_LETTER_SUFFIX}`, { connection: this.connection });
    try {
      await deadQueue.add(
        job.name,
        {
          originalJobId: job.id,
          data: job.data,
          error: error.message,
          failedAt: new Date().toISOString(),
          attemptsMade: job.attemptsMade,
        },
        { removeOnComplete: false, removeOnFail: false },
      );
    } finally {
      await deadQueue.close();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.workers.values()].map((worker) => worker.close()));
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
  }
}
