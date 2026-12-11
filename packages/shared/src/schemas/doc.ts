import { z } from 'zod';

export const DocSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  workspaceId: z.string().uuid(),
  title: z.string().trim().min(1).max(300),
  content: z.string(),
  updatedAt: z.coerce.date(),
});

export type Doc = z.infer<typeof DocSchema>;

export const CreateDocSchema = z.object({
  tenantId: z.string().min(1),
  channelId: z.string().min(1),
  workspaceId: z.string().uuid(),
  title: z.string().trim().min(1).max(300),
  content: z.string().default(''),
});

export type CreateDocInput = z.infer<typeof CreateDocSchema>;

export const UpdateDocSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  content: z.string().optional(),
});

export type UpdateDocInput = z.infer<typeof UpdateDocSchema>;
