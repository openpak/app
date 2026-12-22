import type { AppRoute, MentionItem } from '../api/types';
import { platformBridge } from '../platform/bridge';

// The explicit switch also exercises the native layout in browser fixtures.
export const mobileCompanion = () =>
  import.meta.env.VITE_COMPANION_ONLY === 'true' || platformBridge.isMobile();

export function companionDestination(route: AppRoute): AppRoute {
  if (route.kind === 'game') return { kind: 'companion', page: 'titles', gameId: route.gameId };
  if (route.kind === 'channel') {
    switch (route.channel) {
      case 'updates':
        return { kind: 'updates' };
      case 'rules':
        return { kind: 'rules' };
      case 'bugs':
      case 'support':
        return { kind: 'support' };
      case 'help':
      case 'ayuda':
      case 'ajuda':
        return { kind: 'guides' };
      default:
        return { kind: 'companion', page: 'home' };
    }
  }
  return route;
}

export function companionBack(route: AppRoute): AppRoute {
  if (route.kind === 'companion' && route.page === 'titles' && route.gameId)
    return { kind: 'companion', page: 'titles' };
  if (route.kind === 'dms' && (route.peer || route.groupId)) return { kind: 'dms' };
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
