import { describe, it, expect } from 'vitest';
import { normalizeCode, generateCode } from '../src/room/codes.js';
import { createRoom, joinRoom, setConnected, transferHostIfAway } from '../src/room/players.js';

const T0 = 1_000_000;

function roomWith(...names: string[]) {
  const { room, player: host } = createRoom('KOTE4', 'Влад', T0);
  const others = names.map((name) => {
    const r = joinRoom(room, { name }, T0);
    if ('error' in r) throw new Error(r.error);
    return r.player;
  });
  return { room, host, others };
}

describe('room codes', () => {
  it('normalizes typed codes', () => {
    expect(normalizeCode(' ko te4 ')).toBe('KOTE4');
  });
  it('generates 5 unambiguous chars and avoids taken codes', () => {
    let calls = 0;
    const random = () => (calls++ < 5 ? 0 : 0.5); // first attempt = "AAAAA"
    const code = generateCode(new Set(['AAAAA']), random);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{5}$/);
    expect(code).not.toBe('AAAAA');
  });
});

describe('createRoom', () => {
  it('makes the creator host with default settings', () => {
    const { room, host } = roomWith();
    expect(room.hostId).toBe(host.id);
    expect(room.settings).toEqual({ mode: 'all', questionCount: 15, categories: ['party', 'general', 'history', 'movies', 'music', 'geography', 'literature', 'it'] });
    expect(host.connected).toBe(true);
  });
});

describe('joinRoom', () => {
  it('reconnects by token regardless of the typed name', () => {
    const { room, others: [brat] } = roomWith('Брат');
    setConnected(room, brat!.id, false, T0);
    const r = joinRoom(room, { name: 'друго', token: brat!.token }, T0 + 5);
    expect('player' in r && r.player.id).toBe(brat!.id);
    expect(brat!.connected).toBe(true);
  });
  it('takes over a disconnected player by name (case-insensitive, trimmed)', () => {
    const { room, others: [brat] } = roomWith('Брат');
    setConnected(room, brat!.id, false, T0);
    const r = joinRoom(room, { name: '  брат ' }, T0);
    expect('player' in r && r.player.id).toBe(brat!.id);
    expect('player' in r && r.player.token).toBe(brat!.token);
  });
  it('rejects a name held by a connected player', () => {
    const { room } = roomWith('Брат');
    expect(joinRoom(room, { name: 'Брат' }, T0)).toEqual({ error: 'Това име вече е заето' });
    expect(room.players).toHaveLength(2);
  });
  it('adds new players in the lobby, as waiting during a game', () => {
    const { room } = roomWith();
    const lobby = joinRoom(room, { name: 'Жена' }, T0);
    expect('player' in lobby && lobby.player.waiting).toBe(false);
    room.game = { mode: 'all', round: { questions: [], index: 0, phase: 'question', answers: {}, suggestions: {}, locked: [], scores: {}, lastPoints: {} } };
    const mid = joinRoom(room, { name: 'Снаха' }, T0);
    expect('player' in mid && mid.player.waiting).toBe(true);
  });
  it('validates names', () => {
    const { room } = roomWith();
    expect(joinRoom(room, { name: '   ' }, T0)).toEqual({ error: 'Въведи име (до 20 знака)' });
    expect(joinRoom(room, { name: 'x'.repeat(21) }, T0)).toEqual({ error: 'Въведи име (до 20 знака)' });
  });
  it('caps the room at 8 players', () => {
    const { room } = roomWith('a', 'b', 'c', 'd', 'e', 'f', 'g');
    expect(joinRoom(room, { name: 'h' }, T0)).toEqual({ error: 'Стаята е пълна' });
  });
});

describe('transferHostIfAway', () => {
  it('moves host after 60 s away to the first connected player', () => {
    const { room, host, others: [a, b] } = roomWith('A', 'B');
    setConnected(room, host.id, false, T0);
    setConnected(room, a!.id, false, T0);
    expect(transferHostIfAway(room, T0 + 59_000)).toBe(false);
    expect(transferHostIfAway(room, T0 + 61_000)).toBe(true);
    expect(room.hostId).toBe(b!.id);
  });
  it('keeps host when nobody is connected', () => {
    const { room, host } = roomWith();
    setConnected(room, host.id, false, T0);
    expect(transferHostIfAway(room, T0 + 120_000)).toBe(false);
  });
});
