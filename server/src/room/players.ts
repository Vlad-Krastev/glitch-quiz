import { randomUUID } from 'node:crypto';
import { CATEGORIES, type Player, type Room } from '@glitchquiz/shared';

const MAX_PLAYERS = 8;
const MAX_NAME = 20;
const HOST_AWAY_MS = 60_000;

function newPlayer(name: string, now: number, waiting: boolean): Player {
  return { id: randomUUID(), token: randomUUID(), name, connected: true, lastSeen: now, waiting };
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase('bg') === b.trim().toLocaleLowerCase('bg');

export function createRoom(code: string, hostName: string, now: number): { room: Room; player: Player } {
  const player = newPlayer(hostName.trim(), now, false);
  const room: Room = {
    code, createdAt: now, lastActivity: now, hostId: player.id, players: [player], teams: [],
    settings: { mode: 'all', questionCount: 15, categories: [...CATEGORIES] },
    usedQuestionIds: [], game: null, results: [],
  };
  return { room, player };
}

export function validName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_NAME;
}

export function joinRoom(room: Room, req: { name: string; token?: string }, now: number): { player: Player } | { error: string } {
  const byToken = req.token ? room.players.find((p) => p.token === req.token) : undefined;
  if (byToken) {
    setConnected(room, byToken.id, true, now);
    return { player: byToken };
  }
  if (!validName(req.name)) return { error: 'Въведи име (до 20 знака)' };
  const byName = room.players.find((p) => sameName(p.name, req.name));
  if (byName) {
    // Taking over by name only when the original is gone: lets someone return on a new phone,
    // without letting anyone hijack a player who is still online.
    if (byName.connected) return { error: 'Това име вече е заето' };
    setConnected(room, byName.id, true, now);
    return { player: byName };
  }
  if (room.players.length >= MAX_PLAYERS) return { error: 'Стаята е пълна' };
  const player = newPlayer(req.name.trim(), now, room.game !== null);
  room.players.push(player);
  room.lastActivity = now;
  return { player };
}

export function setConnected(room: Room, playerId: string, connected: boolean, now: number): void {
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return;
  player.connected = connected;
  player.lastSeen = now;
  room.lastActivity = now;
}

export function transferHostIfAway(room: Room, now: number): boolean {
  const host = room.players.find((p) => p.id === room.hostId);
  if (host?.connected) return false;
  if (host && now - host.lastSeen <= HOST_AWAY_MS) return false;
  const next = room.players.find((p) => p.connected);
  if (!next) return false;
  room.hostId = next.id;
  return true;
}

/** Drops a player from the room and its teams; the host role passes to the next online player. */
export function removePlayer(room: Room, playerId: string): void {
  room.players = room.players.filter((p) => p.id !== playerId);
  for (const team of room.teams) team.playerIds = team.playerIds.filter((id) => id !== playerId);
  room.teams = room.teams.filter((t) => t.playerIds.length > 0);
  if (room.hostId === playerId) room.hostId = (room.players.find((p) => p.connected) ?? room.players[0])?.id ?? '';
}
