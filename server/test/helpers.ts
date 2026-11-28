import type { Question, Room } from '@glitchquiz/shared';
import { createRoom, joinRoom } from '../src/room/players.js';

export const T0 = 1_000_000;

export function makeBank(count = 20, over: Partial<Question> = {}): Question[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `q${i}`, category: 'general', difficulty: ((i % 3) + 1) as 1 | 2 | 3, type: 'choice',
    text: `Въпрос ${i}?`, options: ['а', 'б', 'в', 'г'], answer: i % 4, ...over,
  }));
}

/** Room with host "Влад" plus the given names; returns player ids in join order. */
export function makeRoom(names = ['Жена', 'Брат', 'Снаха']): { room: Room; ids: string[] } {
  const { room, player } = createRoom('KOTE4', 'Влад', T0);
  const ids = [player.id];
  for (const name of names) {
    const r = joinRoom(room, { name }, T0);
    if ('error' in r) throw new Error(r.error);
    ids.push(r.player.id);
  }
  return { room, ids };
}

export const clone = <T>(value: T): T => structuredClone(value);
