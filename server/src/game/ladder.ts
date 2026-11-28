// Mode 3 — Стани богат: one 15-question ladder per player, taken in turns.
import type { ActionResult, LadderGame, LadderRun, Lifeline, Question, Room } from '@glitchquiz/shared';
import { drawQuestions } from '../questions/bank.js';
import { ERR, OK, fail, finishGame, isHost, playerName, validAnswer, type EngineContext } from './common.js';

export const LADDER_AMOUNTS = [100, 200, 300, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 125000, 250000, 500000, 1000000];
export const SAFE_INDEXES = [4, 9];
const SIDE_POINTS = 100;

type LadderRoom = Room & { game: { mode: 'ladder'; ladder: LadderGame } };

export const isLadder = (room: Room): room is LadderRoom => room.game?.mode === 'ladder';

export function formatEuro(amount: number): string {
  return `€${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`;
}

function drawRun(bank: Question[], room: Room, exclude: Set<string>, random?: () => number): Question[] {
  const base = { categories: room.settings.categories, types: ['choice' as const] };
  const picked: Question[] = [];
  for (const difficulty of [1, 2, 3] as const) {
    const drawn = drawQuestions(bank, { ...base, count: 5, exclude, difficulty }, random);
    drawn.forEach((q) => exclude.add(q.id));
    picked.push(...drawn);
  }
  // Short on a difficulty: top up from anything left, keeping the easier-first order.
  const extra = drawQuestions(bank, { ...base, count: 15 - picked.length, exclude }, random);
  extra.forEach((q) => exclude.add(q.id));
  return [...picked, ...extra].sort((a, b) => a.difficulty - b.difficulty);
}

export function startLadder(room: Room, ctx: EngineContext): ActionResult {
  const queue = room.players.filter((p) => p.connected && !p.waiting).map((p) => p.id);
  const exclude = new Set(room.usedQuestionIds);
  const runs: Record<string, LadderRun> = {};
  for (const playerId of queue) {
    const questions = drawRun(ctx.bank, room, exclude, ctx.random);
    if (questions.length === 0) return fail(ERR.noQuestions);
    runs[playerId] = { playerId, questions, index: 0, lifelinesUsed: [], removedOptions: [], audienceVotes: {}, status: 'playing', winnings: 0 };
  }
  room.usedQuestionIds.push(...Object.values(runs).flatMap((r) => r.questions.map((q) => q.id)));
  room.game = { mode: 'ladder', ladder: { queue, runs, phase: 'question', sideAnswers: {}, sideScores: {} } };
  return OK;
}

const activeRun = (room: LadderRoom) => room.game.ladder.runs[room.game.ladder.queue[0]!]!;

function resetQuestionState(ladder: LadderGame, run: LadderRun): void {
  ladder.phase = 'question';
  ladder.lastAnswer = undefined;
  ladder.sideAnswers = {};
  run.removedOptions = [];
  run.audienceVotes = {};
  run.audienceOpen = false;
  run.friendId = undefined;
}

function safeWinnings(index: number): number {
  const passed = SAFE_INDEXES.filter((i) => i < index);
  return passed.length ? LADDER_AMOUNTS[passed[passed.length - 1]!]! : 0;
}

export function ladderAnswer(room: LadderRoom, playerId: string, value: number): ActionResult {
  const { ladder } = room.game;
  const run = activeRun(room);
  const question = run.questions[run.index]!;
  if (ladder.phase !== 'question') return fail(ERR.notNow);
  if (!validAnswer(question, value)) return fail(ERR.badAnswer);
  if (playerId !== run.playerId) {
    if (room.players.find((p) => p.id === playerId)?.waiting) return fail(ERR.waiting);
    if (run.audienceOpen) run.audienceVotes[playerId] = value;
    else ladder.sideAnswers[playerId] = value;
    return OK;
  }
  if (run.removedOptions.includes(value)) return fail(ERR.badAnswer);
  ladder.lastAnswer = value;
  ladder.phase = 'reveal';
  for (const [id, side] of Object.entries(ladder.sideAnswers)) {
    if (side === question.answer) ladder.sideScores[id] = (ladder.sideScores[id] ?? 0) + SIDE_POINTS;
  }
  if (value === question.answer) {
    run.winnings = LADDER_AMOUNTS[run.index]!;
    if (run.index === LADDER_AMOUNTS.length - 1) run.status = 'won';
  } else {
    run.winnings = safeWinnings(run.index);
    run.status = 'lost';
  }
  return OK;
}

export function ladderLifeline(room: LadderRoom, playerId: string, kind: Lifeline, friendId: string | undefined, ctx: EngineContext): ActionResult {
  const run = activeRun(room);
  if (playerId !== run.playerId || room.game.ladder.phase !== 'question') return fail(ERR.notNow);
  if (!['fifty', 'audience', 'friend'].includes(kind)) return fail(ERR.notNow);
  if (run.lifelinesUsed.includes(kind)) return fail('Жокерът е използван');
  if (kind === 'friend') {
    if (!friendId || friendId === playerId || !room.players.some((p) => p.id === friendId)) return fail('Избери приятел');
    run.friendId = friendId;
  } else if (kind === 'fifty') {
    const answer = run.questions[run.index]!.answer;
    const wrong = [0, 1, 2, 3].filter((i) => i !== answer);
    const random = ctx.random ?? Math.random;
    wrong.splice(Math.floor(random() * wrong.length), 1); // keep one wrong option
    run.removedOptions = wrong;
  } else {
    run.audienceOpen = true;
  }
  run.lifelinesUsed.push(kind);
  return OK;
}

export function ladderWalkAway(room: LadderRoom, playerId: string): ActionResult {
  const run = activeRun(room);
  if (playerId !== run.playerId || room.game.ladder.phase !== 'question') return fail(ERR.notNow);
  run.winnings = run.index === 0 ? 0 : LADDER_AMOUNTS[run.index - 1]!;
  run.status = 'walked';
  room.game.ladder.phase = 'reveal';
  return OK;
}

export function ladderNext(room: LadderRoom, playerId: string): ActionResult {
  const { ladder } = room.game;
  const run = activeRun(room);
  if (!isHost(room, playerId) && playerId !== run.playerId) return fail(ERR.notNow);
  if (ladder.phase !== 'reveal') return fail(ERR.notNow);
  if (run.status === 'playing') {
    run.index += 1;
    resetQuestionState(ladder, run);
    return OK;
  }
  ladder.queue.shift();
  const next = ladder.queue[0];
  if (next) {
    resetQuestionState(ladder, ladder.runs[next]!);
    return OK;
  }
  const runs = Object.values(ladder.runs);
  const best = Math.max(...runs.map((r) => r.winnings));
  const winners = runs.filter((r) => r.winnings === best).map((r) => r.playerId);
  finishGame(room, {
    mode: 'ladder', winners,
    summary: `Стани богат — ${winners.map((id) => playerName(room, id)).join(', ')} спечели ${formatEuro(best)}`,
  });
  return OK;
}

export function ladderSkip(room: LadderRoom, playerId: string): ActionResult {
  const { ladder } = room.game;
  const run = activeRun(room);
  if (!isHost(room, playerId)) return fail(ERR.hostOnly);
  const active = room.players.find((p) => p.id === run.playerId);
  if (active?.connected || ladder.phase !== 'question' || ladder.queue.length < 2) return fail(ERR.notNow);
  ladder.queue.push(ladder.queue.shift()!);
  resetQuestionState(ladder, activeRun(room));
  return OK;
}
