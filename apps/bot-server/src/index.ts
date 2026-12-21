import http from 'node:http';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { prisma } from './db.js';
import { agentsRouter } from './routes/agents.js';
import { docsRouter } from './routes/docs.js';
import { messagesRouter } from './routes/messages.js';
import { tasksRouter } from './routes/tasks.js';
import { workspacesRouter } from './routes/workspaces.js';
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
    res.json({ status: 'ok', database: 'connected' });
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
  server.listen(port, () => {
    console.log(`Bot server & Yjs relay listening on port ${port}`);
  });
}
