import type { AgentRun, Task } from '@prisma/client';
import {
  IntakeTriageRunPayloadSchema,
  PrdBreakdownPayloadSchema,
  type AdaptiveCardAction,
} from '@teams-ai-os/shared';
import { prisma } from '../db.js';

export class AgentActionError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'AgentActionError';
    this.statusCode = statusCode;
  }
}

export interface AgentApprovalResult {
  agentRun: AgentRun;
  createdTasks: Task[];
}

/**
 * Shared transactional handler for Adaptive Card `Approve All` / `Reject` actions.
 * Used by both `POST /api/agents/approve` and `POST /api/messages` (Teams Bot callbacks).
 */
export async function processAgentApproval(
  action: AdaptiveCardAction,
): Promise<AgentApprovalResult> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.agentRun.findFirst({
      where: {
        id: action.agentRunId,
        tenantId: action.tenantId,
        channelId: action.channelId,
      },
    });

    if (!existing) {
      throw new AgentActionError(404, 'AgentRun not found for tenant and channel');
    }

    if (existing.status !== 'PENDING_APPROVAL') {
      throw new AgentActionError(
        409,
        `AgentRun has already been processed (status: ${existing.status})`,
      );
    }

    if (action.action === 'REJECT') {
      const claim = await tx.agentRun.updateMany({
        where: {
          id: existing.id,
          tenantId: action.tenantId,
          channelId: action.channelId,
          status: 'PENDING_APPROVAL',
        },
        data: { status: 'REJECTED' },
      });

      if (claim.count !== 1) {
        throw new AgentActionError(409, 'AgentRun status changed concurrently');
      }

      const updated = await tx.agentRun.findFirstOrThrow({
        where: {
          id: existing.id,
          tenantId: action.tenantId,
          channelId: action.channelId,
        },
      });

      return { agentRun: updated, createdTasks: [] };
    }

    const isIntakeTriage = existing.type === 'INTAKE_TRIAGE';

    if (isIntakeTriage) {
      const parsedIntake = IntakeTriageRunPayloadSchema.safeParse(existing.proposedPayload);
      if (!parsedIntake.success) {
        throw new AgentActionError(
          400,
          'Stored AgentRun proposedPayload does not match IntakeTriageRunPayloadSchema',
        );
      }

      const claim = await tx.agentRun.updateMany({
        where: {
          id: existing.id,
          tenantId: action.tenantId,
          channelId: action.channelId,
          status: 'PENDING_APPROVAL',
        },
        data: { status: 'APPROVED' },
      });

      if (claim.count !== 1) {
        throw new AgentActionError(409, 'AgentRun status changed concurrently');
      }

      const proposal = parsedIntake.data.proposal;
      const task = await tx.task.create({
        data: {
          tenantId: existing.tenantId,
          channelId: existing.channelId,
          workspaceId: existing.workspaceId,
          title: proposal.title,
          description: [
            proposal.description,
            '',
            `Source (${parsedIntake.data.senderName}): "${parsedIntake.data.sourceText}"`,
            `Rationale: ${proposal.rationale}`,
          ].join('\n'),
          status: proposal.suggestedStatus,
          priority: proposal.priority,
        },
      });

      const updated = await tx.agentRun.findFirstOrThrow({
        where: {
          id: existing.id,
          tenantId: action.tenantId,
          channelId: action.channelId,
        },
      });

      return { agentRun: updated, createdTasks: [task] };
    }

    const parsedPayload = PrdBreakdownPayloadSchema.safeParse(existing.proposedPayload);
    if (!parsedPayload.success) {
      throw new AgentActionError(
        400,
        'Stored AgentRun proposedPayload does not match PrdBreakdownPayloadSchema',
      );
    }

    const claim = await tx.agentRun.updateMany({
      where: {
        id: existing.id,
        tenantId: action.tenantId,
        channelId: action.channelId,
        status: 'PENDING_APPROVAL',
      },
      data: { status: 'APPROVED' },
    });

    if (claim.count !== 1) {
      throw new AgentActionError(409, 'AgentRun status changed concurrently');
    }

    const createdTasks: Task[] = [];
    for (const proposal of parsedPayload.data.proposals) {
      const descriptionLines = [
        proposal.description,
        '',
        `Estimate: ${proposal.estimatedHours}h`,
        `Rationale: ${proposal.rationale}`,
      ];

      const task = await tx.task.create({
        data: {
          tenantId: existing.tenantId,
          channelId: existing.channelId,
          workspaceId: existing.workspaceId,
          title: proposal.title,
          description: descriptionLines.join('\n'),
          status: 'TODO',
          priority: proposal.priority,
        },
      });
      createdTasks.push(task);
    }

    const updated = await tx.agentRun.findFirstOrThrow({
      where: {
        id: existing.id,
        tenantId: action.tenantId,
        channelId: action.channelId,
      },
    });

    return { agentRun: updated, createdTasks };
  });
}
