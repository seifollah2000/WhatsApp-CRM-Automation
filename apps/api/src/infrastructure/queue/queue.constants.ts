export const QUEUES = {
  MESSAGE_DISPATCH: 'message-dispatch',
  WEBHOOK_PROCESS: 'webhook-process',
  CAMPAIGN_SEND: 'campaign-send',
  CAMPAIGN_SCHEDULE: 'campaign-schedule',
  AUTOMATION_RUN: 'automation-run',
  AUTOMATION_RESUME: 'automation-resume',
  NOTIFICATION: 'notification',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export const DEAD_LETTER_SUFFIX = '.dead-letter';
