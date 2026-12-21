import { Router } from 'express';
import {
  GraphWebhookNotificationSchema,
  IntakeMessagePayloadSchema,
  TriggerStandupRequestSchema,
} from '@teams-ai-os/shared';
import { prisma } from '../db.js';
import { claimIdempotencyKey } from '../lib/redis.js';
import { asyncHandler, parseWithSchema } from '../lib/validation.js';
import {
  enqueueIntakeTriageJob,
  enqueueStandupDigestJob,
} from '../queues/agent-queue.js';

export const graphWebhooksRouter = Router();
export const agentTriggersRouter = Router();

function extractChannelIdFromResource(resource: string): string | null {
  const odataMatch = resource.match(/channels\('([^']+)'\)/i);
  if (odataMatch?.[1]) return odataMatch[1];

  const pathMatch = resource.match(/channels\/([^/?]+)/i);
  if (pathMatch?.[1]) return pathMatch[1];

  return null;
}

/**
 * Microsoft Graph webhook endpoint (`POST /api/webhooks/graph`).
 * - Handles the `?validationToken=...` handshake returning `200 OK` (`text/plain`).
 * - Verifies `clientState` when `GRAPH_CLIENT_STATE` is configured.
 * - Claims a Redis idempotency key per notification message ID before enqueueing.
 * - Immediately responds with `202 Accepted`.
 */
graphWebhooksRouter.post(
  '/graph',
  asyncHandler(async (req, res) => {
    const validationToken = req.query.validationToken;
    if (typeof validationToken === 'string' && validationToken.length > 0) {
      res.status(200).type('text/plain').send(validationToken);
      return;
    }

    const parsed = parseWithSchema(
      GraphWebhookNotificationSchema,
      req.body,
      res,
      'Microsoft Graph notification payload',
    );
    if (!parsed) return;

    const expectedClientState = process.env.GRAPH_CLIENT_STATE?.trim();
    const acceptedJobIds: Array<string | undefined> = [];
    let duplicates = 0;
    let skipped = 0;
    let unauthorizedCount = 0;

    for (const notification of parsed.value) {
      if (expectedClientState && notification.clientState !== expectedClientState) {
        unauthorizedCount += 1;
        continue;
      }

      const channelId = extractChannelIdFromResource(notification.resource);
      if (!channelId) {
        skipped += 1;
        continue;
      }

      const messageId =
        notification.resourceData?.id?.trim() || notification.resource.trim();

      const idempotencyKey = `idemp:webhook:graph:${notification.tenantId}:${channelId}:${messageId}`;
      const claimed = await claimIdempotencyKey(idempotencyKey, 86_400);
      if (!claimed) {
        duplicates += 1;
        continue;
      }

      const workspace = await prisma.workspace.findFirst({
        where: {
          tenantId: notification.tenantId,
          channelId,
        },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });

      if (!workspace) {
        skipped += 1;
        continue;
      }

      const resourceDataRecord = notification.resourceData as
        | Record<string, unknown>
        | undefined;
      const bodyContent =
        typeof resourceDataRecord?.body === 'object' &&
        resourceDataRecord.body !== null &&
        typeof (resourceDataRecord.body as Record<string, unknown>).content === 'string'
          ? String((resourceDataRecord.body as Record<string, unknown>).content)
          : undefined;
      const senderName =
        typeof resourceDataRecord?.senderName === 'string'
          ? resourceDataRecord.senderName
          : 'Microsoft Teams User';

      // NOTE: Standard Graph change notifications omit full message bodies unless
      // fetched via Graph API (`ChannelMessage.Read.All`) with an app/delegated token.
      const text =
        bodyContent?.trim() ||
        `Graph ${notification.changeType} notification on resource ${notification.resource}`;

      const jobId = await enqueueIntakeTriageJob({
        tenantId: notification.tenantId,
        channelId,
        workspaceId: workspace.id,
        messageId,
        senderName,
        text,
      });
      acceptedJobIds.push(jobId);
    }

    if (
      unauthorizedCount > 0 &&
      acceptedJobIds.length === 0 &&
      duplicates === 0 &&
      skipped === 0
    ) {
      res.status(401).json({ error: 'Invalid Graph webhook clientState' });
      return;
    }

    res.status(202).json({
      accepted: acceptedJobIds.length,
      jobIds: acceptedJobIds,
      duplicates,
      skipped,
      unauthorized: unauthorizedCount,
    });
  }),
);

/**
 * Demo Mode / direct trigger (`POST /api/agents/simulate-intake`) feeding the exact
 * same Redis idempotency + BullMQ `intake-triage` pipeline as Graph webhooks.
 */
agentTriggersRouter.post(
  '/simulate-intake',
  asyncHandler(async (req, res) => {
    const body = parseWithSchema(
      IntakeMessagePayloadSchema,
      req.body,
      res,
      'intake message payload',
    );
    if (!body) return;

    const workspace = await prisma.workspace.findFirst({
      where: {
        id: body.workspaceId,
        tenantId: body.tenantId,
        channelId: body.channelId,
      },
      select: { id: true },
    });

    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found for tenant and channel' });
      return;
    }

    const idempotencyKey = `idemp:intake:${body.tenantId}:${body.channelId}:${body.messageId}`;
    const claimed = await claimIdempotencyKey(idempotencyKey, 86_400);
    if (!claimed) {
      res.status(200).json({
        queued: false,
        duplicate: true,
        messageId: body.messageId,
      });
      return;
    }

    const jobId = await enqueueIntakeTriageJob(body);
    res.status(202).json({
      queued: true,
      duplicate: false,
      jobId,
      messageId: body.messageId,
    });
  }),
);

/**
 * Immediately triggers a `standup-digest` BullMQ job for the given workspace
 * (`POST /api/agents/trigger-standup`).
 */
agentTriggersRouter.post(
  '/trigger-standup',
  asyncHandler(async (req, res) => {
    const body = parseWithSchema(
      TriggerStandupRequestSchema,
      req.body,
      res,
      'trigger standup request',
    );
    if (!body) return;

    const workspace = await prisma.workspace.findFirst({
      where: {
        id: body.workspaceId,
        tenantId: body.tenantId,
        channelId: body.channelId,
      },
      select: { id: true },
    });

    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found for tenant and channel' });
      return;
    }

    const jobId = await enqueueStandupDigestJob(body);
    res.status(202).json({
      queued: true,
      jobId,
    });
  }),
);
