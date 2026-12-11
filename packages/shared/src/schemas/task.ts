import { z } from 'zod';

export const TaskStatusSchema = z.enum([
  'TODO',
  'IN_PROGRESS',
  'BLOCKED',
  'DONE',
]);

export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskPrioritySchema = z.enum([
  'LOW',
  'MEDIUM',
  'HIGH',
  'URGENT',
]);

export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TaskSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  workspaceId: z.string().uuid(),
  title: z.string().trim().min(1).max(300),
  description: z.string().nullable(),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  assigneeId: z.string().min(1).nullable(),
  parentTaskId: z.string().uuid().nullable(),
  createdAt: z.coerce.date(),
});

export type Task = z.infer<typeof TaskSchema>;

export const CreateTaskSchema = z.object({
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  workspaceId: z.string().uuid(),
  title: z.string().trim().min(1).max(300),
  description: z.string().nullable().optional().default(null),
  status: TaskStatusSchema.optional().default('TODO'),
  priority: TaskPrioritySchema.optional().default('MEDIUM'),
  assigneeId: z.string().min(1).nullable().optional().default(null),
  parentTaskId: z.string().uuid().nullable().optional().default(null),
});

export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;

export const UpdateTaskSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().nullable().optional(),
  status: TaskStatusSchema.optional(),
  priority: TaskPrioritySchema.optional(),
  assigneeId: z.string().min(1).nullable().optional(),
  parentTaskId: z.string().uuid().nullable().optional(),
});

export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;
