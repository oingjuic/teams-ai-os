import {
  IntakeClassificationSchema,
  PrdBreakdownOutputSchema,
  SimilarTaskMatchSchema,
  type IntakeClassification,
  type SimilarTaskMatch,
  type SubtaskProposal,
} from '@teams-ai-os/shared';
import { prisma } from '../db.js';

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_CHAT_MODEL = 'gpt-4o-mini';
const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small';
const EXPECTED_EMBEDDING_DIMENSIONS = 1536;
const DUPLICATE_MAX_DISTANCE = 0.35;
const REQUEST_TIMEOUT_MS = 45_000;

export class AiConfigurationError extends Error {
  readonly statusCode = 503;

  constructor(message: string) {
    super(message);
    this.name = 'AiConfigurationError';
  }
}

export class AiExecutionError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = 'AiExecutionError';
    this.statusCode = statusCode;
  }
}

interface OpenAiConfig {
  apiKey: string;
  baseUrl: string;
  chatModel: string;
  embeddingModel: string;
}

interface OpenAiChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
}

interface OpenAiEmbeddingResponse {
  data?: Array<{
    embedding?: number[];
  }>;
  error?: {
    message?: string;
  };
}

interface RawSimilarTaskRow {
  id: string;
  title: string;
  status: string;
  priority: string;
  distance: number | string;
  similarity: number | string;
}

function getOpenAiConfig(): OpenAiConfig {
  const apiKey = process.env.OPENAI_API_KEY?.trim() ?? '';
  if (!apiKey) {
    throw new AiConfigurationError(
      'OPENAI_API_KEY is missing or empty. Set OPENAI_API_KEY in .env to enable AI PRD breakdown and embeddings.',
    );
  }

  const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || DEFAULT_OPENAI_BASE_URL).replace(
    /\/+$/,
    '',
  );
  const chatModel = process.env.OPENAI_MODEL?.trim() || DEFAULT_CHAT_MODEL;
  const embeddingModel =
    process.env.OPENAI_EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;

  return { apiKey, baseUrl, chatModel, embeddingModel };
}

function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(h[1-6]|p|li|div|br|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

function formatPgVector(values: number[]): string {
  if (values.length !== EXPECTED_EMBEDDING_DIMENSIONS) {
    throw new AiExecutionError(
      `Expected a ${EXPECTED_EMBEDDING_DIMENSIONS}-dimensional embedding, received ${values.length}.`,
    );
  }
  for (const value of values) {
    if (!Number.isFinite(value)) {
      throw new AiExecutionError('Embedding vector contains non-finite numeric values.');
    }
  }
  return `[${values.join(',')}]`;
}

async function generateEmbedding(text: string, config: OpenAiConfig): Promise<number[]> {
  const response = await fetch(`${config.baseUrl}/embeddings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.embeddingModel,
      input: text.slice(0, 24_000),
      dimensions: EXPECTED_EMBEDDING_DIMENSIONS,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const rawBody = (await response.json().catch(() => null)) as OpenAiEmbeddingResponse | null;
  if (!response.ok) {
    throw new AiExecutionError(
      `Embedding API error (${response.status}): ${rawBody?.error?.message ?? 'Unknown error'}`,
    );
  }

  const embedding = rawBody?.data?.[0]?.embedding;
  if (!Array.isArray(embedding) || embedding.length !== EXPECTED_EMBEDDING_DIMENSIONS) {
    throw new AiExecutionError(
      `Embedding API did not return a ${EXPECTED_EMBEDDING_DIMENSIONS}-dimensional vector.`,
    );
  }

  return embedding;
}

async function requestStructuredProposals(
  docTitle: string,
  plainText: string,
  config: OpenAiConfig,
): Promise<SubtaskProposal[]> {
  const systemPrompt = [
    'You are a senior engineering lead converting a Product Requirements Document (PRD) into actionable engineering tasks.',
    'Respond ONLY with a valid JSON object matching this exact schema:',
    '{',
    '  "subtasks": [',
    '    {',
    '      "title": "short imperative task title (max 300 chars)",',
    '      "description": "concise technical scope and acceptance criteria",',
    '      "priority": "LOW" | "MEDIUM" | "HIGH" | "URGENT",',
    '      "estimatedHours": number (> 0 and <= 1000),',
    '      "rationale": "why this task is necessary based on the PRD"',
    '    }',
    '  ]',
    '}',
    'Produce between 3 and 8 concrete, non-overlapping subtasks.',
  ].join('\n');

  const userPrompt = `PRD Title: ${docTitle}\n\nPRD Content:\n${plainText.slice(0, 24_000)}`;

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.chatModel,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const rawBody = (await response.json().catch(() => null)) as OpenAiChatResponse | null;
  if (!response.ok) {
    throw new AiExecutionError(
      `Chat completion API error (${response.status}): ${rawBody?.error?.message ?? 'Unknown error'}`,
    );
  }

  const content = rawBody?.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    throw new AiExecutionError('LLM returned an empty response.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(content);
  } catch {
    throw new AiExecutionError('LLM response was not valid JSON.');
  }

  const validated = PrdBreakdownOutputSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new AiExecutionError(
      `LLM response failed schema validation: ${validated.error.issues
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; ')}`,
    );
  }

  return validated.data.subtasks;
}

export interface PrdBreakdownAnalysisResult {
  proposals: SubtaskProposal[];
  similarTasks: SimilarTaskMatch[];
  embeddingStored: boolean;
}

/**
 * Generates structured subtask proposals from a PRD, stores the 1536-dim embedding
 * on `Doc.embedding`, and queries tenant-scoped `Task.embedding` vectors via pgvector
 * cosine distance (`<=>`) to warn about potential duplicate tasks.
 */
export async function analyzePrdAndDetectDuplicates(params: {
  tenantId: string;
  docId: string;
  docTitle: string;
  docContent: string;
}): Promise<PrdBreakdownAnalysisResult> {
  const config = getOpenAiConfig();
  const plainText = stripHtml(params.docContent);

  if (!plainText) {
    throw new AiExecutionError('Document content is empty. Add requirements before breaking down.', 400);
  }

  const combinedText = `${params.docTitle}\n\n${plainText}`;

  const [proposals, embedding] = await Promise.all([
    requestStructuredProposals(params.docTitle, plainText, config),
    generateEmbedding(combinedText, config),
  ]);

  const vectorLiteral = formatPgVector(embedding);

  await prisma.$executeRaw`
    UPDATE "Doc"
    SET "embedding" = ${vectorLiteral}::vector
    WHERE "id" = ${params.docId}::uuid
      AND "tenantId" = ${params.tenantId}
  `;

  const rawRows = await prisma.$queryRaw<RawSimilarTaskRow[]>`
    SELECT
      "id",
      "title",
      "status"::text AS "status",
      "priority"::text AS "priority",
      ("embedding" <=> ${vectorLiteral}::vector) AS "distance",
      (1 - ("embedding" <=> ${vectorLiteral}::vector)) AS "similarity"
    FROM "Task"
    WHERE "tenantId" = ${params.tenantId}
      AND "embedding" IS NOT NULL
      AND ("embedding" <=> ${vectorLiteral}::vector) <= ${DUPLICATE_MAX_DISTANCE}
    ORDER BY "embedding" <=> ${vectorLiteral}::vector ASC
    LIMIT 5
  `;

  const similarTasks: SimilarTaskMatch[] = [];
  for (const row of rawRows) {
    const parsed = SimilarTaskMatchSchema.safeParse({
      id: row.id,
      title: row.title,
      status: row.status,
      priority: row.priority,
      distance: Number(row.distance),
      similarity: Number(row.similarity),
    });
    if (parsed.success) {
      similarTasks.push(parsed.data);
    }
  }

  return {
    proposals,
    similarTasks,
    embeddingStored: true,
  };
}

/**
 * Classifies an incoming Microsoft Teams channel message using OpenAI / compatible API
 * and strictly validates the structured JSON output with `IntakeClassificationSchema`.
 */
export async function classifyIntakeMessage(params: {
  senderName: string;
  text: string;
}): Promise<IntakeClassification> {
  const config = getOpenAiConfig();

  const systemPrompt = [
    'You are a Microsoft Teams engineering triage assistant.',
    'Classify whether the incoming channel message reports a BLOCKER, an ACTION_ITEM, or NONE (general chatter / FYI).',
    'Respond ONLY with a valid JSON object matching this exact schema:',
    '{',
    '  "kind": "BLOCKER" | "ACTION_ITEM" | "NONE",',
    '  "shouldCreateTask": boolean,',
    '  "title": "short imperative task title (required if shouldCreateTask is true, max 300 chars)",',
    '  "description": "concise context and suggested next step (required if shouldCreateTask is true)",',
    '  "priority": "LOW" | "MEDIUM" | "HIGH" | "URGENT",',
    '  "suggestedStatus": "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE",',
    '  "rationale": "brief explanation of why you classified the message this way"',
    '}',
    'Rules:',
    '- If the message mentions an outage, 5xx error, missing permission, or something blocking work, set kind="BLOCKER", shouldCreateTask=true, suggestedStatus="BLOCKED", priority="HIGH" or "URGENT".',
    '- If the message requests concrete follow-up work without an active blocker, set kind="ACTION_ITEM", shouldCreateTask=true, suggestedStatus="TODO".',
    '- Otherwise set kind="NONE" and shouldCreateTask=false.',
  ].join('\n');

  const userPrompt = `Sender: ${params.senderName}\nMessage:\n${params.text.slice(0, 4_000)}`;

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.chatModel,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const rawBody = (await response.json().catch(() => null)) as OpenAiChatResponse | null;
  if (!response.ok) {
    throw new AiExecutionError(
      `Intake classification API error (${response.status}): ${rawBody?.error?.message ?? 'Unknown error'}`,
    );
  }

  const content = rawBody?.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    throw new AiExecutionError('LLM returned an empty intake classification response.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(content);
  } catch {
    throw new AiExecutionError('LLM intake classification response was not valid JSON.');
  }

  const validated = IntakeClassificationSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new AiExecutionError(
      `LLM intake classification failed schema validation: ${validated.error.issues
        .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
        .join('; ')}`,
    );
  }

  return validated.data;
}
