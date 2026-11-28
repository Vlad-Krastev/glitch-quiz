import { randomUUID } from 'node:crypto';
import type { ActionResult, Room, Team } from '@glitchquiz/shared';
import { ERR, OK, fail, isHost } from './common.js';

const TEAMS_ERROR = 'Разпредели всички играчи в отбори';

/** Every connected player sits in exactly one of 2-4 non-empty teams of known players. */
export function teamsValid(room: Room, teams: { name: string; playerIds: string[] }[]): boolean {
  if (teams.length < 2 || teams.length > 4) return false;
  const known = new Set(room.players.map((p) => p.id));
  const all = teams.flatMap((t) => t.playerIds);
  if (new Set(all).size !== all.length || all.some((id) => !known.has(id))) return false;
  if (teams.some((t) => t.playerIds.length === 0 || t.name.trim().length > 20)) return false;
  return room.players.filter((p) => p.connected && !p.waiting).every((p) => all.includes(p.id));
}

export function setTeams(room: Room, playerId: string, teams: { name: string; playerIds: string[] }[]): ActionResult {
  if (!isHost(room, playerId)) return fail(ERR.hostOnly);
  if (room.game) return fail(ERR.notNow);
  if (!Array.isArray(teams) || !teamsValid(room, teams)) return fail(TEAMS_ERROR);
  room.teams = teams.map((t, i): Team => ({ id: randomUUID(), name: t.name.trim() || `Отбор ${i + 1}`, playerIds: [...t.playerIds] }));
  return OK;
}

/** Before a teams game: default split in join order when unset, then validate. */
export function prepareTeams(room: Room): ActionResult {
  if (room.teams.length === 0) {
    const players = room.players.filter((p) => !p.waiting).map((p) => p.id);
    const half = Math.ceil(players.length / 2);
    room.teams = [players.slice(0, half), players.slice(half)].map((playerIds, i) => ({ id: randomUUID(), name: `Отбор ${i + 1}`, playerIds }));
  }
  // Someone who joined after teams were set goes to the smaller team (ties: the later team).
  for (const player of room.players.filter((p) => p.connected && !p.waiting)) {
    if (room.teams.some((t) => t.playerIds.includes(player.id))) continue;
    const smallest = room.teams.reduce((a, b) => (b.playerIds.length <= a.playerIds.length ? b : a));
    smallest.playerIds.push(player.id);
  }
  return teamsValid(room, room.teams) ? OK : fail(TEAMS_ERROR);
}
