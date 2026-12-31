import { useInterfaceText } from '../i18n/interfaceText';
import { CommunityInbox } from './CommunityInbox';
import { mobileCompanion, companionBack } from '../state/mobileCompanion';
import { useEffect, type ReactNode } from 'react';
import {
  ArrowLeft,
  Bell,
  Cloud,
  Gamepad2,
  Gift,
  Home,
  Inbox,
  Users,
  UserCircle,
  MessagesSquare,
} from 'lucide-react';
import type { AppRoute } from '../api/types';
import { useApp } from '../state/AppContext';
import { OpenPakMark, UserAvatar } from './BrandIcons';
import '../styles/companion.css';

export function CompanionShell({ children }: { children: ReactNode }) {
  const ui = useInterfaceText();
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
    dmUnreadTotal,
    refreshInvitations,
    refreshFriends,
  } = useApp();
  const mobile = mobileCompanion();
  const tabs: [string, typeof Home, AppRoute, number?][] = [
    [t('mobile.home'), Home, { kind: 'companion', page: 'home' }],
    [
      t('nav.friends'),
      Users,
      { kind: 'friends', tab: prefs.companionFriendsTab },
      incomingRequests.length + (mobile ? invitations.length : 0),
    ],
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
      ? route.page === 'achievements'
        ? route.gameId
          ? 'titles'
          : 'account'
        : route.page
      : !mobile && route.kind === 'friends' && route.tab === 'invitations'
        ? 'invitations'
        : route.kind;
  const more =
    mobile &&
    (!['companion', 'friends', 'saves'].includes(route.kind) ||
      (route.kind === 'companion' && (!!route.gameId || route.page === 'achievements')) ||
      (route.kind === 'friends' && route.tab === 'invitations'));
  return (
    <section className={mobile ? 'cp-shell cp-native' : 'cp-shell'} aria-label={ui("ui.OpenPak Companion")}>
      <header className="cp-bar">
        {more && (
          <button aria-label={ui("ui.Back")} onClick={() => setRoute(companionBack(route))}>
            <ArrowLeft size={20} />
          </button>
        )}
        <button className="cp-brand" onClick={() => setRoute({ kind: 'companion', page: 'home' })}>
          <OpenPakMark size={26} />
          <b>
            OpenPak <span>{ui("ui.Companion")}</span>
          </b>
        </button>
        {mobile ? (
          <button
            aria-label={ui("ui.Messages")}
            aria-pressed={route.kind === 'dms'}
            onClick={() => setRoute({ kind: 'dms' })}
          >
            <MessagesSquare size={19} />
            {dmUnreadTotal > 0 && <b>{dmUnreadTotal > 99 ? '99+' : dmUnreadTotal}</b>}
          </button>
        ) : (
          <button
            className="cp-community"
            title={ui("ui.Return to Community")}
            aria-label={ui("ui.Return to Community")}
            onClick={() => {
              updatePrefs({ companion: false });
              setRoute({ kind: 'updates' });
            }}
          >
            <MessagesSquare size={17} />
            <span>{ui("ui.Community")}</span>
          </button>
        )}
        {!mobile && (
          <button
            aria-pressed={route.kind === 'rewards'}
            aria-label={t('nav.rewards')}
            onClick={() => setRoute({ kind: 'rewards', tab: 'shop' })}
          >
            <Gift size={18} />
            {rewardsReadyCount > 0 && <b>{rewardsReadyCount}</b>}
          </button>
        )}
        <button
          aria-pressed={mobile ? route.kind === 'mentions' : undefined}
          aria-label={t('header.mentions')}
          onClick={() => setRoute({ kind: 'mentions' })}
        >
          <Bell size={18} />
          {mentionUnreadTotal > 0 && <b>{mentionUnreadTotal}</b>}
        </button>
        {!mobile && (
          <button aria-label={ui("ui.Open profile")} onClick={() => setRoute({ kind: 'companion', page: 'account' })}>
            <UserAvatar label={account?.display_name || account?.handle || '?'} url={account?.avatar_url} />
          </button>
        )}
      </header>
      {mobile && account && <CommunityInbox key={account.account_id} />}
      <nav className="cp-nav" aria-label={ui("ui.Companion navigation")}>
        {tabs.map(([label, Icon, target, count]) => {
          const key =
            target.kind === 'companion'
              ? target.page
              : target.kind === 'friends' && target.tab === 'invitations'
                ? target.tab
                : target.kind;
          if (mobile && key === 'invitations') return null;
          return (
            <button
              key={key}
              aria-current={key === active ? 'page' : undefined}
              onClick={() => setRoute(target)}
            >
              <Icon size={mobile ? 21 : 18} />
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
