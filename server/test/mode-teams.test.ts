import { describe, it, expect } from 'vitest';
import type { Room } from '@glitchquiz/shared';
import { applyAction } from '../src/game/engine.js';
import { setConnected } from '../src/room/players.js';
import { makeBank, makeRoom, T0 } from './helpers.js';

const ctx = { bank: makeBank(20), now: T0 };

function teamsRoom() {
  const { room, ids } = makeRoom();
  room.settings = { ...room.settings, mode: 'teams', questionCount: 10 };
  return { room, ids };
}
function started() {
  const { room, ids } = teamsRoom();
  expect(applyAction(room, ids[0]!, { type: 'setTeams', teams: [{ name: 'София', playerIds: [ids[0]!, ids[1]!] }, { name: 'Малта', playerIds: [ids[2]!, ids[3]!] }] }, ctx)).toEqual({ ok: true });
  expect(applyAction(room, ids[0]!, { type: 'startGame' }, ctx)).toEqual({ ok: true });
  const [sofia, malta] = room.teams;
  return { room, ids, sofia: sofia!.id, malta: malta!.id };
}
const round = (room: Room) => {
  if (room.game?.mode !== 'teams') throw new Error('not teams');
  return room.game.round;
};
const correct = (room: Room) => round(room).questions[round(room).index]!.answer;

describe('setTeams', () => {
  it('rejects a player left out or in two teams', () => {
    const { room, ids } = teamsRoom();
    const err = { ok: false, error: 'Разпредели всички играчи в отбори' };
    expect(applyAction(room, ids[0]!, { type: 'setTeams', teams: [{ name: 'A', playerIds: [ids[0]!, ids[1]!] }, { name: 'B', playerIds: [ids[2]!] }] }, ctx)).toEqual(err);
    expect(applyAction(room, ids[0]!, { type: 'setTeams', teams: [{ name: 'A', playerIds: [ids[0]!, ids[1]!, ids[2]!] }, { name: 'B', playerIds: [ids[2]!, ids[3]!] }] }, ctx)).toEqual(err);
    expect(applyAction(room, ids[0]!, { type: 'setTeams', teams: [{ name: 'A', playerIds: ids }] }, ctx)).toEqual(err);
  });
  it('defaults to two teams in join order when none are set', () => {
    const { room, ids } = teamsRoom();
    expect(applyAction(room, ids[0]!, { type: 'startGame' }, ctx)).toEqual({ ok: true });
    expect(room.teams.map((t) => [t.name, t.playerIds])).toEqual([['Отбор 1', [ids[0], ids[1]]], ['Отбор 2', [ids[2], ids[3]]]]);
  });
  it('places a player who joined after teams were set into the smaller team (review I4)', () => {
    const { room, ids } = teamsRoom();
    applyAction(room, ids[0]!, { type: 'setTeams', teams: [{ name: 'A', playerIds: [ids[0]!, ids[1]!, ids[2]!] }, { name: 'B', playerIds: [ids[3]!] }] }, ctx);
    room.players.push({ id: 'late', token: 't', name: 'Нов', connected: true, lastSeen: T0, waiting: false });
    expect(applyAction(room, ids[0]!, { type: 'startGame' }, ctx)).toEqual({ ok: true });
    expect(room.teams[1]!.playerIds).toEqual([ids[3], 'late']);
  });
});

describe('mode teams', () => {
  it('a tap is a suggestion visible to the partner and sets the team answer', () => {
    const { room, ids, sofia } = started();
    applyAction(room, ids[1]!, { type: 'answer', value: 2 }, ctx);
    expect(round(room).suggestions[sofia]).toEqual({ [ids[1]!]: 2 });
    expect(round(room).answers[sofia]).toBe(2);
  });
  it('locking freezes the team answer', () => {
    const { room, ids, sofia } = started();
    applyAction(room, ids[0]!, { type: 'answer', value: 1 }, ctx);
    expect(applyAction(room, ids[1]!, { type: 'lock' }, ctx)).toEqual({ ok: true });
    expect(round(room).locked).toEqual([sofia]);
    expect(applyAction(room, ids[1]!, { type: 'answer', value: 3 }, ctx)).toEqual({ ok: false, error: 'Отговорът е заключен' });
  });
  it('reveals when every team with someone online locked, scoring per team', () => {
    const { room, ids, sofia, malta } = started();
    applyAction(room, ids[0]!, { type: 'answer', value: correct(room) }, ctx);
    applyAction(room, ids[0]!, { type: 'lock' }, ctx);
    setConnected(room, ids[2]!, false, T0);
    applyAction(room, ids[3]!, { type: 'answer', value: (correct(room) + 1) % 4 }, ctx);
    applyAction(room, ids[3]!, { type: 'lock' }, ctx);
    expect(round(room).phase).toBe('reveal');
    expect(round(room).scores).toEqual({ [sofia]: 1000, [malta]: 0 });
  });
  it('host reveal counts an unlocked team’s last suggestion', () => {
    const { room, ids, malta } = started();
    applyAction(room, ids[2]!, { type: 'answer', value: (correct(room) + 1) % 4 }, ctx);
    applyAction(room, ids[3]!, { type: 'answer', value: correct(room) }, ctx);
    applyAction(room, ids[0]!, { type: 'reveal' }, ctx);
    expect(round(room).scores[malta]).toBe(1000);
  });
  it('the winning team’s players all win', () => {
    const { room, ids } = started();
    for (let i = 0; i < 10; i++) {
      applyAction(room, ids[2]!, { type: 'answer', value: correct(room) }, ctx);
      applyAction(room, ids[0]!, { type: 'reveal' }, ctx);
      applyAction(room, ids[0]!, { type: 'next' }, ctx);
    }
    expect(room.results[0]!.winners).toEqual([ids[2], ids[3]]);
    expect(room.results[0]!.summary).toContain('Малта');
  });
});
