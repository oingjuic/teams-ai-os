# Project: Teams AI Workspace OS

## Architecture & Stack
- Monorepo using npm workspaces:
  - `apps/teams-tab`: React 19, TypeScript, Vite, Fluent UI React v9 (`@fluentui/react-components`), Tiptap + Yjs for real-time collaborative docs.
  - `apps/bot-server`: Node.js, TypeScript, Express, Microsoft 365 Agents SDK (`@microsoft/agents-hosting`), BullMQ, Prisma ORM.
  - `packages/shared`: Shared Zod schemas, TypeScript types, and Adaptive Card JSON builders.
- Database & Queue: PostgreSQL with `pgvector` extension, Redis for BullMQ background workers and Yjs pub/sub.

## Strict Engineering Rules
1. **Validation:** Every LLM response and Teams Adaptive Card submit action MUST be validated with a Zod schema from `packages/shared`. Never trust raw LLM JSON.
2. **Tenant Isolation:** Every database table (`Workspace`, `Task`, `Doc`, `AgentRun`) must include `tenantId` and `channelId`. Every query must filter by `tenantId`.
3. **Idempotency:** All Microsoft Graph webhook handlers and BullMQ jobs must check an idempotency key (`messageId` or `changeKey`) in Redis before creating tasks.
4. **No Mocks:** Do not replace PostgreSQL, Redis, or Entra ID token verification with in-memory arrays or dummy auth bypasses.
5. **UI Theme:** Use Fluent UI v9 design tokens exclusively so the tab adapts automatically to Teams Light, Dark, and High Contrast themes.
