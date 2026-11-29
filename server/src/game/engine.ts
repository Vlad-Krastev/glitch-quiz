import { CATEGORIES, QUESTION_COUNTS, type ActionResult, type ClientAction, type GameSettings, type Room } from '@glitchquiz/shared';
import { ERR, OK, fail, isHost, type EngineContext } from './common.js';
import { removePlayer } from '../room/players.js';
import { isLadder, ladderAnswer, ladderLifeline, ladderNext, ladderSkip, ladderWalkAway, startLadder } from './ladder.js';
import { prepareTeams, setTeams } from './teams.js';
import { isQuiz, quizAnswer, quizLock, quizNext, quizReveal, startQuiz } from './quiz.js';

export { maybeAutoReveal } from './quiz.js';
export type { EngineContext } from './common.js';

/** The only way game state changes. Invalid actions return an error and leave the room untouched. */
export function applyAction(room: Room, playerId: string, action: ClientAction, ctx: EngineContext): ActionResult {
  if (!room.players.some((p) => p.id === playerId)) return fail(ERR.notNow);
  const result = dispatch(room, playerId, action, ctx);
  if (result.ok) room.lastActivity = ctx.now;
  return result;
}

function dispatch(room: Room, playerId: string, action: ClientAction, ctx: EngineContext): ActionResult {
  switch (action.type) {
    case 'updateSettings': return updateSettings(room, playerId, action.settings);
    case 'setTeams': return setTeams(room, playerId, action.teams);
    case 'startGame': return startGame(room, playerId, ctx);
    case 'removePlayer': {
      const target = room.players.find((p) => p.id === action.playerId);
      if (!isHost(room, playerId)) return fail(ERR.hostOnly);
      if (room.game || !target || target.connected || target.id === playerId) return fail(ERR.notNow);
      removePlayer(room, target.id);
      return OK;
    }
    case 'leave':
      if (!room.game) removePlayer(room, playerId);
      return OK;
    case 'backToLobby':
      if (!isHost(room, playerId)) return fail(ERR.hostOnly);
      if (!room.game) return fail(ERR.notNow);
      room.game = null;
      for (const player of room.players) player.waiting = false;
      return OK;
  }
  if (isQuiz(room)) {
    switch (action.type) {
      case 'answer': return quizAnswer(room, playerId, action.value);
      case 'lock': return quizLock(room, playerId);
      case 'reveal': return quizReveal(room, playerId);
      case 'next': return quizNext(room, playerId);
    }
  }
  if (isLadder(room)) {
    switch (action.type) {
      case 'answer': return ladderAnswer(room, playerId, action.value);
      case 'lifeline': return ladderLifeline(room, playerId, action.kind, action.friendId, ctx);
      case 'walkAway': return ladderWalkAway(room, playerId);
      case 'next': return ladderNext(room, playerId);
      case 'skipTurn': return ladderSkip(room, playerId);
    }
  }
  return fail(ERR.notNow);
}

function updateSettings(room: Room, playerId: string, settings: Partial<GameSettings>): ActionResult {
  if (!isHost(room, playerId)) return fail(ERR.hostOnly);
  if (room.game) return fail(ERR.notNow);
  const next = { ...room.settings, ...settings };
  const valid =
    ['all', 'teams', 'ladder'].includes(next.mode) &&
    QUESTION_COUNTS.includes(next.questionCount) &&
    Array.isArray(next.categories) && next.categories.length > 0 &&
    next.categories.every((c) => CATEGORIES.includes(c));
  if (!valid) return fail(ERR.notNow);
  room.settings = { mode: next.mode, questionCount: next.questionCount, categories: [...new Set(next.categories)] };
  return OK;
}

function startGame(room: Room, playerId: string, ctx: EngineContext): ActionResult {
  if (!isHost(room, playerId)) return fail(ERR.hostOnly);
  if (room.game) return fail(ERR.notNow);
  const mode = room.settings.mode;
  if (mode === 'all') return startQuiz(room, 'all', ctx);
  if (mode === 'teams') {
    const before = structuredClone(room.teams);
    const prepared = prepareTeams(room);
    if (!prepared.ok) {
      room.teams = before; // keep the room untouched on failure
      return prepared;
    }
    return startQuiz(room, 'teams', ctx);
  }
  return startLadder(room, ctx);
}
