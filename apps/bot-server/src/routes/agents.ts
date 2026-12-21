import type { Prisma } from '@prisma/client';
import { Router } from 'express';
import {
  AdaptiveCardActionSchema,
  BreakdownPrdRequestSchema,
  TenantChannelQuerySchema,
  buildSubtaskProposalCard,
} from '@teams-ai-os/shared';
import { prisma } from '../db.js';
import { asyncHandler, parseWithSchema } from '../lib/validation.js';
import { AgentActionError, processAgentApproval } from '../services/agent-actions.js';
import {
  AiConfigurationError,
  AiExecutionError,
  analyzePrdAndDetectDuplicates,
} from '../services/ai.js';

export const agentsRouter = Router();

agentsRouter.get(
  '/runs',
  asyncHandler(async (req, res) => {
    const query = parseWithSchema(TenantChannelQuerySchema, req.query, res, 'query parameters');
    if (!query) return;

    const runs = await prisma.agentRun.findMany({
      where: {
        tenantId: query.tenantId,
        channelId: query.channelId,
        ...(query.workspaceId ? { workspaceId: query.workspaceId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    res.json({ runs });
  }),
);

agentsRouter.post(
  '/breakdown-prd',
  asyncHandler(async (req, res) => {
    const body = parseWithSchema(BreakdownPrdRequestSchema, req.body, res, 'PRD breakdown request');
    if (!body) return;

    const doc = await prisma.doc.findFirst({
      where: {
        id: body.docId,
        tenantId: body.tenantId,
        channelId: body.channelId,
        workspaceId: body.workspaceId,
      },
    });

    if (!doc) {
      res.status(404).json({ error: 'Document not found for tenant, channel, and workspace' });
      return;
    }

    try {
      const analysis = await analyzePrdAndDetectDuplicates({
        tenantId: body.tenantId,
        docId: doc.id,
        docTitle: doc.title,
        docContent: doc.content,
      });

      const proposedPayload: Prisma.InputJsonValue = {
        docTitle: doc.title,
        proposals: analysis.proposals,
        similarTasks: analysis.similarTasks,
      };

      const agentRun = await prisma.agentRun.create({
        data: {
          tenantId: body.tenantId,
          channelId: body.channelId,
          workspaceId: body.workspaceId,
          docId: doc.id,
          type: 'PRD_BREAKDOWN',
          status: 'PENDING_APPROVAL',
          proposedPayload,
        },
      });

      const adaptiveCard = buildSubtaskProposalCard(
        agentRun.id,
        doc.title,
        analysis.proposals,
        analysis.similarTasks.length > 0 ? analysis.similarTasks : undefined,
        { tenantId: body.tenantId, channelId: body.channelId },
      );

      res.status(201).json({
        agentRun,
        adaptiveCard,
        proposals: analysis.proposals,
        similarTasks: analysis.similarTasks,
      });
    } catch (error) {
      if (error instanceof AiConfigurationError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }

      const message = error instanceof Error ? error.message : 'Unknown AI breakdown error';
      const statusCode = error instanceof AiExecutionError ? error.statusCode : 502;

      await prisma.agentRun.create({
        data: {
          tenantId: body.tenantId,
          channelId: body.channelId,
          workspaceId: body.workspaceId,
          docId: doc.id,
          type: 'PRD_BREAKDOWN',
          status: 'FAILED',
          proposedPayload: {
            docTitle: doc.title,
            proposals: [],
            similarTasks: [],
          },
          errorMessage: message,
        },
      });

      res.status(statusCode).json({ error: message });
    }
  }),
);

agentsRouter.post(
  '/approve',
  asyncHandler(async (req, res) => {
    const action = parseWithSchema(
      AdaptiveCardActionSchema,
      req.body,
      res,
      'Adaptive Card action payload',
    );
    if (!action) return;

    try {
      const result = await processAgentApproval(action);
      res.json(result);
    } catch (error) {
      if (error instanceof AgentActionError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
  }),
);
