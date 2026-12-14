import { Router } from 'express';
import {
  CreateTaskSchema,
  TenantChannelQuerySchema,
  UpdateTaskSchema,
} from '@teams-ai-os/shared';
import { prisma } from '../db.js';
import {
  asyncHandler,
  parseWithSchema,
  requireTenantId,
  requireUuidParam,
} from '../lib/validation.js';

export const tasksRouter = Router();

tasksRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = parseWithSchema(TenantChannelQuerySchema, req.query, res, 'query parameters');
    if (!query) return;

    const tasks = await prisma.task.findMany({
      where: {
        tenantId: query.tenantId,
        channelId: query.channelId,
        ...(query.workspaceId ? { workspaceId: query.workspaceId } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });

    res.json({ tasks });
  }),
);

tasksRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = parseWithSchema(CreateTaskSchema, req.body, res, 'task payload');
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

    if (body.parentTaskId) {
      const parentTask = await prisma.task.findFirst({
        where: {
          id: body.parentTaskId,
          tenantId: body.tenantId,
        },
        select: { id: true },
      });

      if (!parentTask) {
        res.status(404).json({ error: 'Parent task not found for tenant' });
        return;
      }
    }

    const task = await prisma.task.create({
      data: {
        tenantId: body.tenantId,
        channelId: body.channelId,
        workspaceId: body.workspaceId,
        title: body.title,
        description: body.description,
        status: body.status,
        priority: body.priority,
        assigneeId: body.assigneeId,
        parentTaskId: body.parentTaskId,
      },
    });

    res.status(201).json({ task });
  }),
);

tasksRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireUuidParam(req, res);
    if (!id) return;

    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const body = parseWithSchema(UpdateTaskSchema, req.body, res, 'task update');
    if (!body) return;

    const existing = await prisma.task.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    if (body.parentTaskId) {
      if (body.parentTaskId === existing.id) {
        res.status(400).json({ error: 'Task cannot be its own parent' });
        return;
      }

      const parentTask = await prisma.task.findFirst({
        where: {
          id: body.parentTaskId,
          tenantId,
        },
        select: { id: true },
      });

      if (!parentTask) {
        res.status(404).json({ error: 'Parent task not found for tenant' });
        return;
      }
    }

    const task = await prisma.task.update({
      where: { id: existing.id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.priority !== undefined ? { priority: body.priority } : {}),
        ...(body.assigneeId !== undefined ? { assigneeId: body.assigneeId } : {}),
        ...(body.parentTaskId !== undefined ? { parentTaskId: body.parentTaskId } : {}),
      },
    });

    res.json({ task });
  }),
);

tasksRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = requireUuidParam(req, res);
    if (!id) return;

    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const existing = await prisma.task.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });

    if (!existing) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    await prisma.task.delete({
      where: { id: existing.id },
    });

    res.json({ deleted: true, id: existing.id });
  }),
);
