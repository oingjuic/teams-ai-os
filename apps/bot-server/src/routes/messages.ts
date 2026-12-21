import { Router } from 'express';
import {
  AdaptiveCardActionSchema,
  TeamsBotActivitySchema,
} from '@teams-ai-os/shared';
import { asyncHandler, parseWithSchema } from '../lib/validation.js';
import { AgentActionError, processAgentApproval } from '../services/agent-actions.js';

export const messagesRouter = Router();

/**
 * Teams Bot Framework / Microsoft 365 Agents messaging endpoint (`POST /api/messages`).
 * Handles Adaptive Card `Action.Submit` callbacks via the shared transactional
 * `processAgentApproval` service.
 *
 * NOTE: Full Bot Framework / Entra ID inbound JWT validation and proactive adapter
 * replies via `@microsoft/agents-hosting` should be attached once Azure Bot
 * registration credentials are configured in `.env`.
 */
messagesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const activity = parseWithSchema(
      TeamsBotActivitySchema,
      req.body,
      res,
      'Bot Framework activity',
    );
    if (!activity) return;

    if (activity.type === 'message' && activity.value !== undefined) {
      const valueObj =
        typeof activity.value === 'object' && activity.value !== null
          ? (activity.value as Record<string, unknown>)
          : {};

      const candidate = {
        ...valueObj,
        tenantId:
          valueObj.tenantId ??
          activity.channelData?.tenant?.id ??
          activity.conversation?.tenantId,
        channelId: valueObj.channelId ?? activity.channelData?.channel?.id,
      };

      const action = parseWithSchema(
        AdaptiveCardActionSchema,
        candidate,
        res,
        'Adaptive Card submit action',
      );
      if (!action) return;

      try {
        const result = await processAgentApproval(action);
        const text =
          action.action === 'APPROVE_ALL'
            ? `Approved AgentRun ${result.agentRun.id}: created ${result.createdTasks.length} tasks in the channel board.`
            : `Rejected AgentRun ${result.agentRun.id}. No tasks were created.`;

        res.json({
          type: 'message',
          text,
          agentRun: result.agentRun,
          createdTasks: result.createdTasks,
        });
        return;
      } catch (error) {
        if (error instanceof AgentActionError) {
          res.status(error.statusCode).json({
            type: 'message',
            text: error.message,
            error: error.message,
          });
          return;
        }
        throw error;
      }
    }

    if (activity.type === 'conversationUpdate') {
      res.status(200).json({
        type: 'message',
        text: 'Teams AI Workspace OS bot connected.',
      });
      return;
    }

    res.status(200).json({
      type: 'message',
      text: 'Activity received. Use the Workspace OS tab or Adaptive Card actions to break down PRDs and approve tasks.',
    });
  }),
);
