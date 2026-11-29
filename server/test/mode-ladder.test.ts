import { describe, it, expect } from 'vitest';
import type { LadderGame, Room } from '@glitchquiz/shared';
import { applyAction } from '../src/game/engine.js';
import { LADDER_AMOUNTS, SAFE_INDEXES, formatEuro } from '../src/game/ladder.js';
import { setConnected } from '../src/room/players.js';
import { makeBank, makeRoom, T0 } from './helpers.js';

const ctx = { bank: makeBank(80), now: T0 };

function started(names = ['Жена']) {
  const { room, ids } = makeRoom(names);
  room.settings.mode = 'ladder';
  expect(applyAction(room, ids[0]!, { type: 'startGame' }, ctx)).toEqual({ ok: true });
  return { room, ids };
}
const ladder = (room: Room): LadderGame => {
  if (room.game?.mode !== 'ladder') throw new Error('not ladder');
  return room.game.ladder;
};
const run = (room: Room) => ladder(room).runs[ladder(room).queue[0]!]!;
const correct = (room: Room) => run(room).questions[run(room).index]!.answer;
const wrong = (room: Room) => (correct(room) + 1) % 4;

/** Active player answers `n` questions correctly, pressing next after each. */
function climb(room: Room, n: number) {
  for (let i = 0; i < n; i++) {
    const active = run(room).playerId;
    expect(applyAction(room, active, { type: 'answer', value: correct(room) }, ctx)).toEqual({ ok: true });
    expect(applyAction(room, active, { type: 'next' }, ctx)).toEqual({ ok: true });
  }
}

describe('ladder setup', () => {
  it('exposes amounts and safe points', () => {
    expect(LADDER_AMOUNTS).toHaveLength(15);
    expect(SAFE_INDEXES.map((i) => LADDER_AMOUNTS[i])).toEqual([1000, 32000]);
    expect(formatEuro(32000)).toBe('€32 000');
  });
  it('queues players in join order with 15 choice questions rising in difficulty', () => {
    const { room, ids } = started();
    expect(ladder(room).queue).toEqual(ids);
    const qs = run(room).questions;
    expect(qs).toHaveLength(15);
    expect(qs.map((q) => q.difficulty)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
    expect(new Set(Object.values(ladder(room).runs).flatMap((r) => r.questions.map((q) => q.id))).size).toBe(30);
  });
});

describe('ladder winnings', () => {
  it('climbs on correct answers', () => {
    const { room } = started();
    climb(room, 3);
    expect(run(room).winnings).toBe(300);
    expect(run(room).index).toBe(3);
  });
  const fallCases: [number, number][] = [[7, 1000], [12, 32000], [2, 0]];
  for (const [index, expected] of fallCases) {
    it(`wrong at index ${index} → €${expected}`, () => {
      const { room } = started();
      climb(room, index);
      applyAction(room, run(room).playerId, { type: 'answer', value: wrong(room) }, ctx);
      expect(run(room).status).toBe('lost');
      expect(run(room).winnings).toBe(expected);
    });
  }
  it('walking away at index 6 keeps €2000', () => {
    const { room } = started();
    climb(room, 6);
    expect(applyAction(room, run(room).playerId, { type: 'walkAway' }, ctx)).toEqual({ ok: true });
    expect(run(room).status).toBe('walked');
    expect(run(room).winnings).toBe(2000);
  });
  it('answering all 15 wins €1 000 000', () => {
    const { room } = started();
    climb(room, 14);
    applyAction(room, run(room).playerId, { type: 'answer', value: correct(room) }, ctx);
    expect(run(room).status).toBe('won');
    expect(run(room).winnings).toBe(1_000_000);
  });
});

describe('ladder lifelines', () => {
  it('each lifeline works once', () => {
    const { room, ids } = started(['Жена', 'Брат']);
    const me = ids[0]!;
    expect(applyAction(room, me, { type: 'lifeline', kind: 'fifty' }, ctx)).toEqual({ ok: true });
    expect(applyAction(room, me, { type: 'lifeline', kind: 'fifty' }, ctx)).toEqual({ ok: false, error: 'Жокерът е използван' });
    expect(applyAction(room, me, { type: 'lifeline', kind: 'friend', friendId: ids[1]! }, ctx)).toEqual({ ok: true });
    expect(run(room).friendId).toBe(ids[1]);
    expect(applyAction(room, me, { type: 'lifeline', kind: 'audience' }, ctx)).toEqual({ ok: true });
    expect(applyAction(room, me, { type: 'lifeline', kind: 'audience' }, ctx)).toEqual({ ok: false, error: 'Жокерът е използван' });
  });
  it('friend must be another player', () => {
    const { room, ids } = started();
    expect(applyAction(room, ids[0]!, { type: 'lifeline', kind: 'friend', friendId: ids[0]! }, ctx).ok).toBe(false);
  });
  it('50/50 removes two wrong options, never the correct one', () => {
    for (let i = 0; i < 25; i++) {
      const { room, ids } = started();
      applyAction(room, ids[0]!, { type: 'lifeline', kind: 'fifty' }, ctx);
      expect(run(room).removedOptions).toHaveLength(2);
      expect(run(room).removedOptions).not.toContain(correct(room));
      expect(applyAction(room, ids[0]!, { type: 'answer', value: run(room).removedOptions[0]! }, ctx).ok).toBe(false);
    }
  });
  it('audience answers become votes', () => {
    const { room, ids } = started(['Жена', 'Брат']);
    applyAction(room, ids[0]!, { type: 'lifeline', kind: 'audience' }, ctx);
    applyAction(room, ids[1]!, { type: 'answer', value: 2 }, ctx);
    expect(run(room).audienceVotes).toEqual({ [ids[1]!]: 2 });
    expect(ladder(room).sideAnswers).toEqual({});
  });
  it('only the active player uses lifelines', () => {
    const { room, ids } = started();
    expect(applyAction(room, ids[1]!, { type: 'lifeline', kind: 'fifty' }, ctx).ok).toBe(false);
  });
});

describe('ladder watchers and turns', () => {
  it('watchers earn +100 for a correct side answer and are never waited for', () => {
    const { room, ids } = started();
    applyAction(room, ids[1]!, { type: 'answer', value: correct(room) }, ctx);
    expect(ladder(room).phase).toBe('question');
    applyAction(room, ids[0]!, { type: 'answer', value: correct(room) }, ctx);
    expect(ladder(room).phase).toBe('reveal');
    expect(ladder(room).sideScores[ids[1]!]).toBe(100);
  });
  it('host can skip an offline active player; their run resumes later', () => {
    const { room, ids } = started(['Жена', 'Брат']);
    climb(room, 3);
    expect(applyAction(room, ids[0]!, { type: 'skipTurn' }, ctx).ok).toBe(false); // active is online
    setConnected(room, ids[0]!, false, T0);
    room.hostId = ids[1]!;
    expect(applyAction(room, ids[1]!, { type: 'skipTurn' }, ctx)).toEqual({ ok: true });
    expect(ladder(room).queue).toEqual([ids[1], ids[2], ids[0]]);
    const skipped = ladder(room).runs[ids[0]!]!;
    expect(skipped.index).toBe(3);
    expect(skipped.status).toBe('playing');
  });
  it('ends when every run is over, naming the top winner', () => {
    const { room, ids } = started();
    climb(room, 10); // 10 correct → €32 000 (safe point)
    applyAction(room, ids[0]!, { type: 'walkAway' }, ctx);
    applyAction(room, ids[0]!, { type: 'next' }, ctx);
    expect(run(room).playerId).toBe(ids[1]);
    applyAction(room, ids[1]!, { type: 'answer', value: wrong(room) }, ctx);
    applyAction(room, ids[1]!, { type: 'next' }, ctx);
    expect(room.game).toBeNull();
    expect(room.results[0]).toEqual({ mode: 'ladder', winners: [ids[0]], summary: 'Стани богат — Влад спечели €32 000' });
  });
});

describe('short question pools (review C1)', () => {
  it('reuses questions from earlier games so every run has 15', () => {
    const small = { bank: makeBank(36), now: T0 };
    const { room, ids } = makeRoom(['Жена']);
    room.settings.mode = 'ladder';
    room.usedQuestionIds = small.bank.map((q) => q.id); // the evening already used them all
    expect(applyAction(room, ids[0]!, { type: 'startGame' }, small)).toEqual({ ok: true });
    for (const r of Object.values(ladder(room).runs)) expect(r.questions).toHaveLength(15);
  });
  it('a run shorter than the ladder ends after its last question instead of running off the end', () => {
    const tiny = { bank: makeBank(4), now: T0 };
    const { room, ids } = makeRoom([]);
    room.settings.mode = 'ladder';
    expect(applyAction(room, ids[0]!, { type: 'startGame' }, tiny)).toEqual({ ok: true });
    expect(run(room).questions).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      const c = run(room).questions[run(room).index]!.answer;
      expect(applyAction(room, ids[0]!, { type: 'answer', value: c }, tiny)).toEqual({ ok: true });
      if (i < 3) applyAction(room, ids[0]!, { type: 'next' }, tiny);
    }
    expect(run(room).status).toBe('won');
    expect(run(room).winnings).toBe(500);
    expect(applyAction(room, ids[0]!, { type: 'next' }, tiny)).toEqual({ ok: true });
    expect(room.results[0]!.summary).toBe('Стани богат — Влад спечели €500');
  });
});

describe('no cup for €0', () => {
  it('a ladder where everyone leaves with €0 has no winners', () => {
    const { room, ids } = started();
    applyAction(room, ids[0]!, { type: 'answer', value: wrong(room) }, ctx);
    applyAction(room, ids[0]!, { type: 'next' }, ctx);
    applyAction(room, ids[1]!, { type: 'walkAway' }, ctx);
    applyAction(room, ids[1]!, { type: 'next' }, ctx);
    expect(room.results[0]).toEqual({ mode: 'ladder', winners: [], summary: 'Стани богат — никой не спечели' });
  });
});

describe('late audience votes', () => {
  it('tells a watcher who votes after the final answer that the answer is in', () => {
    const { room, ids } = started(['Жена', 'Брат']);
    const active = run(room).playerId;
    const watcher = ids.find((id) => id !== active)!;
    expect(applyAction(room, active, { type: 'lifeline', kind: 'audience' }, ctx)).toEqual({ ok: true });
    expect(applyAction(room, watcher, { type: 'answer', value: 1 }, ctx)).toEqual({ ok: true });
    expect(applyAction(room, active, { type: 'answer', value: correct(room) }, ctx)).toEqual({ ok: true });
    expect(applyAction(room, watcher, { type: 'answer', value: 2 }, ctx)).toEqual({ ok: false, error: 'Отговорът вече е даден' });
  });
});
