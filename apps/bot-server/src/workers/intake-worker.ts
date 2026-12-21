import type { Prisma } from '@prisma/client';
import { Worker, type Job } from 'bullmq';
import {
  IntakeMessagePayloadSchema,
  buildIntakeTriageCard,
  type IntakeMessagePayload,
  type IntakeTriageProposal,
} from '@teams-ai-os/shared';
import { prisma } from '../db.js';
import { claimIdempotencyKey, getBullMqConnectionOptions } from '../lib/redis.js';
import { INTAKE_TRIAGE_QUEUE_NAME } from '../queues/agent-queue.js';
import { classifyIntakeMessage } from '../services/ai.js';

export interface IntakeWorkerResult {
  skipped: boolean;
  reason?: string;
  agentRunId?: string;
  classification?: string;
}

async function handleIntakeJob(job: Job<IntakeMessagePayload>): Promise<IntakeWorkerResult> {
  const parsed = IntakeMessagePayloadSchema.safeParse(job.data);
  if (!parsed.success) {
    throw new Error(`Invalid intake job payload: ${parsed.error.message}`);
  }

  const payload = parsed.data;
  const workerIdempotencyKey = `idemp:worker:intake:${payload.tenantId}:${payload.channelId}:${payload.messageId}`;
  const claimed = await claimIdempotencyKey(workerIdempotencyKey, 86_400);

  if (!claimed) {
    return {
      skipped: true,
      reason: 'duplicate_message_already_processed',
    };
  }

  const workspace = await prisma.workspace.findFirst({
    where: {
      id: payload.workspaceId,
      tenantId: payload.tenantId,
      channelId: payload.channelId,
    },
    select: { id: true },
  });

  if (!workspace) {
    return {
      skipped: true,
      reason: 'workspace_not_found_for_tenant_and_channel',
    };
  }

  const classification = await classifyIntakeMessage({
    senderName: payload.senderName,
    text: payload.text,
  });

  if (classification.kind === 'NONE' || !classification.shouldCreateTask) {
    return {
      skipped: true,
      reason: 'no_blocker_or_action_item_detected',
      classification: classification.kind,
    };
  }

  const isBlocker = classification.kind === 'BLOCKER';
  const proposal: IntakeTriageProposal = {
    title:
      classification.title ??
      (isBlocker ? 'Investigate reported channel blocker' : 'Follow up on channel action item'),
    description: classification.description ?? payload.text,
    priority: classification.priority ?? (isBlocker ? 'HIGH' : 'MEDIUM'),
    suggestedStatus: classification.suggestedStatus ?? (isBlocker ? 'BLOCKED' : 'TODO'),
    rationale: classification.rationale,
  };

  const initialPayload: Prisma.InputJsonValue = {
    messageId: payload.messageId,
    senderName: payload.senderName,
    sourceText: payload.text,
    classification: classification.kind,
    proposal,
  };

  const agentRun = await prisma.agentRun.create({
    data: {
      tenantId: payload.tenantId,
      channelId: payload.channelId,
      workspaceId: payload.workspaceId,
      type: 'INTAKE_TRIAGE',
      status: 'PENDING_APPROVAL',
      proposedPayload: initialPayload,
    },
  });

  const adaptiveCard = buildIntakeTriageCard(
    agentRun.id,
    payload.senderName,
    payload.text,
    classification.kind,
    proposal,
    {
      tenantId: payload.tenantId,
      channelId: payload.channelId,
    },
  );

  const enrichedPayload = {
    messageId: payload.messageId,
    senderName: payload.senderName,
    sourceText: payload.text,
    classification: classification.kind,
    proposal,
    adaptiveCard,
  } as unknown as Prisma.InputJsonValue;

  await prisma.agentRun.update({
    where: { id: agentRun.id },
    data: { proposedPayload: enrichedPayload },
  });

  return {
    skipped: false,
    agentRunId: agentRun.id,
    classification: classification.kind,
  };
}

export function startIntakeWorker(): Worker<IntakeMessagePayload, IntakeWorkerResult> {
  const worker = new Worker<IntakeMessagePayload, IntakeWorkerResult>(
    INTAKE_TRIAGE_QUEUE_NAME,
    handleIntakeJob,
    {
      connection: getBullMqConnectionOptions(),
      concurrency: 3,
    },
  );

  worker.on('completed', (job, result) => {
    console.log(`[intake-worker] Job ${job.id} completed:`, JSON.stringify(result));
  });

  worker.on('failed', (job, err) => {
    console.error(`[intake-worker] Job ${job?.id} failed:`, err.message);
  });

  return worker;
}
