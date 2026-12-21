import http from 'node:http';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { prisma } from './db.js';
import { closeRedisClient, redis } from './lib/redis.js';
import { closeAgentQueues, ensureStandupCronSchedule } from './queues/agent-queue.js';
import { agentsRouter } from './routes/agents.js';
import { docsRouter } from './routes/docs.js';
import { messagesRouter } from './routes/messages.js';
import { tasksRouter } from './routes/tasks.js';
import { agentTriggersRouter, graphWebhooksRouter } from './routes/webhooks.js';
import { workspacesRouter } from './routes/workspaces.js';
import { startIntakeWorker } from './workers/intake-worker.js';
import { startStandupWorker } from './workers/standup-worker.js';
import { attachYjsWebSocketServer } from './ws/yjs-server.js';

export const app = express();

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((origin) => origin.trim())
  : true;

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);
app.use(express.json({ limit: '2mb' }));

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const redisPong = await redis.ping().catch(() => 'disconnected');
    res.json({
      status: 'ok',
      database: 'connected',
      redis: redisPong === 'PONG' ? 'connected' : 'disconnected',
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

app.use('/api/workspaces', workspacesRouter);
app.use('/api/tasks', tasksRouter);
app.use('/api/docs', docsRouter);
app.use('/api/agents', agentsRouter);
app.use('/api/agents', agentTriggersRouter);
app.use('/api/webhooks', graphWebhooksRouter);
app.use('/api/messages', messagesRouter);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err instanceof Error ? err.message : 'Unknown error',
  });
});

export function createBotHttpServer(): http.Server {
  const server = http.createServer(app);
  attachYjsWebSocketServer(server);
  return server;
}

const port = Number(process.env.PORT ?? 3978);

const isMainModule =
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`).href;

if (isMainModule) {
  const server = createBotHttpServer();
  const intakeWorker = startIntakeWorker();
  const standupWorker = startStandupWorker();

  void ensureStandupCronSchedule().catch((err) => {
    console.error('Failed to register standup cron schedule:', err);
  });

  server.listen(port, () => {
    console.log(`Bot server, Yjs relay & BullMQ workers listening on port ${port}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down gracefully...`);

    server.close(() => {
      void Promise.allSettled([
        intakeWorker.close(),
        standupWorker.close(),
        closeAgentQueues(),
        closeRedisClient(),
        prisma.$disconnect(),
      ]).finally(() => {
        process.exit(0);
      });
    });

    setTimeout(() => {
      console.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
