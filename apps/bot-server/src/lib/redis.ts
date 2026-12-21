import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { Redis } from 'ioredis';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const DEFAULT_REDIS_URL = 'redis://localhost:6379';
const DEFAULT_IDEMPOTENCY_TTL_SECONDS = 86_400; // 24 hours

export interface BullMqRedisConnection {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, never>;
  maxRetriesPerRequest: null;
}

export function getRedisUrl(): string {
  return process.env.REDIS_URL?.trim() || DEFAULT_REDIS_URL;
}

/**
 * Parses `REDIS_URL` into plain connection options compatible with both `ioredis`
 * and BullMQ queues/workers (avoids nested `ioredis` type mismatch issues).
 */
export function getBullMqConnectionOptions(): BullMqRedisConnection {
  const parsed = new URL(getRedisUrl());
  const dbPath = parsed.pathname.replace(/^\/+/, '');
  const db = dbPath ? Number(dbPath) : undefined;

  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: db !== undefined && Number.isInteger(db) && db >= 0 ? db : undefined,
    tls: parsed.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

const globalForRedis = globalThis as unknown as {
  redisClient: Redis | undefined;
};

export const redis: Redis =
  globalForRedis.redisClient ??
  new Redis(getRedisUrl(), {
    maxRetriesPerRequest: null,
    lazyConnect: false,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForRedis.redisClient = redis;
}

redis.on('error', (err) => {
  console.error('Redis client error:', err instanceof Error ? err.message : err);
});

/**
 * Atomically claims an idempotency key in Redis using `SET key 1 EX ttl NX`.
 * Returns `true` if this caller claimed the key (first time seen),
 * or `false` if the key already exists (duplicate notification/job).
 */
export async function claimIdempotencyKey(
  key: string,
  ttlSeconds: number = DEFAULT_IDEMPOTENCY_TTL_SECONDS,
): Promise<boolean> {
  const safeTtl = Math.max(1, Math.floor(ttlSeconds));
  const result = await redis.set(key, '1', 'EX', safeTtl, 'NX');
  return result === 'OK';
}

/**
 * Gracefully disconnects the singleton Redis client during server shutdown.
 */
export async function closeRedisClient(): Promise<void> {
  if (redis.status === 'end') return;
  try {
    await redis.quit();
  } catch {
    redis.disconnect();
  }
}
