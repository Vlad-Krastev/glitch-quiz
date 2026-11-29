import { describe, it, expect } from 'vitest';
import type { QuestionCount } from '@glitchquiz/shared';
import { applyAction, maybeAutoReveal } from '../src/game/engine.js';
import { setConnected } from '../src/room/players.js';
import { makeBank, makeRoom, clone, T0 } from './helpers.js';
import type { Room } from '@glitchquiz/shared';

const bank = makeBank(20);
const ctx = { bank, now: T0 };

function started(questionCount: QuestionCount = 10) {
  const { room, ids } = makeRoom();
  room.settings.questionCount = questionCount;
  expect(applyAction(room, ids[0]!, { type: 'startGame' }, ctx)).toEqual({ ok: true });
  return { room, ids };
}
const round = (room: Room) => {
  if (room.game?.mode !== 'all') throw new Error('not in mode all');
  return room.game.round;
};
const correct = (room: Room) => round(room).questions[round(room).index]!.answer;

describe('mode all — start', () => {
  it('only the host can start', () => {
    const { room, ids } = makeRoom();
    expect(applyAction(room, ids[1]!, { type: 'startGame' }, ctx)).toEqual({ ok: false, error: 'Само домакинът може да направи това' });
    expect(room.game).toBeNull();
  });
  it('draws questions and never repeats them in the next game', () => {
    const { room, ids } = started(10);
    expect(round(room).questions).toHaveLength(10);
    expect(round(room).phase).toBe('question');
    const first = round(room).questions.map((q) => q.id);
    expect(room.usedQuestionIds).toEqual(expect.arrayContaining(first));
    expect(applyAction(room, ids[0]!, { type: 'backToLobby' }, ctx)).toEqual({ ok: true });
    applyAction(room, ids[0]!, { type: 'startGame' }, ctx);
    expect(round(room).questions.some((q) => first.includes(q.id))).toBe(false);
  });
});

describe('mode all — answering', () => {
  it('lets answers change and reveals when all connected answered', () => {
    const { room, ids } = started();
    const right = correct(room);
    applyAction(room, ids[0]!, { type: 'answer', value: (right + 1) % 4 }, ctx);
    applyAction(room, ids[0]!, { type: 'answer', value: right }, ctx);
    for (const id of ids.slice(1, 3)) applyAction(room, id, { type: 'answer', value: right }, ctx);
    expect(round(room).phase).toBe('question');
    applyAction(room, ids[3]!, { type: 'answer', value: (right + 1) % 4 }, ctx);
    expect(round(room).phase).toBe('reveal');
    expect(round(room).scores).toEqual({ [ids[0]!]: 1000, [ids[1]!]: 1000, [ids[2]!]: 1000, [ids[3]!]: 0 });
    expect(round(room).lastPoints[ids[0]!]).toBe(1000);
  });
  it('does not wait for a disconnected host (Review Focus 3)', () => {
    const { room, ids } = started();
    for (const id of ids.slice(1)) applyAction(room, id, { type: 'answer', value: 0 }, ctx);
    expect(round(room).phase).toBe('question');
    setConnected(room, ids[0]!, false, T0);
    maybeAutoReveal(room);
    expect(round(room).phase).toBe('reveal');
  });
  it('host reveal scores missing players 0', () => {
    const { room, ids } = started();
    applyAction(room, ids[1]!, { type: 'answer', value: correct(room) }, ctx);
    expect(applyAction(room, ids[0]!, { type: 'reveal' }, ctx)).toEqual({ ok: true });
    expect(round(room).scores[ids[1]!]).toBe(1000);
    expect(round(room).scores[ids[2]!]).toBe(0);
  });
});

describe('mode all — invalid actions leave state unchanged (Review Focus 4)', () => {
  const attempts: [string, (room: Room, ids: string[]) => unknown][] = [
    ['next during question', (r, ids) => applyAction(r, ids[0]!, { type: 'next' }, ctx)],
    ['non-host reveal', (r, ids) => applyAction(r, ids[1]!, { type: 'reveal' }, ctx)],
    ['NaN answer', (r, ids) => applyAction(r, ids[1]!, { type: 'answer', value: Number.NaN }, ctx)],
    ['Infinity answer', (r, ids) => applyAction(r, ids[1]!, { type: 'answer', value: Infinity }, ctx)],
    ['choice index 4', (r, ids) => applyAction(r, ids[1]!, { type: 'answer', value: 4 }, ctx)],
    ['lock in mode all', (r, ids) => applyAction(r, ids[1]!, { type: 'lock' }, ctx)],
    ['startGame during a game', (r, ids) => applyAction(r, ids[0]!, { type: 'startGame' }, ctx)],
  ];
  for (const [name, act] of attempts) {
    it(name, () => {
      const { room, ids } = started();
      const before = clone(room);
      const result = act(room, ids) as { ok: boolean };
      expect(result.ok).toBe(false);
      expect(room).toEqual(before);
    });
  }
  it('answer after reveal', () => {
    const { room, ids } = started();
    applyAction(room, ids[0]!, { type: 'reveal' }, ctx);
    const before = clone(room);
    expect(applyAction(room, ids[1]!, { type: 'answer', value: 0 }, ctx).ok).toBe(false);
    expect(room).toEqual(before);
  });
});

describe('mode all — finishing', () => {
  it('records the winner and returns to the lobby after the last question', () => {
    const { room, ids } = started(10);
    room.players[3]!.waiting = true;
    for (let i = 0; i < 10; i++) {
      applyAction(room, ids[1]!, { type: 'answer', value: correct(room) }, ctx);
      applyAction(room, ids[0]!, { type: 'reveal' }, ctx);
      expect(applyAction(room, ids[0]!, { type: 'next' }, ctx)).toEqual({ ok: true });
    }
    expect(room.game).toBeNull();
    expect(room.results).toHaveLength(1);
    expect(room.results[0]!.mode).toBe('all');
    expect(room.results[0]!.winners).toEqual([ids[1]]);
    expect(room.results[0]!.summary).toContain('Жена');
    expect(room.players.every((p) => !p.waiting)).toBe(true);
  });
});

describe('mode all — number questions', () => {
  it('scores closest-wins', () => {
    const numberBank = makeBank(10, { type: 'number', options: undefined, answer: 100 });
    const { room, ids } = makeRoom();
    room.settings.questionCount = 10;
    applyAction(room, ids[0]!, { type: 'startGame' }, { bank: numberBank, now: T0 });
    const c = { bank: numberBank, now: T0 };
    applyAction(room, ids[0]!, { type: 'answer', value: 100 }, c);
    applyAction(room, ids[1]!, { type: 'answer', value: 120 }, c);
    applyAction(room, ids[2]!, { type: 'answer', value: 90 }, c);
    applyAction(room, ids[3]!, { type: 'answer', value: 300 }, c);
    expect(round(room).scores).toEqual({ [ids[0]!]: 1500, [ids[1]!]: 0, [ids[2]!]: 500, [ids[3]!]: 0 });
  });
});

describe('running out of questions', () => {
  it('starts the bank over instead of refusing when the evening used it up', () => {
    const { room, ids } = makeRoom();
    room.settings.questionCount = 10;
    room.usedQuestionIds = bank.slice(0, 15).map((q) => q.id); // only 5 fresh ones left
    expect(applyAction(room, ids[0]!, { type: 'startGame' }, ctx)).toEqual({ ok: true });
    expect(round(room).questions).toHaveLength(10);
    const drawn = round(room).questions.map((q) => q.id);
    expect(new Set(drawn).size).toBe(10);
    // the 5 fresh ones come first in priority: all of them are in this game
    for (const id of bank.slice(15).map((q) => q.id)) expect(drawn).toContain(id);
  });
});

describe('no cup for a zero score', () => {
  it('a game where the best score is 0 has no winners', () => {
    const { room, ids } = started(10);
    for (let i = 0; i < 10; i++) {
      applyAction(room, ids[0]!, { type: 'reveal' }, ctx);
      applyAction(room, ids[0]!, { type: 'next' }, ctx);
    }
    expect(room.results[0]!.winners).toEqual([]);
    expect(room.results[0]!.summary).toBe('Всички наведнъж — няма победител');
  });
});
