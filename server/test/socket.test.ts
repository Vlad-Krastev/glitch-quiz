import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io as connect, type Socket } from 'socket.io-client';
import type { ActionResult, ClientAction, JoinRequest, JoinResult, PublicView } from '@glitchquiz/shared';
import { startServer } from '../src/server.js';
import { FileStore } from '../src/persist/store.js';
import { makeBank } from './helpers.js';

const ORIGIN = 'http://localhost:5173';
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const fn of cleanups.splice(0).reverse()) await fn();
});

async function server(store = new FileStore(mkdtempSync(join(tmpdir(), 'quiz-')))) {
  const s = await startServer({ port: 0, passcode: 'тайна', allowedOrigins: [ORIGIN], store, bank: makeBank(40) });
  cleanups.push(() => s.close());
  return { ...s, store };
}

interface Client { socket: Socket; views: PublicView[]; join(req: JoinRequest): Promise<JoinResult>; act(a: ClientAction): Promise<ActionResult>; next(): Promise<PublicView> }

function client(url: string, origin = ORIGIN): Client {
  const socket = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { origin } });
  cleanups.push(() => void socket.close());
  const views: PublicView[] = [];
  const waiters: ((v: PublicView) => void)[] = [];
  socket.on('state', (v: PublicView) => {
    views.push(v);
    waiters.splice(0).forEach((w) => w(v));
  });
  return {
    socket, views,
    join: (req) => socket.emitWithAck('join', req),
    act: (a) => socket.emitWithAck('action', a),
    next: () => new Promise((resolve) => waiters.push(resolve)),
  };
}

const settle = () => new Promise((r) => setTimeout(r, 80));
const last = (c: Client) => c.views[c.views.length - 1]!;

describe('socket server', () => {
  it('needs the passcode to create; others join with the code', async () => {
    const { url } = await server();
    const host = client(url);
    expect(await host.join({ name: 'Влад', passcode: 'грешна' })).toEqual({ ok: false, error: 'Грешна парола' });
    const created = await host.join({ name: 'Влад', passcode: 'тайна' });
    if (!created.ok) throw new Error(created.error);
    expect(created.code).toMatch(/^[A-HJKMNP-Z2-9]{5}$/);
    const guest = client(url);
    expect(await guest.join({ name: 'Брат', code: created.code.toLowerCase() })).toMatchObject({ ok: true });
    expect(await client(url).join({ name: 'X', code: 'NOPE2' })).toEqual({ ok: false, error: 'Няма такава стая' });
    await settle();
    expect(last(host).players.map((p) => p.name)).toEqual(['Влад', 'Брат']);
    expect(last(guest).me?.name).toBe('Брат');
  });

  it('a dropped player shows offline and comes back by token with the same score', async () => {
    const { url } = await server();
    const host = client(url);
    const created = await host.join({ name: 'Влад', passcode: 'тайна' });
    if (!created.ok) throw new Error();
    const guest = client(url);
    const joined = await guest.join({ name: 'Брат', code: created.code });
    if (!joined.ok) throw new Error();
    expect(await host.act({ type: 'updateSettings', settings: { questionCount: 10 } })).toEqual({ ok: true });
    expect(await host.act({ type: 'startGame' })).toEqual({ ok: true });
    guest.socket.close();
    await settle();
    expect(last(host).players[1]!.connected).toBe(false);
    const back = client(url);
    expect(await back.join({ name: '', code: created.code, token: joined.token })).toMatchObject({ ok: true, playerId: joined.playerId });
    await settle();
    expect(last(back).game?.mode).toBe('all');
    expect(last(host).players[1]!.connected).toBe(true);
  });

  it('a restarted server restores the game from snapshots', async () => {
    const first = await server();
    const host = client(first.url);
    const created = await host.join({ name: 'Влад', passcode: 'тайна' });
    if (!created.ok) throw new Error();
    await host.act({ type: 'startGame' });
    await first.close();
    const second = await server(first.store);
    const again = client(second.url);
    expect(await again.join({ name: '', code: created.code, token: created.token })).toMatchObject({ ok: true, playerId: created.playerId });
    await settle();
    expect(last(again).game?.mode).toBe('all');
  });

  it('refuses a foreign origin', async () => {
    const { url } = await server();
    const evil = client(url, 'https://evil.example');
    const error = await new Promise<Error>((resolve) => evil.socket.on('connect_error', resolve));
    expect(error).toBeInstanceOf(Error);
  });

  it('TV view follows a room without becoming a player', async () => {
    const { url } = await server();
    const host = client(url);
    const created = await host.join({ name: 'Влад', passcode: 'тайна' });
    if (!created.ok) throw new Error();
    const tv = client(url);
    expect(await tv.join({ name: '', code: created.code, tv: true })).toMatchObject({ ok: true, playerId: null });
    await settle();
    expect(last(tv).me).toBeNull();
    expect(last(tv).players).toHaveLength(1);
  });

  it('serves a health check', async () => {
    const { url } = await server();
    expect((await fetch(`${url}/healthz`)).status).toBe(200);
  });
});

describe('restart resilience (review I1, C1b)', () => {
  it('the first player back after a restart does not trigger the reveal for everyone', async () => {
    const first = await server();
    const host = client(first.url);
    const created = await host.join({ name: 'Влад', passcode: 'тайна' });
    if (!created.ok) throw new Error();
    const guest = client(first.url);
    const joined = await guest.join({ name: 'Брат', code: created.code });
    if (!joined.ok) throw new Error();
    await host.act({ type: 'startGame' });
    await guest.act({ type: 'answer', value: 0 });
    await first.close();
    const second = await server(first.store);
    const back = client(second.url);
    await back.join({ name: '', code: created.code, token: joined.token });
    await settle();
    const view = last(back);
    expect(view.game?.mode === 'all' && view.game.round.phase).toBe('question');
  });

  it('a broken room cannot crash the server', { timeout: 20_000 }, async () => {
    const store = new FileStore(mkdtempSync(join(tmpdir(), 'quiz-')));
    const s0 = await server(store);
    const host = client(s0.url);
    const created = await host.join({ name: 'Влад', passcode: 'тайна' });
    if (!created.ok) throw new Error();
    await s0.close();
    const broken = (await store.load(created.code))!;
    broken.game = { mode: 'all', round: { questions: [], index: 3, phase: 'question', answers: {}, suggestions: {}, locked: [], scores: {}, lastPoints: {} } };
    await store.save(broken);
    const s1 = await server(store);
    const c = client(s1.url);
    await c.join({ name: '', code: created.code, token: created.token });
    const watcher = client(s1.url);
    await watcher.join({ name: '', code: created.code, tv: true });
    c.socket.close(); // release → broadcast to the TV socket → view of a broken room
    await settle();
    await new Promise((r) => setTimeout(r, 10_500)); // host-transfer tick runs on the broken room too
    await settle();
    expect((await fetch(`${s1.url}/healthz`)).status).toBe(200);
  });
});
