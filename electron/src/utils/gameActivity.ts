import { normalizeConsoleKey } from './gameEvents';
import type { CatalogueGame, FindPlayersRoom, FindPlayersSnapshot, Friend } from '../api/types';

export function normalizeGame(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function gameForFriend(friend: Friend, games: CatalogueGame[]) {
  if (!friend.online || friend.status === 'invisible' || friend.status === 'offline') return;
  const id = friend.title_id?.toUpperCase();
  if (id) {
    const exact = games.find((game) =>
      [game.title_id, ...(game.title_ids ?? [])].some((value) => value?.toUpperCase() === id));
    if (exact) return exact;
  }
  if (!friend.title_name) return;
  const title = normalizeGame(friend.title_name);
  const matches = games.filter((game) => normalizeGame(game.name) === title);
  const system = normalizeConsoleKey(friend.namespace || friend.platform);
  return matches.find((game) => normalizeConsoleKey(game.console) === system)
    ?? (!system && matches.length === 1 ? matches[0] : undefined);
}

export function publicSeats(room: FindPlayersRoom) {
  return room.private || room.open === false || room.has_password || room.password
    ? 0 : Math.max(0, room.capacity - room.players.length);
}

export interface RoomActivity {
  title: string;
  seats: number;
  together: boolean;
}

// Keep no room metadata or private rosters outside the lobby view.
export function friendRooms(snapshot: FindPlayersSnapshot, self: string, friends: Friend[]) {
  const result = new Map<string, RoomActivity>();
  const known = new Set(friends.filter((f) => f.online && f.status !== 'invisible').map((f) => f.account_id));
  for (const game of snapshot.games ?? []) {
    if (!game.available) continue;
    for (const room of game.rooms ?? []) {
      if (room.private) continue;
      const together = room.players.some((id) => id === 'self' || id === self);
      for (const id of room.players) {
        if (id && known.has(id)) result.set(id, { title: game.title, seats: publicSeats(room), together });
      }
    }
  }
  return result;
}

export function gameStarts(previous: Map<string, number>, current: Map<string, number>, alerts: number[]) {
  const watched = new Set(alerts);
  return [...current].filter(([peer, game]) => watched.has(game) && previous.get(peer) !== game);
}
