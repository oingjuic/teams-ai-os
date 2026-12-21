import { z } from 'zod';
import { SubtaskProposalSchema } from './subtask-proposal.js';
import { TaskPrioritySchema, TaskStatusSchema } from './task.js';

export const AgentRunTypeSchema = z.enum([
  'PRD_BREAKDOWN',
  'INTAKE_TRIAGE',
  'STANDUP_DIGEST',
]);

export type AgentRunType = z.infer<typeof AgentRunTypeSchema>;

export const AgentRunStatusSchema = z.enum([
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'FAILED',
]);

export type AgentRunStatus = z.infer<typeof AgentRunStatusSchema>;

export const AdaptiveCardActionTypeSchema = z.enum([
  'APPROVE_ALL',
  'REJECT',
]);

export type AdaptiveCardActionType = z.infer<typeof AdaptiveCardActionTypeSchema>;

export const AdaptiveCardActionSchema = z.object({
  agentRunId: z.string().uuid(),
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  action: AdaptiveCardActionTypeSchema,
});

export type AdaptiveCardAction = z.infer<typeof AdaptiveCardActionSchema>;

export const SimilarTaskMatchSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  similarity: z.number(),
  distance: z.number(),
});

export type SimilarTaskMatch = z.infer<typeof SimilarTaskMatchSchema>;

export const PrdBreakdownPayloadSchema = z.object({
  docTitle: z.string().trim().min(1),
  proposals: z.array(SubtaskProposalSchema),
  similarTasks: z.array(SimilarTaskMatchSchema).default([]),
});

export type PrdBreakdownPayload = z.infer<typeof PrdBreakdownPayloadSchema>;

export const AgentRunSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  workspaceId: z.string().uuid(),
  docId: z.string().uuid().nullable(),
  type: AgentRunTypeSchema,
  status: AgentRunStatusSchema,
  proposedPayload: z.unknown(),
  errorMessage: z.string().nullable().optional(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date().optional(),
});

export type AgentRun = z.infer<typeof AgentRunSchema>;

export const BreakdownPrdRequestSchema = z.object({
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  workspaceId: z.string().uuid(),
  docId: z.string().uuid(),
});

export type BreakdownPrdRequest = z.infer<typeof BreakdownPrdRequestSchema>;

export const TeamsBotActivitySchema = z.object({
  type: z.string().min(1),
  id: z.string().optional(),
  channelId: z.string().optional(),
  serviceUrl: z.string().optional(),
  replyToId: z.string().optional(),
  text: z.string().optional(),
  value: z.unknown().optional(),
  from: z
    .object({
      id: z.string().optional(),
      name: z.string().optional(),
      aadObjectId: z.string().optional(),
    })
    .passthrough()
    .optional(),
  conversation: z
    .object({
      id: z.string().optional(),
      tenantId: z.string().optional(),
    })
    .passthrough()
    .optional(),
  channelData: z
    .object({
      tenant: z.object({ id: z.string().optional() }).passthrough().optional(),
      channel: z.object({ id: z.string().optional() }).passthrough().optional(),
    })
    .passthrough()
    .optional(),
}).passthrough();

export type TeamsBotActivity = z.infer<typeof TeamsBotActivitySchema>;
