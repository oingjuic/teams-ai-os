import { z } from 'zod';

export const WorkspaceSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  name: z.string().trim().min(1).max(200),
  createdAt: z.coerce.date(),
});

export type Workspace = z.infer<typeof WorkspaceSchema>;

export const CreateWorkspaceSchema = WorkspaceSchema.omit({
  id: true,
  createdAt: true,
});

export type CreateWorkspaceInput = z.infer<typeof CreateWorkspaceSchema>;
