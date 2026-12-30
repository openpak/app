import { embeddedStaff } from '../state/staffHandoff';
import type { AppRoute, CommunityChannel, DmConversation, PrivateGroup, LayoutPreferences, MentionItem } from '../api/types';

export interface NotificationTarget {
  accountId: string;
  route: AppRoute;
}

// Native intent payloads are untrusted. A tap can navigate, never send or join.
export function localRoute(extra: unknown, accountId: string, sharedInbox = false): AppRoute | null {
  if (!extra || typeof extra !== 'object') return null;
  const target = extra as Partial<NotificationTarget>;
  if (!accountId || target.accountId !== accountId) return null;
  const route = target.route;
  switch (route?.kind) {
    case 'dms':
      if (typeof route.peer === 'string' && route.peer) return { kind: 'dms', peer: route.peer, ...(sharedInbox ? { legacy: true } : {}) };
      if (typeof route.groupId === 'string' && route.groupId) return { kind: 'dms', groupId: route.groupId };
      return sharedInbox ? { kind: 'dms', legacy: true } : { kind: 'dms' };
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
    case 'message': return { kind: 'dms', legacy: true };
    case 'call': return { kind: 'voice' };
    case 'friend_request':
    case 'friend_accepted':
    case 'invitation': return { kind: 'friends' };
    default: return null;
  }
}

type Detail = LayoutPreferences['notificationDetail'];
type Source =
  | { kind: 'dm'; dm: DmConversation }
  | { kind: 'group' | 'invite'; group: PrivateGroup }
  | { kind: 'channel'; channel: string }
  | { kind: 'game'; gameId: number };
type Entry = { unread: number; route: AppRoute; source: Source; muted?: boolean };
type Inbox = Map<string, Entry>;
type Context = {
  owner: string;
  detail: Detail;
  pushOn: boolean;
  person: (id: string) => string | undefined;
  game: (id: number) => string | undefined;
};

export function inboxSnapshot(dms: DmConversation[], groups: PrivateGroup[], channels: CommunityChannel[],
  games: Record<number, number> = {}): Inbox {
  const snapshot: Inbox = new Map();
  const appMuted = channels.some((c) => c.app_muted);
  for (const dm of dms) snapshot.set('dm:' + dm.peer, {
    unread: dm.unread, route: { kind: 'dms', peer: dm.peer }, source: { kind: 'dm', dm },
  });
  for (const group of groups) {
    const kind = group.joined ? 'group' : 'invite';
    snapshot.set(kind + ':' + group.id, {
      unread: group.joined ? group.unread : 1, muted: group.muted || group.unavailable,
      route: group.joined ? { kind: 'dms', groupId: group.id } : { kind: 'dms' },
      source: { kind, group },
    });
  }
  for (const c of channels) {
    if (!embeddedStaff() && c.category === 'staff') continue;
    snapshot.set('channel:' + c.name, {
      unread: c.unread_count || Number(!!c.unread),
      muted: appMuted || c.muted || c.channel_muted || c.category_muted,
      route: c.name === 'updates' || c.name === 'rules' ? { kind: c.name } : { kind: 'channel', channel: c.name },
      source: { kind: 'channel', channel: c.name },
    });
  }
  for (const [id, unread] of Object.entries(games)) {
    const gameId = Number(id);
    snapshot.set('game:' + id, {
      unread, muted: appMuted, route: { kind: 'game', gameId }, source: { kind: 'game', gameId },
    });
  }
  return snapshot;
}

function clean(value = '', max = 48) {
  const chars = Array.from(value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\s]+/g, ' ').trim());
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
}

function preview(text = '') {
  return clean(text.replace(/\|\|[\s\S]*?(?:\|\||$)/g, '[spoiler]'), 130);
}

export function mentionText(m: MentionItem, detail: Detail) {
  const author = clean(m.author).replace(/^@/, '');
  const action = m.target ? 'tagged ' + clean(m.target) : 'mentioned you';
  const where = clean(m.name || m.channel);
  const title = detail === 'type' || !author ? 'New mention' : clean('@' + author + ' ' + action, 78);
  const location = detail !== 'type' && where ? 'In ' + where : 'Open to view the mention';
  const body = detail === 'preview' && !m.spoiler && preview(m.preview)
    ? clean((where ? where + ' · ' : '') + preview(m.preview), 155) : location;
  return { title, body };
}

function describe({ source, unread, route }: Entry, ctx: Context) {
  const names = ctx.detail !== 'type';
  const showText = ctx.detail === 'preview';
  const count = unread === 1 ? '1 unread message' : unread + ' unread messages';
  let title: string;
  let body = count;
  switch (source.kind) {
    case 'dm': {
      const { dm } = source;
      const name = names && clean(dm.display_name || dm.handle || ctx.person(dm.peer));
      title = name ? 'Message from ' + name : 'New direct message';
      const last = dm.newest;
      if (last && last.from_account === dm.peer && !last.deleted) {
        const text = showText && preview(last.body);
        if (text) body = text;
        else if (last.filename) body = 'Sent an attachment · ' + count;
        else if (last.reply_to) body = 'Sent a reply · ' + count;
      }
      break;
    }
    case 'invite':
      title = 'Group invitation';
      body = names && clean(source.group.title) ? 'You’re invited to ' + clean(source.group.title) : 'Open Messages to review your invitation';
      break;
    case 'group': {
      const { group } = source;
      const last = group.latest?.deleted ? undefined : group.latest;
      const author = names && last?.author && last.author !== ctx.owner && clean(ctx.person(last.author));
      title = names && clean(group.title) ? 'Group message in ' + clean(group.title) : 'New group message';
      const text = showText && last?.author && last.author !== ctx.owner && preview(last.body);
      body = (author ? author + ' · ' : '') + (text || count);
      break;
    }
    case 'channel':
      title = names ? (unread === 1 ? 'New post in #' : 'New posts in #') + clean(source.channel).replace(/^#/, '') : 'Channel activity';
      body = unread === 1 ? '1 unread post' : unread + ' unread posts';
      break;
    case 'game': {
      const game = names && clean(ctx.game(source.gameId));
      title = game ? 'Community posts · ' + game : 'Game community activity';
      body = unread === 1 ? '1 unread post' : unread + ' unread posts';
      break;
    }
  }
  return { title, body: clean(body, 155), route };
}

export function unreadNotification(previous: Inbox, current: Inbox, ctx: Context) {
  const changes = [...current].filter(([key, item]) =>
    !item.muted && !(ctx.pushOn && item.source.kind === 'dm') &&
    item.unread > (previous.get(key)?.unread ?? 0));
  if (!changes.length) return null;
  const first = describe(changes[0][1], ctx);
  if (changes.length === 1) return first;
  const chats = changes.every(([, item]) => item.route.kind === 'dms');
  const titles = changes.slice(0, 3).map(([, item]) => describe(item, ctx).title);
  return {
    title: chats ? 'Updates in ' + changes.length + ' chats' : changes.length + ' new Community updates',
    body: clean(titles.join(' · ') + (changes.length > 3 ? ' and ' + (changes.length - 3) + ' more' : ''), 155),
    route: chats ? { kind: 'dms' } as const : first.route,
  };
}
