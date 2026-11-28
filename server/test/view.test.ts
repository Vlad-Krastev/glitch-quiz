import { describe, it, expect } from 'vitest';
import { applyAction } from '../src/game/engine.js';
import { toView } from '../src/view.js';
import { makeBank, makeRoom, T0 } from './helpers.js';

const ctx = { bank: makeBank(80), now: T0 };

function quiz(mode: 'all' | 'teams') {
  const { room, ids } = makeRoom();
  room.settings.mode = mode;
  room.settings.questionCount = 10;
  applyAction(room, ids[0]!, { type: 'startGame' }, ctx);
  return { room, ids };
}

describe('toView', () => {
  it('never leaks tokens', () => {
    const { room, ids } = quiz('all');
    for (const id of [...ids, null]) expect(JSON.stringify(toView(room, id))).not.toContain(room.players[1]!.token);
  });
  it('hides the answer and other players’ picks until reveal (mode all)', () => {
    const { room, ids } = quiz('all');
    applyAction(room, ids[1]!, { type: 'answer', value: 3 }, ctx);
    const mine = toView(room, ids[1]!);
    const other = toView(room, ids[2]!);
    if (other.game?.mode !== 'all' || mine.game?.mode !== 'all') throw new Error('mode');
    expect(other.game.round.question).not.toHaveProperty('answer');
    expect(other.game.round.question).not.toHaveProperty('explanation');
    expect(other.game.round.answers).toBeUndefined();
    expect(other.game.round.myAnswer).toBeUndefined();
    expect(other.game.round.answeredIds).toEqual([ids[1]]);
    expect(mine.game.round.myAnswer).toBe(3);
    applyAction(room, ids[0]!, { type: 'reveal' }, ctx);
    const after = toView(room, ids[2]!);
    if (after.game?.mode !== 'all') throw new Error('mode');
    expect(after.game.round.question.answer).toBeTypeOf('number');
    expect(after.game.round.answers).toEqual({ [ids[1]!]: 3 });
  });
  it('shows team suggestions only to the own team before reveal', () => {
    const { room, ids } = quiz('teams');
    applyAction(room, ids[0]!, { type: 'answer', value: 2 }, ctx);
    const partner = toView(room, ids[1]!);
    const rival = toView(room, ids[2]!);
    if (partner.game?.mode !== 'teams' || rival.game?.mode !== 'teams') throw new Error('mode');
    expect(partner.game.round.teamSuggestions).toEqual({ [ids[0]!]: 2 });
    expect(partner.game.round.myAnswer).toBe(2);
    expect(partner.me?.teamId).toBe(room.teams[0]!.id);
    expect(rival.game.round.teamSuggestions).toEqual({});
    expect(rival.game.round.myAnswer).toBeUndefined();
  });
  it('TV view has no me and sees what a non-player sees', () => {
    const { room, ids } = quiz('all');
    applyAction(room, ids[1]!, { type: 'answer', value: 1 }, ctx);
    const tv = toView(room, null);
    expect(tv.me).toBeNull();
    if (tv.game?.mode !== 'all') throw new Error('mode');
    expect(tv.game.round.myAnswer).toBeUndefined();
    expect(tv.game.round.question).not.toHaveProperty('answer');
  });
  it('ladder: blanks 50/50 options, tallies audience votes, hides answer', () => {
    const { room, ids } = makeRoom();
    room.settings.mode = 'ladder';
    applyAction(room, ids[0]!, { type: 'startGame' }, ctx);
    applyAction(room, ids[0]!, { type: 'lifeline', kind: 'fifty' }, ctx);
    applyAction(room, ids[0]!, { type: 'lifeline', kind: 'audience' }, ctx);
    applyAction(room, ids[1]!, { type: 'answer', value: 1 }, ctx);
    applyAction(room, ids[2]!, { type: 'answer', value: 1 }, ctx);
    const view = toView(room, ids[3]!);
    if (view.game?.mode !== 'ladder') throw new Error('mode');
    expect(view.game.ladder.question.options!.filter((o) => o === null)).toHaveLength(2);
    expect(view.game.ladder.question).not.toHaveProperty('answer');
    expect(view.game.ladder.audienceTally).toEqual([0, 2, 0, 0]);
    expect(view.game.ladder.activePlayerId).toBe(ids[0]);
  });
  it('counts evening wins per player', () => {
    const { room, ids } = makeRoom();
    room.results.push({ mode: 'all', winners: [ids[1]!], summary: '' }, { mode: 'ladder', winners: [ids[1]!, ids[2]!], summary: '' });
    expect(toView(room, ids[0]!).players.map((p) => p.wins)).toEqual([0, 2, 1, 0]);
  });
});
