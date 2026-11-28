import type { ActionResult, GameResult, Question, Room } from '@glitchquiz/shared';

export interface EngineContext {
  bank: Question[];
  now: number;
  random?: () => number;
}

export const OK: ActionResult = { ok: true };
export const fail = (error: string): ActionResult => ({ ok: false, error });

export const ERR = {
  hostOnly: 'Само домакинът може да направи това',
  notNow: 'Това не може да стане сега',
  badAnswer: 'Невалиден отговор',
  noQuestions: 'Няма достатъчно въпроси за избраните категории',
  waiting: 'Ще играеш от следващата игра',
} as const;

export const isHost = (room: Room, playerId: string) => room.hostId === playerId;

export const playerName = (room: Room, playerId: string) => room.players.find((p) => p.id === playerId)?.name ?? '?';

export function connectedPlayers(room: Room) {
  return room.players.filter((p) => p.connected && !p.waiting);
}

/** Validates an answer value for a question type (choice 0-3, truefalse 0/1, number finite). */
export function validAnswer(question: Question, value: number): boolean {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (question.type === 'choice') return Number.isInteger(value) && value >= 0 && value <= 3;
  if (question.type === 'truefalse') return value === 0 || value === 1;
  return true;
}

export function topKeys(scores: Record<string, number>): string[] {
  const best = Math.max(...Object.values(scores));
  return Object.keys(scores).filter((key) => scores[key] === best);
}

export function finishGame(room: Room, result: GameResult): void {
  room.results.push(result);
  room.game = null;
  for (const player of room.players) player.waiting = false;
}
