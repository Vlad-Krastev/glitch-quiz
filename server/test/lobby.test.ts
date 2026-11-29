import type { QuestionCount } from '@glitchquiz/shared';
import { describe, it, expect } from 'vitest';
import { applyAction } from '../src/game/engine.js';
import { setConnected } from '../src/room/players.js';
import { makeBank, makeRoom, clone, T0 } from './helpers.js';

const ctx = { bank: makeBank(20), now: T0 };

describe('removePlayer', () => {
  it('host removes an offline player in the lobby, also from teams', () => {
    const { room, ids } = makeRoom();
    room.teams = [{ id: 't1', name: 'A', playerIds: [ids[0]!, ids[1]!] }, { id: 't2', name: 'B', playerIds: [ids[2]!, ids[3]!] }];
    setConnected(room, ids[3]!, false, T0);
    expect(applyAction(room, ids[0]!, { type: 'removePlayer', playerId: ids[3]! }, ctx)).toEqual({ ok: true });
    expect(room.players.map((p) => p.id)).toEqual(ids.slice(0, 3));
    expect(room.teams[1]!.playerIds).toEqual([ids[2]]);
  });
  it('refuses online players, non-hosts, yourself and mid-game removal', () => {
    const { room, ids } = makeRoom();
    setConnected(room, ids[3]!, false, T0);
    const before = clone(room);
    expect(applyAction(room, ids[0]!, { type: 'removePlayer', playerId: ids[1]! }, ctx).ok).toBe(false);
    expect(applyAction(room, ids[1]!, { type: 'removePlayer', playerId: ids[3]! }, ctx).ok).toBe(false);
    expect(applyAction(room, ids[0]!, { type: 'removePlayer', playerId: ids[0]! }, ctx).ok).toBe(false);
    expect(room).toEqual(before);
    applyAction(room, ids[0]!, { type: 'startGame' }, ctx);
    expect(applyAction(room, ids[0]!, { type: 'removePlayer', playerId: ids[3]! }, ctx).ok).toBe(false);
  });
});

describe('leave', () => {
  it('a player leaving the lobby is removed', () => {
    const { room, ids } = makeRoom();
    expect(applyAction(room, ids[2]!, { type: 'leave' }, ctx)).toEqual({ ok: true });
    expect(room.players.map((p) => p.id)).not.toContain(ids[2]);
  });
  it('the host leaving hands host to the next online player', () => {
    const { room, ids } = makeRoom();
    setConnected(room, ids[1]!, false, T0);
    applyAction(room, ids[0]!, { type: 'leave' }, ctx);
    expect(room.hostId).toBe(ids[2]);
  });
  it('leaving mid-game keeps the player (they may come back to their score)', () => {
    const { room, ids } = makeRoom();
    applyAction(room, ids[0]!, { type: 'startGame' }, ctx);
    expect(applyAction(room, ids[2]!, { type: 'leave' }, ctx)).toEqual({ ok: true });
    expect(room.players.map((p) => p.id)).toContain(ids[2]);
  });
});

describe('question count', () => {
  it('accepts 30 and 50 questions and rejects other counts', () => {
    const { room, ids } = makeRoom();
    for (const n of [30, 50]) {
      expect(applyAction(room, ids[0]!, { type: 'updateSettings', settings: { questionCount: n as QuestionCount } }, ctx)).toEqual({ ok: true });
      expect(room.settings.questionCount).toBe(n);
    }
    expect(applyAction(room, ids[0]!, { type: 'updateSettings', settings: { questionCount: 40 as QuestionCount } }, ctx).ok).toBe(false);
  });
});
