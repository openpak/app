import { useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogueGame, FindPlayersSnapshot, Friend } from '../api/types';
import { friendRooms, gameForFriend, gameStarts } from '../utils/gameActivity';
import { platformBridge } from '../platform/bridge';

export function useGameActivity(
  accountId: string | undefined,
  games: CatalogueGame[],
  friends: Friend[],
  snapshot: FindPlayersSnapshot | null,
  alerts: number[] | undefined,
  notify: boolean,
  hideNames: boolean,
) {
  const prior = useRef<{ accountId: string; playing: Map<string, number> } | null>(null);
  const rooms = useMemo(() => friendRooms(snapshot ?? { games: [] }, accountId ?? '', friends),
    [accountId, friends, snapshot]);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    prior.current = null;
    setRecent([]);
  }, [accountId]);

  useEffect(() => {
    const together = [...rooms].filter(([, info]) => info.together).map(([id]) => id);
    if (together.length) setRecent((prev) => [...new Set([...together, ...prev])].slice(0, 20));
  }, [rooms]);

  useEffect(() => {
    if (!accountId || !games.length || !friends.length) return;
    const playing = new Map<string, number>();
    for (const friend of friends) {
      if (!friend.online || !friend.title_name) continue;
      const game = gameForFriend(friend, games);
      if (game) playing.set(friend.account_id, game.id);
    }
    const previous = prior.current;
    prior.current = { accountId, playing };
    if (!notify || !alerts?.length || previous?.accountId !== accountId) return;
    for (const [peer, gameId] of gameStarts(previous.playing, playing, alerts)) {
      const friend = friends.find((f) => f.account_id === peer);
      const game = games.find((g) => g.id === gameId);
      if (!friend || !game) continue;
      void platformBridge.notify(hideNames ? 'Friend activity' : friend.display_name || friend.handle || 'A friend',
        hideNames ? 'A friend started playing a game you follow' : `Started playing ${game.name} on ${game.console}`, {
          accountId, route: { kind: 'game', gameId },
        }).catch(() => {});
    }
  }, [accountId, games, friends, alerts, notify, hideNames]);

  return { rooms, recent };
}
