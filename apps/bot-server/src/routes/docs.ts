import { Router } from 'express';
import {
  CreateDocSchema,
  TenantChannelQuerySchema,
  UpdateDocSchema,
} from '@teams-ai-os/shared';
import { prisma } from '../db.js';
import {
  asyncHandler,
  parseWithSchema,
  requireTenantId,
  requireUuidParam,
} from '../lib/validation.js';

export const docsRouter = Router();

docsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = parseWithSchema(TenantChannelQuerySchema, req.query, res, 'query parameters');
    if (!query) return;

    const docs = await prisma.doc.findMany({
      where: {
        tenantId: query.tenantId,
        channelId: query.channelId,
        ...(query.workspaceId ? { workspaceId: query.workspaceId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });

    res.json({ docs });
  }),
);

docsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = parseWithSchema(CreateDocSchema, req.body, res, 'doc payload');
    if (!body) return;

    const workspace = await prisma.workspace.findFirst({
      where: {
        id: body.workspaceId,
        tenantId: body.tenantId,
        channelId: body.channelId,
      },
      select: { id: true },
    });

    if (!workspace) {
      res.status(404).json({ error: 'Workspace not found for tenant and channel' });
      return;
    }

    const doc = await prisma.doc.create({
      data: {
        tenantId: body.tenantId,
        channelId: body.channelId,
        workspaceId: body.workspaceId,
        title: body.title,
        content: body.content,
      },
    });

    res.status(201).json({ doc });
  }),
);

docsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireUuidParam(req, res);
    if (!id) return;

    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const body = parseWithSchema(UpdateDocSchema, req.body, res, 'doc update');
    if (!body) return;

    const existing = await prisma.doc.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const doc = await prisma.doc.update({
      where: { id: existing.id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.content !== undefined ? { content: body.content } : {}),
      },
    });

    res.json({ doc });
  }),
);

docsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireUuidParam(req, res);
    if (!id) return;

    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const existing = await prisma.doc.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });

    if (!existing) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    await prisma.doc.delete({
      where: { id: existing.id },
    });

    res.json({ deleted: true, id: existing.id });
  }),
);
