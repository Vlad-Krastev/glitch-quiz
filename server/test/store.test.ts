import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Room } from '@glitchquiz/shared';
import { FileStore, createSaver, isExpired, restoreRoom, type SnapshotStore } from '../src/persist/store.js';
import { applyAction } from '../src/game/engine.js';
import { joinRoom } from '../src/room/players.js';
import { makeBank, makeRoom, T0 } from './helpers.js';

const tempStore = () => new FileStore(mkdtempSync(join(tmpdir(), 'quiz-')));

afterEach(() => vi.useRealTimers());

describe('FileStore', () => {
  it('round-trips rooms and lists them', async () => {
    const store = tempStore();
    const a = makeRoom().room;
    const b = { ...makeRoom().room, code: 'ZZZZZ' };
    await store.save(a);
    await store.save(b);
    expect(await store.load(a.code)).toEqual(a);
    expect((await store.loadAll()).map((r) => r.code).sort()).toEqual(['KOTE4', 'ZZZZZ']);
    await store.remove('ZZZZZ');
    expect(await store.load('ZZZZZ')).toBeNull();
  });
  it('ignores unsafe codes', async () => {
    expect(await tempStore().load('../etc')).toBeNull();
  });
});

describe('createSaver', () => {
  it('debounces writes per room', async () => {
    vi.useFakeTimers();
    const saved: string[] = [];
    const store: SnapshotStore = { save: async (r) => void saved.push(r.code), load: async () => null, loadAll: async () => [], remove: async () => {} };
    const saver = createSaver(store, 500);
    const { room } = makeRoom();
    for (let i = 0; i < 5; i++) {
      saver.schedule(room);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(saved).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(saved).toEqual(['KOTE4']);
  });
  it('flush writes pending rooms now and never throws on save errors', async () => {
    const store: SnapshotStore = { save: async () => { throw new Error('disk'); }, load: async () => null, loadAll: async () => [], remove: async () => {} };
    const saver = createSaver(store, 500);
    saver.schedule(makeRoom().room);
    await expect(saver.flush()).resolves.toBeUndefined();
  });
});

describe('restore (Review Focus 2)', () => {
  it('resumes the same question with everyone offline, then rejoin by token works', async () => {
    const store = tempStore();
    const { room, ids } = makeRoom();
    applyAction(room, ids[0]!, { type: 'startGame' }, { bank: makeBank(20), now: T0 });
    applyAction(room, ids[1]!, { type: 'answer', value: 1 }, { bank: makeBank(20), now: T0 });
    await store.save(room);
    const restored = restoreRoom((await store.load(room.code)) as Room, T0 + 5000);
    expect(restored.players.every((p) => !p.connected)).toBe(true);
    expect(restored.game).toEqual(room.game);
    const back = joinRoom(restored, { name: 'x', token: room.players[1]!.token }, T0);
    expect('player' in back && back.player.id).toBe(ids[1]);
  });
});

describe('restoreRoom (review I2)', () => {
  it('restarts everyone’s away clock so the host is not replaced at once', () => {
    const { room } = makeRoom();
    const restored = restoreRoom(structuredClone(room), T0 + 3 * 3600_000);
    expect(restored.players.every((p) => p.lastSeen === T0 + 3 * 3600_000)).toBe(true);
  });
});

describe('isExpired', () => {
  it('expires 12 h after last activity', () => {
    const { room } = makeRoom();
    const twelveHours = 12 * 3600_000;
    expect(isExpired(room, room.lastActivity + twelveHours - 1000)).toBe(false);
    expect(isExpired(room, room.lastActivity + twelveHours + 1000)).toBe(true);
  });
});

it('writes atomically (no temp files left)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'quiz-'));
  await new FileStore(dir).save(makeRoom().room);
  expect(readdirSync(dir)).toEqual(['KOTE4.json']);
});
