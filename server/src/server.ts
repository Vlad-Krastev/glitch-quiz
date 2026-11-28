import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Server, type Socket } from 'socket.io';
import type { ActionResult, ClientAction, JoinRequest, JoinResult, Question, Room } from '@glitchquiz/shared';
import { applyAction, maybeAutoReveal } from './game/engine.js';
import { createSaver, isExpired, restoreRoom, type SnapshotStore } from './persist/store.js';
import { generateCode, normalizeCode } from './room/codes.js';
import { createRoom, joinRoom, setConnected, transferHostIfAway, validName } from './room/players.js';
import { toView } from './view.js';
import { createHttpHandler } from './http.js';

export interface ServerOptions {
  port: number;
  passcodeSha256: string; // hex; the plain passcode never needs to reach the server's config
  staticDir?: string;
  socketUrl?: string;
  allowedOrigins: string[];
  store: SnapshotStore;
  bank: Question[];
  now?: () => number;
}

interface Binding {
  code: string;
  playerId: string | null; // null = TV view
}

const digest = (s: string) => createHash('sha256').update(s).digest();
const passcodeMatches = (given: unknown, expected: Buffer) => typeof given === 'string' && timingSafeEqual(digest(given), expected);

export async function startServer(opts: ServerOptions): Promise<{ url: string; close(): Promise<void> }> {
  const now = opts.now ?? Date.now;
  const passcodeHash = Buffer.from(opts.passcodeSha256, 'hex');
  if (passcodeHash.length !== 32) throw new Error('passcodeSha256 must be a 64-character hex SHA-256');
  const rooms = new Map<string, Room>();
  const connections = new Map<string, number>(); // "code:playerId" → open sockets
  let closing = false; // shutdown disconnects everyone: that must not count as players leaving
  const saver = createSaver(opts.store);

  for (const room of await opts.store.loadAll()) {
    if (isExpired(room, now())) await opts.store.remove(room.code);
    else rooms.set(room.code, restoreRoom(room, now()));
  }

  const handle = createHttpHandler({ staticDir: opts.staticDir, socketUrl: opts.socketUrl });
  const http = createServer((req, res) => void handle(req, res));
  const io = new Server(http, {
    cors: { origin: opts.allowedOrigins },
    // CORS alone doesn't cover WebSocket upgrades, so check the Origin header on every handshake.
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      callback(null, !origin || opts.allowedOrigins.includes(origin));
    },
  });

  function broadcast(room: Room): void {
    for (const id of io.sockets.adapter.rooms.get(room.code) ?? []) {
      const socket = io.sockets.sockets.get(id);
      const binding = socket?.data as Binding | undefined;
      if (socket && binding?.code === room.code) socket.emit('state', toView(room, binding.playerId));
    }
  }

  /**
   * After any change: save and push views. `reveal` is false for joins: after a restart the first
   * player back must not trigger the reveal for everyone still reconnecting.
   * Never throws: one broken room must not take the process (and every other room) down.
   */
  function changed(room: Room, reveal = true): void {
    try {
      if (reveal) maybeAutoReveal(room);
      saver.schedule(room);
      broadcast(room);
    } catch (error) {
      console.error(`room ${room.code} update failed:`, error);
    }
  }

  async function findRoom(code: string): Promise<Room | null> {
    let room = rooms.get(code) ?? null;
    if (!room) {
      const stored = await opts.store.load(code);
      if (stored) rooms.set(code, (room = restoreRoom(stored, now())));
    }
    if (room && isExpired(room, now())) {
      rooms.delete(code);
      await opts.store.remove(code);
      return null;
    }
    return room;
  }

  function release(socket: Socket): void {
    const binding = socket.data as Binding | undefined;
    if (!binding?.code) return;
    socket.leave(binding.code);
    socket.data = {};
    const room = rooms.get(binding.code);
    if (!room || !binding.playerId || closing) return;
    const key = `${binding.code}:${binding.playerId}`;
    const left = (connections.get(key) ?? 1) - 1;
    if (left > 0) {
      connections.set(key, left);
      return;
    }
    connections.delete(key);
    setConnected(room, binding.playerId, false, now());
    changed(room);
  }

  async function handleJoin(socket: Socket, req: JoinRequest): Promise<JoinResult> {
    if (typeof req !== 'object' || req === null) return { ok: false, error: 'Невалидна заявка' };
    let room: Room | null;
    let playerId: string | null = null;
    let token = '';
    if (!req.code) {
      if (!passcodeMatches(req.passcode, passcodeHash)) return { ok: false, error: 'Грешна парола' };
      if (!validName(String(req.name ?? ''))) return { ok: false, error: 'Въведи име (до 20 знака)' };
      const created = createRoom(generateCode(new Set(rooms.keys())), String(req.name), now());
      room = created.room;
      rooms.set(room.code, room);
      ({ id: playerId, token } = created.player);
    } else {
      room = await findRoom(normalizeCode(String(req.code)));
      if (!room) return { ok: false, error: 'Няма такава стая' };
      if (!req.tv) {
        const joined = joinRoom(room, { name: String(req.name ?? ''), token: typeof req.token === 'string' ? req.token : undefined }, now());
        if ('error' in joined) return { ok: false, error: joined.error };
        ({ id: playerId, token } = joined.player);
      }
    }
    release(socket);
    socket.data = { code: room.code, playerId } satisfies Binding;
    await socket.join(room.code);
    if (playerId) {
      const key = `${room.code}:${playerId}`;
      connections.set(key, (connections.get(key) ?? 0) + 1);
    }
    changed(room, false);
    return { ok: true, token, playerId, code: room.code };
  }

  function handleAction(socket: Socket, action: ClientAction): ActionResult {
    const binding = socket.data as Binding | undefined;
    const room = binding?.code ? rooms.get(binding.code) : undefined;
    if (!room || !binding?.playerId) return { ok: false, error: 'Не си в стая' };
    if (typeof action !== 'object' || action === null || typeof action.type !== 'string') return { ok: false, error: 'Невалидна заявка' };
    const result = applyAction(room, binding.playerId, action, { bank: opts.bank, now: now() });
    if (result.ok) changed(room);
    return result;
  }

  io.on('connection', (socket) => {
    socket.data = {};
    socket.on('join', async (req: JoinRequest, ack?: (r: JoinResult) => void) => {
      const result = await handleJoin(socket, req).catch((): JoinResult => ({ ok: false, error: 'Грешка на сървъра' }));
      if (typeof ack === 'function') ack(result);
    });
    socket.on('action', (action: ClientAction, ack?: (r: ActionResult) => void) => {
      let result: ActionResult;
      try {
        result = handleAction(socket, action);
      } catch (error) {
        console.error('action failed', error);
        result = { ok: false, error: 'Грешка на сървъра' };
      }
      if (typeof ack === 'function') ack(result);
    });
    socket.on('disconnect', () => release(socket));
  });

  const hostTimer = setInterval(() => {
    for (const room of rooms.values()) if (transferHostIfAway(room, now())) changed(room);
  }, 10_000);
  const expiryTimer = setInterval(() => {
    for (const room of rooms.values()) {
      if (!isExpired(room, now())) continue;
      rooms.delete(room.code);
      void opts.store.remove(room.code).catch(() => {});
    }
  }, 10 * 60_000);

  await new Promise<void>((resolve) => http.listen(opts.port, resolve));
  const { port } = http.address() as AddressInfo;
  return {
    url: `http://localhost:${port}`,
    async close() {
      closing = true;
      clearInterval(hostTimer);
      clearInterval(expiryTimer);
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await saver.flush();
    },
  };
}
