import type { Prisma } from '@prisma/client';
import { Worker, type Job } from 'bullmq';
import {
  buildStandupDigestCard,
  type StandupBlockedTask,
} from '@teams-ai-os/shared';
import { prisma } from '../db.js';
import { claimIdempotencyKey, getBullMqConnectionOptions } from '../lib/redis.js';
import {
  STANDUP_DIGEST_QUEUE_NAME,
  type StandupDigestJobData,
} from '../queues/agent-queue.js';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1_000;

export interface StandupWorkerResult {
  generatedCount: number;
  skippedCount: number;
  agentRunIds: string[];
}

async function generateStandupForWorkspace(params: {
  tenantId: string;
  channelId: string;
  workspaceId: string;
  workspaceName: string;
  scheduled: boolean;
}): Promise<string | null> {
  const now = new Date();
  const dateKey = now.toISOString().slice(0, 10);

  if (params.scheduled) {
    const claimed = await claimIdempotencyKey(
      `idemp:standup:${params.tenantId}:${params.channelId}:${params.workspaceId}:${dateKey}`,
      86_400,
    );
    if (!claimed) {
      return null;
    }
  }

  const since = new Date(now.getTime() - TWENTY_FOUR_HOURS_MS);

  // NOTE: Task currently tracks `createdAt` (no `updatedAt` column yet), so we capture
  // tasks created within the last 24h plus all active IN_PROGRESS and BLOCKED tasks.
  const [recentTasks, inProgressCount, blockedRows] = await Promise.all([
    prisma.task.findMany({
      where: {
        tenantId: params.tenantId,
        channelId: params.channelId,
        workspaceId: params.workspaceId,
        createdAt: { gte: since },
      },
      select: {
        id: true,
        status: true,
      },
    }),
    prisma.task.count({
      where: {
        tenantId: params.tenantId,
        channelId: params.channelId,
        workspaceId: params.workspaceId,
        status: 'IN_PROGRESS',
      },
    }),
    prisma.task.findMany({
      where: {
        tenantId: params.tenantId,
        channelId: params.channelId,
        workspaceId: params.workspaceId,
        status: 'BLOCKED',
      },
      select: {
        id: true,
        title: true,
        priority: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const completedCount = recentTasks.filter((task) => task.status === 'DONE').length;
  const blockedTasks: StandupBlockedTask[] = blockedRows.map((row) => ({
    id: row.id,
    title: row.title,
    priority: row.priority,
  }));

  const dateLabel = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const summaryParts = [
    `${recentTasks.length} task(s) added in the last 24h (${completedCount} completed).`,
    `${inProgressCount} task(s) currently in progress.`,
    blockedTasks.length > 0
      ? `${blockedTasks.length} task(s) blocked and needing attention.`
      : 'No active blockers reported.',
  ];
  const summary = summaryParts.join(' ');

  const adaptiveCard = buildStandupDigestCard(
    params.workspaceName,
    dateLabel,
    completedCount,
    inProgressCount,
    blockedTasks,
    summary,
  );

  const proposedPayload = {
    workspaceName: params.workspaceName,
    dateLabel,
    completedCount,
    inProgressCount,
    blockedTasks,
    summary,
    adaptiveCard,
  } as unknown as Prisma.InputJsonValue;

  const agentRun = await prisma.agentRun.create({
    data: {
      tenantId: params.tenantId,
      channelId: params.channelId,
      workspaceId: params.workspaceId,
      type: 'STANDUP_DIGEST',
      status: 'APPROVED',
      proposedPayload,
    },
  });

  return agentRun.id;
}

async function handleStandupJob(
  job: Job<StandupDigestJobData>,
): Promise<StandupWorkerResult> {
  const { tenantId, channelId, workspaceId, scheduled = false } = job.data;

  const workspaces =
    tenantId && channelId && workspaceId
      ? await prisma.workspace.findMany({
          where: {
            id: workspaceId,
            tenantId,
            channelId,
          },
          select: {
            id: true,
            tenantId: true,
            channelId: true,
            name: true,
          },
        })
      : await prisma.workspace.findMany({
          select: {
            id: true,
            tenantId: true,
            channelId: true,
            name: true,
          },
        });

  const agentRunIds: string[] = [];
  let skippedCount = 0;

  for (const ws of workspaces) {
    const runId = await generateStandupForWorkspace({
      tenantId: ws.tenantId,
      channelId: ws.channelId,
      workspaceId: ws.id,
      workspaceName: ws.name,
      scheduled,
    });

    if (runId) {
      agentRunIds.push(runId);
    } else {
      skippedCount += 1;
    }
  }

  return {
    generatedCount: agentRunIds.length,
    skippedCount,
    agentRunIds,
  };
}

export function startStandupWorker(): Worker<StandupDigestJobData, StandupWorkerResult> {
  const worker = new Worker<StandupDigestJobData, StandupWorkerResult>(
    STANDUP_DIGEST_QUEUE_NAME,
    handleStandupJob,
    {
      connection: getBullMqConnectionOptions(),
      concurrency: 1,
    },
  );

  worker.on('completed', (job, result) => {
    console.log(`[standup-worker] Job ${job.id} completed:`, JSON.stringify(result));
  });

  worker.on('failed', (job, err) => {
    console.error(`[standup-worker] Job ${job?.id} failed:`, err.message);
  });

  return worker;
}
