import { z } from 'zod';
import { TaskPrioritySchema, TaskStatusSchema } from './task.js';

export const GraphNotificationResourceDataSchema = z
  .object({
    id: z.string().optional(),
    '@odata.id': z.string().optional(),
    '@odata.type': z.string().optional(),
  })
  .passthrough();

export const GraphNotificationItemSchema = z
  .object({
    subscriptionId: z.string().optional(),
    changeType: z.string().min(1),
    clientState: z.string().optional(),
    resource: z.string().min(1),
    resourceData: GraphNotificationResourceDataSchema.optional(),
    tenantId: z.string().min(1),
    subscriptionExpirationDateTime: z.string().optional(),
  })
  .passthrough();

export type GraphNotificationItem = z.infer<typeof GraphNotificationItemSchema>;

export const GraphWebhookNotificationSchema = z.object({
  value: z.array(GraphNotificationItemSchema).min(1),
});

export type GraphWebhookNotification = z.infer<typeof GraphWebhookNotificationSchema>;

export const IntakeMessagePayloadSchema = z.object({
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  workspaceId: z.string().uuid(),
  messageId: z.string().min(1).max(200),
  senderName: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(4000),
});

export type IntakeMessagePayload = z.infer<typeof IntakeMessagePayloadSchema>;

export const TriggerStandupRequestSchema = z.object({
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  workspaceId: z.string().uuid(),
});

export type TriggerStandupRequest = z.infer<typeof TriggerStandupRequestSchema>;

export const IntakeClassificationKindSchema = z.enum(['BLOCKER', 'ACTION_ITEM', 'NONE']);

export type IntakeClassificationKind = z.infer<typeof IntakeClassificationKindSchema>;

export const IntakeClassificationSchema = z.object({
  kind: IntakeClassificationKindSchema,
  shouldCreateTask: z.boolean(),
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().min(1).optional(),
  priority: TaskPrioritySchema.optional(),
  suggestedStatus: TaskStatusSchema.optional(),
  rationale: z.string().trim().min(1),
});

export type IntakeClassification = z.infer<typeof IntakeClassificationSchema>;

export const IntakeTriageProposalSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().min(1),
  priority: TaskPrioritySchema,
  suggestedStatus: TaskStatusSchema,
  rationale: z.string().trim().min(1),
});

export type IntakeTriageProposal = z.infer<typeof IntakeTriageProposalSchema>;

export const IntakeTriageRunPayloadSchema = z.object({
  messageId: z.string().min(1),
  senderName: z.string().min(1),
  sourceText: z.string().min(1),
  classification: IntakeClassificationKindSchema,
  proposal: IntakeTriageProposalSchema,
  adaptiveCard: z.unknown().optional(),
});

export type IntakeTriageRunPayload = z.infer<typeof IntakeTriageRunPayloadSchema>;

export const StandupBlockedTaskSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1),
  priority: TaskPrioritySchema,
});

export type StandupBlockedTask = z.infer<typeof StandupBlockedTaskSchema>;

export const StandupDigestRunPayloadSchema = z.object({
  workspaceName: z.string().min(1),
  dateLabel: z.string().min(1),
  completedCount: z.number().int().min(0),
  inProgressCount: z.number().int().min(0),
  blockedTasks: z.array(StandupBlockedTaskSchema),
  summary: z.string().min(1),
  adaptiveCard: z.unknown().optional(),
});

export type StandupDigestRunPayload = z.infer<typeof StandupDigestRunPayloadSchema>;
