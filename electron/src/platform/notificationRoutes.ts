import type { AppRoute, CommunityChannel, DmConversation, PrivateGroup } from '../api/types';

export interface NotificationTarget {
  accountId: string;
  route: AppRoute;
}

// Native intent payloads are untrusted. A tap can navigate, never send or join.
export function localRoute(extra: unknown, accountId: string): AppRoute | null {
  if (!extra || typeof extra !== 'object') return null;
  const target = extra as Partial<NotificationTarget>;
  if (!accountId || target.accountId !== accountId) return null;
  const route = target.route;
  switch (route?.kind) {
    case 'dms':
      if (typeof route.peer === 'string' && route.peer) return { kind: 'dms', peer: route.peer };
      if (typeof route.groupId === 'string' && route.groupId) return { kind: 'dms', groupId: route.groupId };
      return { kind: 'dms' };
    case 'channel':
      return typeof route.channel === 'string' && route.channel ? { kind: 'channel', channel: route.channel } : null;
    case 'game':
      return Number.isSafeInteger(route.gameId) && route.gameId > 0 ? { kind: 'game', gameId: route.gameId } : null;
    case 'mentions':
    case 'rules':
    case 'updates':
      return { kind: route.kind };
    default:
      return null;
  }
}

export function remoteRoute(type: unknown): AppRoute | null {
  switch (type) {
    case 'message': return { kind: 'dms' };
    case 'call': return { kind: 'voice' };
    case 'friend_request':
    case 'friend_accepted':
    case 'invitation': return { kind: 'friends' };
    default: return null;
  }
}

export function inboxSnapshot(dms: DmConversation[], groups: PrivateGroup[], channels: CommunityChannel[]) {
  const snapshot = new Map<string, { unread: number; route: AppRoute }>();
  for (const dm of dms) snapshot.set('dm:' + dm.peer, { unread: dm.unread, route: { kind: 'dms', peer: dm.peer } });
  for (const group of groups) {
    if (group.joined && !group.muted) {
      snapshot.set('group:' + group.id, { unread: group.unread, route: { kind: 'dms', groupId: group.id } });
    }
  }
  for (const channel of channels) {
    if (!channel.muted) snapshot.set('channel:' + channel.name, {
      unread: channel.unread_count ?? Number(!!channel.unread),
      route: { kind: 'channel', channel: channel.name },
    });
  }
  return snapshot;
}

export function increasedUnread(previous: ReturnType<typeof inboxSnapshot>, current: ReturnType<typeof inboxSnapshot>): AppRoute {
  const routes = [...current].filter(([key, item]) => item.unread > (previous.get(key)?.unread ?? 0));
  if (routes.length === 1) return routes[0][1].route;
  if (routes.length && routes.every(([, item]) => item.route.kind === 'dms')) return { kind: 'dms' };
  return { kind: 'updates' };
}
