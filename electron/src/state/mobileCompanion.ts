import type { AppRoute, LayoutPreferences, MentionItem } from '../api/types';
import { isHelpChannel } from '../utils/channels';
import { platformBridge } from '../platform/bridge';

// The explicit switch also exercises the native layout in browser fixtures.
export const mobileCompanion = () =>
  import.meta.env.VITE_COMPANION_ONLY === 'true' || platformBridge.isMobile();

export function companionDestination(route: AppRoute): AppRoute {
  if (route.kind === 'rewards' && route.tab === 'trophies')
    return { kind: 'companion', page: 'achievements' };
  if (route.kind === 'game') return { kind: 'companion', page: 'titles', gameId: route.gameId };
  if (route.kind === 'channel') {
    if (isHelpChannel(route.channel)) return { kind: 'guides' };
    switch (route.channel) {
      case 'updates':
        return { kind: 'updates' };
      case 'rules':
        return { kind: 'rules' };
      case 'bugs':
      case 'support':
        return { kind: 'support' };
      default:
        return { kind: 'companion', page: 'home' };
    }
  }
  return route;
}

export function companionBack(route: AppRoute): AppRoute {
  if (route.kind === 'companion' && route.page === 'achievements')
    return route.gameId
      ? { kind: 'companion', page: 'titles', gameId: route.gameId }
      : { kind: 'companion', page: 'account' };
  if (route.kind === 'find-players' && route.gameId)
    return { kind: 'companion', page: 'titles', gameId: route.gameId };
  if (route.kind === 'companion' && route.page === 'titles' && route.gameId)
    return { kind: 'companion', page: 'titles' };
  if (route.kind === 'dms' && (route.peer || route.groupId || route.legacy)) return { kind: 'dms' };
  if (route.kind === 'friends' && route.tab === 'invitations') return { kind: 'friends' };
  return { kind: 'companion', page: 'home' };
}

export function visibleMention(m: MentionItem) {
  return (
    !mobileCompanion() ||
    m.source === 'dm' ||
    m.source === 'group' ||
    m.source === 'announcement' ||
    m.channel === 'updates'
  );
}

export function companionLayout(route: AppRoute, prefs: LayoutPreferences) {
  return (
    mobileCompanion() ||
    route.kind === 'companion' ||
    (prefs.companion === true &&
      [
        'friends',
        'saves',
        'support',
        'guides',
        'rewards',
        'mentions',
        'status',
        'events',
        'calendar',
        'reports',
        'find-players',
      ].includes(route.kind))
  );
}
