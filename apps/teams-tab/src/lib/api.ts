import { z } from 'zod';
import {
  CreateTaskSchema,
  DocSchema,
  TaskSchema,
  UpdateDocSchema,
  UpdateTaskSchema,
  WorkspaceSchema,
  type CreateTaskInput,
  type Doc,
  type Task,
  type UpdateDocInput,
  type UpdateTaskInput,
  type Workspace,
} from '@teams-ai-os/shared';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

const BootstrapResponseSchema = z.object({
  workspace: WorkspaceSchema,
  docs: z.array(DocSchema),
  tasks: z.array(TaskSchema),
  bootstrapped: z.boolean(),
});

export type BootstrapResponse = z.infer<typeof BootstrapResponseSchema>;

async function requestJson<T>(
  url: string,
  options: RequestInit,
  schema: z.ZodType<T>,
): Promise<T> {
  const response = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    try {
      const errorBody = (await response.json()) as { error?: string; message?: string };
      errorMessage = errorBody.error ?? errorBody.message ?? errorMessage;
    } catch {
      // Ignore non-JSON error payloads
    }
    throw new Error(errorMessage);
  }

  const raw: unknown = await response.json();
  return schema.parse(raw);
}

export async function bootstrapWorkspace(params: {
  tenantId: string;
  channelId: string;
  name?: string;
}): Promise<BootstrapResponse> {
  return requestJson(
    '/api/workspaces/bootstrap',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    BootstrapResponseSchema,
  );
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  const validated = CreateTaskSchema.parse(input);
  const data = await requestJson(
    '/api/tasks',
    {
      method: 'POST',
      body: JSON.stringify(validated),
    },
    z.object({ task: TaskSchema }),
  );
  return data.task;
}

export async function updateTask(
  id: string,
  tenantId: string,
  patch: UpdateTaskInput,
): Promise<Task> {
  const validated = UpdateTaskSchema.parse(patch);
  const query = new URLSearchParams({ tenantId }).toString();
  const data = await requestJson(
    `/api/tasks/${encodeURIComponent(id)}?${query}`,
    {
      method: 'PATCH',
      body: JSON.stringify(validated),
    },
    z.object({ task: TaskSchema }),
  );
  return data.task;
}

export async function deleteTask(id: string, tenantId: string): Promise<void> {
  const query = new URLSearchParams({ tenantId }).toString();
  await requestJson(
    `/api/tasks/${encodeURIComponent(id)}?${query}`,
    { method: 'DELETE' },
    z.object({ deleted: z.boolean(), id: z.string() }),
  );
}

export async function updateDoc(
  id: string,
  tenantId: string,
  patch: UpdateDocInput,
): Promise<Doc> {
  const validated = UpdateDocSchema.parse(patch);
  const query = new URLSearchParams({ tenantId }).toString();
  const data = await requestJson(
    `/api/docs/${encodeURIComponent(id)}?${query}`,
    {
      method: 'PATCH',
      body: JSON.stringify(validated),
    },
    z.object({ doc: DocSchema }),
  );
  return data.doc;
}

export type { Workspace, Task, Doc };
