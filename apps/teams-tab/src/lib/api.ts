import { z } from 'zod';
import {
  AdaptiveCardActionSchema,
  AgentRunSchema,
  BreakdownPrdRequestSchema,
  CreateTaskSchema,
  DocSchema,
  IntakeMessagePayloadSchema,
  SimilarTaskMatchSchema,
  SubtaskProposalSchema,
  TaskSchema,
  TriggerStandupRequestSchema,
  UpdateDocSchema,
  UpdateTaskSchema,
  WorkspaceSchema,
  type AdaptiveCardAction,
  type AgentRun,
  type BreakdownPrdRequest,
  type CreateTaskInput,
  type Doc,
  type IntakeMessagePayload,
  type SimilarTaskMatch,
  type SubtaskProposal,
  type Task,
  type TriggerStandupRequest,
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

const BreakdownPrdResponseSchema = z.object({
  agentRun: AgentRunSchema,
  adaptiveCard: z.unknown(),
  proposals: z.array(SubtaskProposalSchema),
  similarTasks: z.array(SimilarTaskMatchSchema),
});

const ApproveAgentRunResponseSchema = z.object({
  agentRun: AgentRunSchema,
  createdTasks: z.array(TaskSchema),
});

const SimulateIntakeResponseSchema = z.object({
  queued: z.boolean(),
  duplicate: z.boolean(),
  jobId: z.string().optional(),
  messageId: z.string(),
});

const TriggerStandupResponseSchema = z.object({
  queued: z.boolean(),
  jobId: z.string().optional(),
});

export type BootstrapResponse = z.infer<typeof BootstrapResponseSchema>;
export type BreakdownPrdResponse = z.infer<typeof BreakdownPrdResponseSchema>;
export type ApproveAgentRunResponse = z.infer<typeof ApproveAgentRunResponseSchema>;
export type SimulateIntakeResponse = z.infer<typeof SimulateIntakeResponseSchema>;
export type TriggerStandupResponse = z.infer<typeof TriggerStandupResponseSchema>;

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

export async function fetchTasks(params: {
  tenantId: string;
  channelId: string;
  workspaceId?: string;
}): Promise<Task[]> {
  const search = new URLSearchParams({
    tenantId: params.tenantId,
    channelId: params.channelId,
    ...(params.workspaceId ? { workspaceId: params.workspaceId } : {}),
  });
  const data = await requestJson(
    `/api/tasks?${search.toString()}`,
    { method: 'GET' },
    z.object({ tasks: z.array(TaskSchema) }),
  );
  return data.tasks;
}

export async function listAgentRuns(params: {
  tenantId: string;
  channelId: string;
  workspaceId?: string;
}): Promise<AgentRun[]> {
  const search = new URLSearchParams({
    tenantId: params.tenantId,
    channelId: params.channelId,
    ...(params.workspaceId ? { workspaceId: params.workspaceId } : {}),
  });
  const data = await requestJson(
    `/api/agents/runs?${search.toString()}`,
    { method: 'GET' },
    z.object({ runs: z.array(AgentRunSchema) }),
  );
  return data.runs;
}

export async function breakdownPrd(input: BreakdownPrdRequest): Promise<BreakdownPrdResponse> {
  const validated = BreakdownPrdRequestSchema.parse(input);
  return requestJson(
    '/api/agents/breakdown-prd',
    {
      method: 'POST',
      body: JSON.stringify(validated),
    },
    BreakdownPrdResponseSchema,
  );
}

export async function approveAgentRun(
  action: AdaptiveCardAction,
): Promise<ApproveAgentRunResponse> {
  const validated = AdaptiveCardActionSchema.parse(action);
  return requestJson(
    '/api/agents/approve',
    {
      method: 'POST',
      body: JSON.stringify(validated),
    },
    ApproveAgentRunResponseSchema,
  );
}

export async function simulateIntake(
  input: IntakeMessagePayload,
): Promise<SimulateIntakeResponse> {
  const validated = IntakeMessagePayloadSchema.parse(input);
  return requestJson(
    '/api/agents/simulate-intake',
    {
      method: 'POST',
      body: JSON.stringify(validated),
    },
    SimulateIntakeResponseSchema,
  );
}

export async function triggerStandup(
  input: TriggerStandupRequest,
): Promise<TriggerStandupResponse> {
  const validated = TriggerStandupRequestSchema.parse(input);
  return requestJson(
    '/api/agents/trigger-standup',
    {
      method: 'POST',
      body: JSON.stringify(validated),
    },
    TriggerStandupResponseSchema,
  );
}

export type { Workspace, Task, Doc, AgentRun, SubtaskProposal, SimilarTaskMatch };
