import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { UuidParamSchema } from '@teams-ai-os/shared';
import { prisma } from '../db.js';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const ROOM_CLEANUP_DELAY_MS = 30_000;

interface YjsRoom {
  key: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  conns: Map<WebSocket, Set<number>>;
  cleanupTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, YjsRoom>();

function rawDataToUint8Array(data: RawData): Uint8Array {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (Array.isArray(data)) {
    return new Uint8Array(Buffer.concat(data));
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function sendBinary(conn: WebSocket, payload: Uint8Array): void {
  if (conn.readyState === WebSocket.OPEN) {
    conn.send(payload);
  }
}

function getOrCreateRoom(roomKey: string): YjsRoom {
  const existing = rooms.get(roomKey);
  if (existing) {
    if (existing.cleanupTimer) {
      clearTimeout(existing.cleanupTimer);
      existing.cleanupTimer = null;
    }
    return existing;
  }

  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  const conns = new Map<WebSocket, Set<number>>();

  const room: YjsRoom = {
    key: roomKey,
    doc,
    awareness,
    conns,
    cleanupTimer: null,
  };

  doc.on('update', (update: Uint8Array, origin: unknown) => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    const message = encoding.toUint8Array(encoder);

    for (const conn of room.conns.keys()) {
      if (conn !== origin) {
        sendBinary(conn, message);
      }
    }
  });

  awareness.on(
    'update',
    (
      { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) => {
      const changedClients = added.concat(updated, removed);
      if (origin instanceof WebSocket) {
        const controlledIds = room.conns.get(origin);
        if (controlledIds) {
          for (const id of added) controlledIds.add(id);
          for (const id of updated) controlledIds.add(id);
          for (const id of removed) controlledIds.delete(id);
        }
      }

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients),
      );
      const message = encoding.toUint8Array(encoder);

      for (const conn of room.conns.keys()) {
        sendBinary(conn, message);
      }
    },
  );

  rooms.set(roomKey, room);
  return room;
}

function scheduleRoomCleanup(room: YjsRoom): void {
  if (room.conns.size > 0 || room.cleanupTimer) return;

  room.cleanupTimer = setTimeout(() => {
    if (room.conns.size === 0) {
      room.awareness.destroy();
      room.doc.destroy();
      rooms.delete(room.key);
    }
  }, ROOM_CLEANUP_DELAY_MS);
}

function rejectUpgrade(socket: Duplex, statusLine: string): void {
  if (!socket.destroyed) {
    socket.write(`HTTP/1.1 ${statusLine}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  }
}

function parseYjsUpgradeRequest(req: IncomingMessage): { docId: string; tenantId: string } | null {
  if (!req.url) return null;
  const parsedUrl = new URL(req.url, 'http://localhost');
  if (!parsedUrl.pathname.startsWith('/yjs/')) {
    return null;
  }

  const rawDocId = parsedUrl.pathname.slice('/yjs/'.length).replace(/\/+$/, '');
  const docIdCheck = UuidParamSchema.safeParse({ id: rawDocId });
  const tenantId = parsedUrl.searchParams.get('tenantId')?.trim() ?? '';

  if (!docIdCheck.success || !tenantId) {
    return null;
  }

  return { docId: docIdCheck.data.id, tenantId };
}

function handleConnection(conn: WebSocket, roomKey: string): void {
  const room = getOrCreateRoom(roomKey);
  room.conns.set(conn, new Set<number>());

  conn.on('message', (rawData) => {
    try {
      const message = rawDataToUint8Array(rawData);
      const decoder = decoding.createDecoder(message);
      const messageType = decoding.readVarUint(decoder);

      if (messageType === MESSAGE_SYNC) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, room.doc, conn);
        if (encoding.length(encoder) > 1) {
          sendBinary(conn, encoding.toUint8Array(encoder));
        }
      } else if (messageType === MESSAGE_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(
          room.awareness,
          decoding.readVarUint8Array(decoder),
          conn,
        );
      }
    } catch (error) {
      console.error('Yjs message handling error:', error);
    }
  });

  conn.on('close', () => {
    const controlledIds = room.conns.get(conn);
    room.conns.delete(conn);
    if (controlledIds && controlledIds.size > 0) {
      awarenessProtocol.removeAwarenessStates(room.awareness, Array.from(controlledIds), null);
    }
    scheduleRoomCleanup(room);
  });

  const syncEncoder = encoding.createEncoder();
  encoding.writeVarUint(syncEncoder, MESSAGE_SYNC);
  syncProtocol.writeSyncStep1(syncEncoder, room.doc);
  sendBinary(conn, encoding.toUint8Array(syncEncoder));

  const awarenessStates = room.awareness.getStates();
  if (awarenessStates.size > 0) {
    const awarenessEncoder = encoding.createEncoder();
    encoding.writeVarUint(awarenessEncoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      awarenessEncoder,
      awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(awarenessStates.keys())),
    );
    sendBinary(conn, encoding.toUint8Array(awarenessEncoder));
  }
}

/**
 * Attaches a `ws` WebSocket server to the HTTP server to relay Yjs sync & awareness per tenant-scoped docId.
 */
export function attachYjsWebSocketServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    if (!req.url?.startsWith('/yjs/')) {
      rejectUpgrade(socket, '404 Not Found');
      return;
    }

    const parsed = parseYjsUpgradeRequest(req);
    if (!parsed) {
      rejectUpgrade(socket, '400 Bad Request');
      return;
    }

    void prisma.doc
      .findFirst({
        where: {
          id: parsed.docId,
          tenantId: parsed.tenantId,
        },
        select: { id: true },
      })
      .then((doc) => {
        if (!doc) {
          rejectUpgrade(socket, '404 Not Found');
          return;
        }
        if (socket.destroyed) return;

        wss.handleUpgrade(req, socket, head, (ws) => {
          handleConnection(ws, `${parsed.tenantId}:${parsed.docId}`);
        });
      })
      .catch((error) => {
        console.error('Failed to authorize Yjs WebSocket upgrade:', error);
        rejectUpgrade(socket, '500 Internal Server Error');
      });
  });

  return wss;
}
