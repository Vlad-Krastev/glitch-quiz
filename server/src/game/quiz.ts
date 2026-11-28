// Rules shared by modes 'all' (keys = playerIds) and 'teams' (keys = teamIds).
import type { ActionResult, QuizRound, Room } from '@glitchquiz/shared';
import { drawQuestions } from '../questions/bank.js';
import { scoreChoice, scoreNumber } from './scoring.js';
import { ERR, OK, fail, finishGame, isHost, playerName, topKeys, validAnswer, type EngineContext } from './common.js';

type QuizRoom = Room & { game: { mode: 'all' | 'teams'; round: QuizRound } };

export function isQuiz(room: Room): room is QuizRoom {
  return room.game?.mode === 'all' || room.game?.mode === 'teams';
}

export function teamOf(room: Room, playerId: string) {
  return room.teams.find((t) => t.playerIds.includes(playerId));
}

/** Who the round waits for: connected non-waiting players, or teams with a connected member. */
export function quizCompetitors(room: Room): string[] {
  const connected = room.players.filter((p) => p.connected && !p.waiting).map((p) => p.id);
  if (room.game?.mode === 'teams') return room.teams.filter((t) => t.playerIds.some((id) => connected.includes(id))).map((t) => t.id);
  return connected;
}

export function startQuiz(room: Room, mode: 'all' | 'teams', ctx: EngineContext): ActionResult {
  const base = { categories: room.settings.categories, types: ['choice' as const, 'truefalse' as const, 'number' as const] };
  const count = room.settings.questionCount;
  const fresh = drawQuestions(ctx.bank, { ...base, count, exclude: new Set(room.usedQuestionIds) }, ctx.random);
  // Bank used up this evening: start it over (unused ones still come first) instead of refusing.
  const recycled = fresh.length < count
    ? drawQuestions(ctx.bank, { ...base, count: count - fresh.length, exclude: new Set(fresh.map((q) => q.id)) }, ctx.random)
    : [];
  if (recycled.length > 0) room.usedQuestionIds = [];
  const questions = drawQuestions([...fresh, ...recycled], { ...base, count, exclude: new Set() }, ctx.random);
  if (questions.length === 0) return fail(ERR.noQuestions);
  const keys = mode === 'teams' ? room.teams.map((t) => t.id) : room.players.filter((p) => !p.waiting).map((p) => p.id);
  room.usedQuestionIds.push(...questions.map((q) => q.id));
  room.game = {
    mode,
    round: {
      questions, index: 0, phase: 'question', answers: {}, suggestions: {}, locked: [],
      scores: Object.fromEntries(keys.map((k) => [k, 0])), lastPoints: {},
    },
  };
  return OK;
}

export function quizAnswer(room: QuizRoom, playerId: string, value: number): ActionResult {
  const { round } = room.game;
  const player = room.players.find((p) => p.id === playerId)!;
  if (round.phase !== 'question') return fail(ERR.notNow);
  if (player.waiting) return fail(ERR.waiting);
  if (!validAnswer(round.questions[round.index]!, value)) return fail(ERR.badAnswer);
  if (room.game.mode === 'teams') {
    const team = teamOf(room, playerId);
    if (!team) return fail(ERR.notNow);
    if (round.locked.includes(team.id)) return fail('Отговорът е заключен');
    round.suggestions[team.id] = { ...round.suggestions[team.id], [playerId]: value };
    round.answers[team.id] = value;
  } else {
    round.answers[playerId] = value;
  }
  maybeAutoReveal(room);
  return OK;
}

export function quizLock(room: QuizRoom, playerId: string): ActionResult {
  const { round } = room.game;
  if (room.game.mode !== 'teams' || round.phase !== 'question') return fail(ERR.notNow);
  const team = teamOf(room, playerId);
  if (!team || round.answers[team.id] === undefined || round.locked.includes(team.id)) return fail(ERR.notNow);
  round.locked.push(team.id);
  maybeAutoReveal(room);
  return OK;
}

function reveal(round: QuizRound): void {
  const question = round.questions[round.index]!;
  const points = question.type === 'number' ? scoreNumber(round.answers, question.answer) : scoreChoice(round.answers, question.answer);
  round.lastPoints = {};
  for (const key of Object.keys(round.scores)) {
    round.lastPoints[key] = points[key] ?? 0;
    round.scores[key]! += round.lastPoints[key]!;
  }
  round.phase = 'reveal';
}

/** Call after any answer, lock or disconnect: reveals once everyone still online is done. */
export function maybeAutoReveal(room: Room): void {
  if (!isQuiz(room) || room.game.round.phase !== 'question') return;
  const { round, mode } = room.game;
  const competitors = quizCompetitors(room);
  if (competitors.length === 0) return;
  const done = mode === 'teams' ? competitors.every((id) => round.locked.includes(id)) : competitors.every((id) => id in round.answers);
  if (done) reveal(round);
}

export function quizReveal(room: QuizRoom, playerId: string): ActionResult {
  if (!isHost(room, playerId)) return fail(ERR.hostOnly);
  if (room.game.round.phase !== 'question') return fail(ERR.notNow);
  reveal(room.game.round);
  return OK;
}

export function quizNext(room: QuizRoom, playerId: string): ActionResult {
  if (!isHost(room, playerId)) return fail(ERR.hostOnly);
  const { round, mode } = room.game;
  if (round.phase !== 'reveal') return fail(ERR.notNow);
  if (round.index + 1 < round.questions.length) {
    Object.assign(round, { index: round.index + 1, phase: 'question', answers: {}, suggestions: {}, locked: [], lastPoints: {} });
    return OK;
  }
  const top = Math.max(0, ...Object.values(round.scores));
  // A 0-point "win" earns no cup.
  const best = top > 0 ? topKeys(round.scores) : [];
  const label = mode === 'teams' ? 'Двойка срещу двойка' : 'Всички наведнъж';
  if (best.length === 0) {
    finishGame(room, { mode, winners: [], summary: `${label} — няма победител` });
  } else if (mode === 'teams') {
    const teams = room.teams.filter((t) => best.includes(t.id));
    finishGame(room, {
      mode, winners: teams.flatMap((t) => t.playerIds),
      summary: `Двойка срещу двойка — победител: ${teams.map((t) => t.name).join(', ')} (${top} т.)`,
    });
  } else {
    finishGame(room, {
      mode, winners: best,
      summary: `Всички наведнъж — победител: ${best.map((id) => playerName(room, id)).join(', ')} (${top} т.)`,
    });
  }
  return OK;
}
