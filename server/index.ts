import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_MSGS_PER_SEC, TICK_MS } from '../shared/constants.js';
import type { ClientMsg, ServerMsg } from '../shared/protocol.js';
import { LocalAdapter } from './platform/local.js';
import type { Room } from './room.js';
import { RoomManager } from './rooms.js';

const PORT = Number(process.env.PORT ?? 2567);
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const platform = new LocalAdapter();
const roomManager = new RoomManager(platform);

const server = http.createServer((req, res) => {
  const urlPath = (req.url ?? '/').split('?')[0] ?? '/';
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const resolved = path.resolve(DIST_DIR, path.normalize(relPath));

  // Prevent path traversal outside dist/
  if (!resolved.startsWith(DIST_DIR)) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  let filePath = resolved;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not Found (run npm run build or use Vite dev server)');
    return;
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

function sendError(ws: WebSocket, msg: string): void {
  if (ws.readyState === 1) {
    const payload: ServerMsg = { t: 'error', msg };
    ws.send(JSON.stringify(payload));
  }
}

wss.on('connection', (ws, req) => {
  const ip = req.socket.remoteAddress ?? 'unknown';
  let currentRoom: Room | null = null;
  let seatId = 0;

  let msgCount = 0;
  let windowStart = Date.now();

  ws.on('message', async (raw) => {
    const now = Date.now();
    if (now - windowStart >= 1000) {
      msgCount = 0;
      windowStart = now;
    }
    if (++msgCount > MAX_MSGS_PER_SEC) {
      ws.close(1008, 'Rate limit exceeded');
      return;
    }

    let msg: ClientMsg;
    try {
      const parsed: unknown = JSON.parse(raw.toString());
      if (!parsed || typeof parsed !== 'object' || !('t' in parsed)) {
        sendError(ws, 'Invalid message');
        return;
      }
      msg = parsed as ClientMsg;
    } catch {
      sendError(ws, 'Invalid JSON');
      return;
    }

    if (msg.t === 'ping' && typeof msg.c === 'number') {
      const pong: ServerMsg = { t: 'pong', c: msg.c };
      ws.send(JSON.stringify(pong));
      return;
    }

    if (msg.t === 'join' && !currentRoom) {
      const idRes = await platform.identify({
        name: typeof msg.name === 'string' ? msg.name : '',
        avatar: typeof msg.avatar === 'number' ? msg.avatar : 0,
        code: msg.code,
      });
      if ('error' in idRes && typeof idRes.error === 'string') {
        sendError(ws, idRes.error);
        return;
      }

      let roomOrErr: Room | { error: string };
      if (msg.mode === 'quick') {
        roomOrErr = roomManager.findQuickRoom(ip);
      } else if (msg.mode === 'create') {
        roomOrErr = roomManager.createRoom(ip, msg.opts);
      } else if (msg.mode === 'code') {
        const found = msg.code ? roomManager.getRoom(msg.code) : undefined;
        if (!found) {
          sendError(ws, 'Room not found');
          return;
        }
        if (found.state !== 'lobby') {
          sendError(ws, 'Game already started');
          return;
        }
        if (found.isFull()) {
          sendError(ws, 'Room is full');
          return;
        }
        roomOrErr = found;
      } else {
        sendError(ws, 'Invalid join mode');
        return;
      }

      if ('error' in roomOrErr) {
        sendError(ws, roomOrErr.error);
        return;
      }

      const seat = roomOrErr.addHuman(ws, idRes.playerId, idRes.name, idRes.avatar ?? 0);
      if (!seat) {
        sendError(ws, 'Unable to join room');
        return;
      }
      currentRoom = roomOrErr;
      seatId = seat.id;
      return;
    }

    if (msg.t === 'resume' && !currentRoom) {
      if (typeof msg.code !== 'string' || typeof msg.token !== 'string') {
        sendError(ws, 'Invalid resume payload');
        return;
      }
      const res = roomManager.resume(ws, msg.code, msg.token);
      if ('error' in res) {
        sendError(ws, res.error);
        return;
      }
      currentRoom = res.room;
      seatId = res.seatId;
      return;
    }

    if (currentRoom && seatId > 0) {
      currentRoom.handleMsg(seatId, msg);
    }
  });

  ws.on('close', () => {
    if (currentRoom && seatId > 0) {
      currentRoom.handleDisconnect(seatId);
    }
  });
});

// Fixed-step loop with catch-up accumulator
let lastTime = Date.now();
let accumulator = 0;

setInterval(() => {
  const now = Date.now();
  const frameDt = Math.min(250, now - lastTime);
  lastTime = now;
  accumulator += frameDt;

  while (accumulator >= TICK_MS) {
    roomManager.tickAll(TICK_MS);
    accumulator -= TICK_MS;
  }
}, 4);

server.listen(PORT, () => {
  console.log(`Dino Jump server listening on http://localhost:${PORT}`);
});
