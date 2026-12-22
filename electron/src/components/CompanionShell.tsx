import { useEffect, type ReactNode } from 'react';
import { Bell, Cloud, Gamepad2, Gift, Home, Inbox, Users, UserCircle, MessagesSquare } from 'lucide-react';
import type { AppRoute, LayoutPreferences } from '../api/types';
import { useApp } from '../state/AppContext';
import { OpenPakMark, UserAvatar } from './BrandIcons';
import '../styles/companion.css';

export function companionLayout(route: AppRoute, prefs: LayoutPreferences) {
  return (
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

export function CompanionShell({ children }: { children: ReactNode }) {
  const {
    account,
    prefs,
    route,
    setRoute,
    updatePrefs,
    t,
    invitations,
    incomingRequests,
    rewardsReadyCount,
    mentionUnreadTotal,
    refreshInvitations,
    refreshFriends,
  } = useApp();
  const tabs: [string, typeof Home, AppRoute, number?][] = [
    [t('mobile.home'), Home, { kind: 'companion', page: 'home' }],
    [t('nav.friends'), Users, { kind: 'friends', tab: prefs.companionFriendsTab }, incomingRequests.length],
    ['Invitations', Inbox, { kind: 'friends', tab: 'invitations' }, invitations.length],
    ['Titles', Gamepad2, { kind: 'companion', page: 'titles' }],
    [t('nav.saves'), Cloud, { kind: 'saves' }],
    ['Account', UserCircle, { kind: 'companion', page: 'account' }],
  ];
  useEffect(() => {
    if (route.kind === 'friends') {
      void refreshInvitations();
      void refreshFriends();
    }
  }, [route, refreshInvitations, refreshFriends]);
  const active =
    route.kind === 'companion'
      ? route.page
      : route.kind === 'friends' && route.tab === 'invitations'
        ? 'invitations'
        : route.kind;
  return (
    <section className="cp-shell" aria-label="OpenPak Companion">
      <header className="cp-bar">
        <button className="cp-brand" onClick={() => setRoute({ kind: 'companion', page: 'home' })}>
          <OpenPakMark size={26} />
          <b>
            OpenPak <span>Companion</span>
          </b>
        </button>
        <button
          className="cp-community"
          title="Return to Community"
          aria-label="Return to Community"
          onClick={() => {
            updatePrefs({ companion: false });
            setRoute({ kind: 'updates' });
          }}
        >
          <MessagesSquare size={17} />
          <span>Community</span>
        </button>
        <button aria-label={t('nav.rewards')} onClick={() => setRoute({ kind: 'rewards', tab: 'shop' })}>
          <Gift size={18} />
          {rewardsReadyCount > 0 && <b>{rewardsReadyCount}</b>}
        </button>
        <button aria-label={t('header.mentions')} onClick={() => setRoute({ kind: 'mentions' })}>
          <Bell size={18} />
          {mentionUnreadTotal > 0 && <b>{mentionUnreadTotal}</b>}
        </button>
        <button aria-label="Open profile" onClick={() => setRoute({ kind: 'companion', page: 'account' })}>
          <UserAvatar label={account?.display_name || account?.handle || '?'} url={account?.avatar_url} />
        </button>
      </header>
      <nav className="cp-nav" aria-label="Companion navigation">
        {tabs.map(([label, Icon, target, count]) => {
          const key =
            target.kind === 'companion'
              ? target.page
              : target.kind === 'friends' && target.tab === 'invitations'
                ? target.tab
                : target.kind;
          return (
            <button key={key} aria-current={key === active ? 'page' : undefined} onClick={() => setRoute(target)}>
              <Icon size={18} />
              {label}
              {!!count && <small>{count}</small>}
            </button>
          );
        })}
      </nav>
      <main className="app-content">{children}</main>
    </section>
  );
}
