import { createHash } from 'node:crypto';
import { Queue } from 'bullmq';
import type { IntakeMessagePayload, TriggerStandupRequest } from '@teams-ai-os/shared';
import { getBullMqConnectionOptions } from '../lib/redis.js';

export const INTAKE_TRIAGE_QUEUE_NAME = 'intake-triage';
export const STANDUP_DIGEST_QUEUE_NAME = 'standup-digest';
export const STANDUP_CRON_PATTERN = '0 9 * * 1-5';
export const STANDUP_SCHEDULE_JOB_ID = 'daily-standup-weekday-9am';

export type StandupDigestJobData = Partial<TriggerStandupRequest> & {
  scheduled?: boolean;
};

const connection = getBullMqConnectionOptions();

export const intakeTriageQueue = new Queue<IntakeMessagePayload>(
  INTAKE_TRIAGE_QUEUE_NAME,
  {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2_000,
      },
      removeOnComplete: { count: 200 },
      removeOnFail: { count: 500 },
    },
  },
);

export const standupDigestQueue = new Queue<StandupDigestJobData>(
  STANDUP_DIGEST_QUEUE_NAME,
  {
    connection,
    defaultJobOptions: {
      attempts: 2,
      backoff: {
        type: 'exponential',
        delay: 3_000,
      },
      removeOnComplete: { count: 100 },
      removeOnFail: { count: 200 },
    },
  },
);

/**
 * Registers the repeatable weekday 9:00 AM standup cron schedule (`0 9 * * 1-5`).
 * Uses a stable job scheduler ID so restarts stay idempotent.
 */
export async function ensureStandupCronSchedule(): Promise<void> {
  await standupDigestQueue.add(
    'scheduled-daily-standup',
    { scheduled: true },
    {
      jobId: STANDUP_SCHEDULE_JOB_ID,
      repeat: {
        pattern: STANDUP_CRON_PATTERN,
      },
    },
  );
}

export async function enqueueIntakeTriageJob(
  payload: IntakeMessagePayload,
): Promise<string | undefined> {
  // Hash composite key because BullMQ custom jobIds cannot contain ':' (common in Teams channelIds).
  const digest = createHash('sha256')
    .update(`${payload.tenantId}:${payload.channelId}:${payload.messageId}`)
    .digest('hex')
    .slice(0, 32);

  const job = await intakeTriageQueue.add('classify-message', payload, {
    jobId: `intake-${digest}`,
  });
  return job.id;
}

export async function enqueueStandupDigestJob(
  payload: TriggerStandupRequest,
): Promise<string | undefined> {
  const job = await standupDigestQueue.add('workspace-standup', {
    ...payload,
    scheduled: false,
  });
  return job.id;
}

export async function closeAgentQueues(): Promise<void> {
  await Promise.all([intakeTriageQueue.close(), standupDigestQueue.close()]);
}
