import { Router } from 'express';
import {
  BootstrapWorkspaceSchema,
  CreateWorkspaceSchema,
  TenantChannelQuerySchema,
  UpdateWorkspaceSchema,
} from '@teams-ai-os/shared';
import { prisma } from '../db.js';
import {
  asyncHandler,
  parseWithSchema,
  requireTenantId,
  requireUuidParam,
} from '../lib/validation.js';

const DEFAULT_PRD_CONTENT = [
  '<h1>Q3 Teams AI Workspace OS — Product Requirements</h1>',
  '<p><strong>Objective:</strong> Bring real-time collaborative specs, AI task decomposition, and Kanban execution directly into Microsoft Teams channels.</p>',
  '<h2>1. Core User Flows</h2>',
  '<ul>',
  '<li><strong>Collaborative PRD Authoring:</strong> Channel members co-edit specifications in real time with Yjs CRDT synchronization.</li>',
  '<li><strong>One-Click AI Breakdown:</strong> Convert structured PRD sections into prioritized, assignable engineering tasks.</li>',
  '<li><strong>Live Channel Kanban:</strong> Track task status transitions (<code>TODO</code>, <code>IN_PROGRESS</code>, <code>BLOCKED</code>, <code>DONE</code>) with tenant-isolated persistence.</li>',
  '</ul>',
  '<h2>2. Non-Functional Requirements</h2>',
  '<ul>',
  '<li>Strict tenant and channel isolation on every PostgreSQL query.</li>',
  '<li>Fluent UI v9 theme parity across Teams Light, Dark, and High Contrast modes.</li>',
  '</ul>',
].join('');

export const workspacesRouter = Router();

workspacesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = parseWithSchema(TenantChannelQuerySchema, req.query, res, 'query parameters');
    if (!query) return;

    const workspaces = await prisma.workspace.findMany({
      where: {
        tenantId: query.tenantId,
        channelId: query.channelId,
      },
      orderBy: { createdAt: 'asc' },
    });

    res.json({ workspaces });
  }),
);

workspacesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = parseWithSchema(CreateWorkspaceSchema, req.body, res, 'workspace payload');
    if (!body) return;

    const workspace = await prisma.workspace.create({
      data: {
        tenantId: body.tenantId,
        channelId: body.channelId,
        name: body.name,
      },
    });

    res.status(201).json({ workspace });
  }),
);

workspacesRouter.post(
  '/bootstrap',
  asyncHandler(async (req, res) => {
    const body = parseWithSchema(BootstrapWorkspaceSchema, req.body, res, 'bootstrap payload');
    if (!body) return;

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.workspace.findFirst({
        where: {
          tenantId: body.tenantId,
          channelId: body.channelId,
        },
        orderBy: { createdAt: 'asc' },
      });

      if (existing) {
        const [docs, tasks] = await Promise.all([
          tx.doc.findMany({
            where: {
              tenantId: body.tenantId,
              channelId: body.channelId,
              workspaceId: existing.id,
            },
            orderBy: { updatedAt: 'desc' },
          }),
          tx.task.findMany({
            where: {
              tenantId: body.tenantId,
              channelId: body.channelId,
              workspaceId: existing.id,
            },
            orderBy: { createdAt: 'asc' },
          }),
        ]);

        return {
          workspace: existing,
          docs,
          tasks,
          bootstrapped: false,
        };
      }

      const workspace = await tx.workspace.create({
        data: {
          tenantId: body.tenantId,
          channelId: body.channelId,
          name: body.name ?? 'Channel Workspace',
        },
      });

      const prdDoc = await tx.doc.create({
        data: {
          tenantId: body.tenantId,
          channelId: body.channelId,
          workspaceId: workspace.id,
          title: 'Teams AI Workspace OS — PRD',
          content: DEFAULT_PRD_CONTENT,
        },
      });

      const starterTasks = [
        {
          title: 'Wire Entra ID SSO token verification',
          description: 'Validate incoming Teams tab bearer tokens against Microsoft Entra ID JWKS.',
          status: 'TODO' as const,
          priority: 'HIGH' as const,
        },
        {
          title: 'Implement real-time Yjs collaborative PRD editor',
          description: 'Connect Tiptap editor with y-websocket relay scoped by tenantId and docId.',
          status: 'IN_PROGRESS' as const,
          priority: 'URGENT' as const,
        },
        {
          title: 'Provision Azure Bot registration & Graph webhook secret',
          description: 'Waiting on tenant admin consent for ChannelMessage.Read.All permissions.',
          status: 'BLOCKED' as const,
          priority: 'MEDIUM' as const,
        },
        {
          title: 'Initialize pgvector schema and shared Zod contracts',
          description: 'Set up Workspace, Task, and Doc tables with tenantId + channelId indexes.',
          status: 'DONE' as const,
          priority: 'LOW' as const,
        },
      ];

      const tasks = await Promise.all(
        starterTasks.map((task) =>
          tx.task.create({
            data: {
              tenantId: body.tenantId,
              channelId: body.channelId,
              workspaceId: workspace.id,
              title: task.title,
              description: task.description,
              status: task.status,
              priority: task.priority,
            },
          }),
        ),
      );

      return {
        workspace,
        docs: [prdDoc],
        tasks,
        bootstrapped: true,
      };
    });

    res.status(result.bootstrapped ? 201 : 200).json(result);
  }),
);

workspacesRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireUuidParam(req, res);
    if (!id) return;

    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const body = parseWithSchema(UpdateWorkspaceSchema, req.body, res, 'workspace update');
    if (!body) return;

    const existing = await prisma.workspace.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }

    const workspace = await prisma.workspace.update({
      where: { id: existing.id },
      data: { name: body.name },
    });

    res.json({ workspace });
  }),
);

workspacesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireUuidParam(req, res);
    if (!id) return;

    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const existing = await prisma.workspace.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }

    await prisma.workspace.delete({
      where: { id: existing.id },
    });

    res.json({ deleted: true, id: existing.id });
  }),
);
