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

export const UpdateWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(200),
});

export type UpdateWorkspaceInput = z.infer<typeof UpdateWorkspaceSchema>;

export const BootstrapWorkspaceSchema = z.object({
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  name: z.string().trim().min(1).max(200).optional(),
});

export type BootstrapWorkspaceInput = z.infer<typeof BootstrapWorkspaceSchema>;

export const TenantChannelQuerySchema = z.object({
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  workspaceId: z.string().uuid().optional(),
});

export type TenantChannelQuery = z.infer<typeof TenantChannelQuerySchema>;

export const TenantScopeQuerySchema = z.object({
  tenantId: z.string().min(1),
});

export type TenantScopeQuery = z.infer<typeof TenantScopeQuerySchema>;

export const UuidParamSchema = z.object({
  id: z.string().uuid(),
});
