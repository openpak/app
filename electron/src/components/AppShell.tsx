import { useInterfaceText } from '../i18n/interfaceText';
import { mobileCompanion, companionBack, companionLayout } from '../state/mobileCompanion';
import { CompanionShell } from './CompanionShell';
import { preloadOnIntent } from '../utils/prefetch';
import { MobileIntegration } from './MobileIntegration';
import { MobileCallControls } from './MobileCallControls';
import { ConnectionStatus } from './ConnectionStatus';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  AtSign,
  Bell,
  Bug,
  Calendar,
  Cloud,
  Download,
  FileWarning,
  Gamepad2,
  Gift,
  Globe,
  Hash,
  Headphones,
  HelpCircle,
  LifeBuoy,
  Lightbulb,
  Lock,
  Menu,
  MessageSquare,
  Minus,
  PanelLeftOpen,
  PartyPopper,
  PhoneIncoming,
  PhoneOff,
  PlayCircle,
  Radar,
  RefreshCw,
  ScrollText,
  Search,
  Shield,
  Square,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useVoice } from '../state/VoiceContext';
import { platformBridge, type UpdateState } from '../platform/bridge';
import { isPakkaAuthor, OpenPakMark, PakkaBadge } from './BrandIcons';
import { Sidebar } from './Sidebar';
import { MembersSidebar } from './MembersSidebar';
import { ProfilePopover } from './ProfilePopover';
import { QuickSwitcher } from './QuickSwitcher';
import { CataloguePicker } from './CataloguePicker';
import { PreferencesModal } from './PreferencesModal';
import {
  MessageActionSheet,
  MobileRail,
  MobileTabBar,
  MobileYouScreen,
  useMessageLongPress,
  type MobileTab,
} from './MobileChrome';
import {
  buildGameMentionIndex,
  formatMentionTargetLabel,
  resolveMentionDestination,
} from '../utils/mentions';
import { isHelpChannel, isPlatformChannel, resolveGlobalChannelName, resolvePlatformInfo } from '../utils/channels';

export function AppShell({ children }: { children: ReactNode }) {
  const ui = useInterfaceText();
  const {
    client,
    account,
    route,
    setRoute,
    prefs,
    updatePrefs,
    t,
    channels,
    catalogue,
    friends,
    incomingRequests,
    dmConversations,
    groups,
    mentionUnreadTotal,
    mentionAlert,
    dismissMentionAlert,
    refreshMentions,
    dmUnreadTotal,
    isStaff,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    setPreferencesOpen,
    previewTheme,
    setPreviewTheme,
    quickSwitcherOpen,
    setQuickSwitcherOpen,
    cataloguePickerMode,
    setCataloguePickerMode,
    preferencesOpen,
    incomingRing,
    clearIncomingRing,
    isDemo,
  } = useApp();
  const companion = companionLayout(route, prefs);
  const voice = useVoice();
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [dismissedUpdateKey, setDismissedUpdateKey] = useState<string | null>(null);

  useEffect(() => {
    const unsub = platformBridge.onUpdateState((next) => setUpdateState(next));
    void platformBridge
      .getUpdateState()
      .then((st) => setUpdateState(st))
      .catch(() => {});
    if (!isDemo && import.meta.env.MODE !== 'test') {
      platformBridge.startAutoUpdateChecks();
    }
    return unsub;
  }, [isDemo]);

  const headerMeta = useMemo<{ icon: ReactNode; title: string; desc?: string }>(() => {
    switch (route.kind) {
      case 'companion':
        return { icon: <Gamepad2 size={15} />, title: 'Companion' };
      case 'friends':
        return { icon: <Users size={15} />, title: t('nav.friends') };
      case 'updates':
        return { icon: <Bell size={15} />, title: t('nav.updates') };
      case 'dms': {
        if (route.groupId) {
          const grp = groups.find((g) => g.id === route.groupId);
          return { icon: <Users size={15} />, title: grp?.title || 'Private group' };
        }
        if (route.peer) {
          const f = friends.find((fr) => fr.account_id === route.peer);
          const conv = dmConversations.find((c) => c.peer === route.peer);
          const name = f?.handle || conv?.handle || conv?.display_name || t('nav.dms');
          return { icon: <MessageSquare size={15} />, title: name.startsWith('@') ? name : `@${name}` };
        }
        return { icon: <MessageSquare size={15} />, title: t('nav.dms') };
      }
      case 'calendar':
        return { icon: <Calendar size={15} />, title: t('nav.calendar') };
      case 'events':
        return { icon: <PartyPopper size={15} />, title: route.id === 'splatfest' ? t('events.splatfest') : t('nav.events') };
      case 'reports':
        return { icon: <Gamepad2 size={15} />, title: t('nav.games') };
      case 'find-players':
        return { icon: <Radar size={15} />, title: t('nav.lobbies') };
      case 'rules':
        return { icon: <ScrollText size={15} />, title: t('nav.rules') };
      case 'status':
        return { icon: <Activity size={15} />, title: t('nav.status') };
      case 'saves':
        return { icon: <Cloud size={15} />, title: t('nav.saves') };
      case 'rewards':
        return { icon: <Gift size={15} />, title: t('nav.rewards') };
      case 'mentions':
        return { icon: <AtSign size={15} />, title: t('header.mentions') };
      case 'support':
        return { icon: <LifeBuoy size={15} />, title: t('sidebar.supportTickets') };
      case 'guides':
        return { icon: <PlayCircle size={15} />, title: t('sidebar.guides') };
      case 'voice':
        return { icon: <Headphones size={15} />, title: t('cat.voice') };
      case 'channel': {
        const ch = channels.find((c) => c.name === route.channel);
        const plat = isPlatformChannel(route.channel, channels)
          ? resolvePlatformInfo(route.channel, ch)
          : null;
        if (route.channel === 'suggestions') {
          return {
            icon: <Lightbulb size={15} />,
            title: t('sidebar.suggestions'),
            desc: ch?.description,
          };
        }
        if (route.channel === 'bugs') {
          return {
            icon: <Bug size={15} />,
            title: t('sidebar.bugReports'),
            desc: ch?.description,
          };
        }
        if (isHelpChannel(route.channel, ch?.category)) {
          return {
            icon: <HelpCircle size={15} />,
            title: t('sidebar.helpForum'),
            desc: t('sidebar.helpForumDesc'),
          };
        }
        const globalName = resolveGlobalChannelName(channels);
        const isGlobal = Boolean(globalName && route.channel.toLowerCase() === globalName.toLowerCase());
        return {
          icon: isGlobal ? (
            <Globe size={15} />
          ) : ch?.private && route.channel !== 'development' ? (
            <Lock size={14} />
          ) : (
            <Hash size={15} />
          ),
          title: plat ? plat.name : route.channel,
          desc: ch?.description,
        };
      }
      case 'game': {
        const g = catalogue.find((item) => item.id === route.gameId);
        return {
          icon: <Gamepad2 size={15} />,
          title: g?.name || `Game #${route.gameId}`,
          desc: g?.console,
        };
      }
      case 'staff': {
        const titles: Record<typeof route.tool, string> = {
          'staff-chat': t('staff.chat'),
          tickets: t('staff.tickets'),
          alerts: t('staff.alerts'),
          logs: t('staff.logs'),
          moderation: t('staff.moderation'),
          roles: t('staff.roles'),
        };
        return {
          icon: route.tool === 'staff-chat' ? <Hash size={15} /> : <Shield size={15} />,
          title: titles[route.tool],
        };
      }
    }
  }, [catalogue, channels, dmConversations, friends, groups, route, t]);

  const isElectron = platformBridge.isElectron();
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 980 : false,
  );
  const [narrowMembersOpen, setNarrowMembersOpen] = useState(false);

  useEffect(() => {
    const onResize = () => {
      const narrow = window.innerWidth < 980;
      setIsNarrow(narrow);
      if (!narrow) setNarrowMembersOpen(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Mobile deep links (openpak://friends, openpak://saves, openpak://titles/29, etc.)
  useEffect(() => {
    return platformBridge.onDeepLink((rawUrl) => {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'openpak:') return;
        const host = parsed.hostname.toLowerCase();
        const segs = parsed.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
        const seg = segs[0] || '';
        setMobileDrawerOpen(false);
        switch (host) {
          case 'friends':
          case 'invitations':
            setRoute(host === 'invitations' ? {kind:'friends',tab:'invitations'} : { kind: 'friends' });
            break;
          case 'saves':
            setRoute({ kind: 'saves' });
            break;
          case 'guides':
            setRoute({ kind: 'guides', slug: seg || undefined });
            break;
          case 'events':
          case 'splatfest':
            setRoute({ kind: 'events', id: host === 'splatfest' ? 'splatfest' : decodeURIComponent(seg) || undefined });
            break;
          case 'profile':
            if (prefs.companion) setRoute({kind:'companion',page:'account'});
            else setPreferencesOpen(true);
            break;
          case 'channel': {
            const chan = decodeURIComponent(seg);
            if (chan) {
              setRoute({ kind: 'channel', channel: chan });
            } else {
              setRoute({ kind: 'updates' });
            }
            break;
          }
          case 'dm': {
            const peer = decodeURIComponent(seg);
            setRoute({ kind: 'dms', peer: peer || undefined });
            break;
          }
          case 'post': {
            if (segs.length >= 2) {
              const chan = decodeURIComponent(segs[0]);
              const postId = Number.parseInt(segs[1], 10);
              setRoute({
                kind: 'channel',
                channel: chan || 'updates',
                ...(Number.isFinite(postId) && postId > 0 ? { postId } : {}),
              });
            } else {
              const postId = Number.parseInt(seg, 10);
              setRoute({
                kind: 'channel',
                channel: 'updates',
                ...(Number.isFinite(postId) && postId > 0 ? { postId } : {}),
              });
            }
            break;
          }
          case 'titles': {
            const id = Number.parseInt(seg, 10);
            if (prefs.companion) {
              setRoute({kind:'companion', page:'titles', gameId: id > 0 ? id : undefined});
            } else if (Number.isFinite(id) && id > 0) {
              setRoute({ kind: 'game', gameId: id });
            } else {
              setRoute({ kind: 'reports' });
            }
            break;
          }
          case 'home':
            setRoute(prefs.companion ? {kind:'companion',page:'home'} : {kind:'updates'});
            break;
          default:
            setRoute({ kind: 'updates' });
            break;
        }
      } catch {
        // ignore malformed deep link
      }
    });
  }, [prefs.companion, setMobileDrawerOpen, setPreferencesOpen, setRoute]);

  // ── Phone layout (Discord-style) ──────────────────────────────────────────
  // Root screens show the bottom tab bar: Home (server rail + channel list),
  // Messages (DM list), Notifications (mentions) and You. Anything opened from
  // them is a full-screen "detail" view with a back button and no tab bar.
  const [isPhone, setIsPhone] = useState(() => (typeof window !== 'undefined' ? window.innerWidth <= 680 : false));
  const [youOpen, setYouOpen] = useState(false);
  const isTouch =
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(hover: none), (pointer: coarse)').matches);
  const { sheet, closeSheet } = useMessageLongPress(isTouch);

  useEffect(() => {
    const onResize = () => setIsPhone(window.innerWidth <= 680);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Phones start on the channel list, like Discord.
  useEffect(() => {
    if (!companion && typeof window !== 'undefined' && window.innerWidth <= 680) setMobileDrawerOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mobileMode: 'home' | 'messages' | 'notifications' | 'you' | 'detail' = youOpen
    ? 'you'
    : mobileDrawerOpen
      ? 'home'
      : route.kind === 'dms'
        ? 'messages'
        : route.kind === 'mentions'
          ? 'notifications'
          : 'detail';
  const mobileTab: MobileTab | null =
    mobileMode === 'detail' ? (route.kind === 'friends' ? 'messages' : 'home') : mobileMode;
  const hasMembers =
    route.kind === 'channel' || route.kind === 'game' || (route.kind === 'staff' && route.tool === 'staff-chat');

  const selectMobileTab = (tab: MobileTab) => {
    setNarrowMembersOpen(false);
    if (tab === 'you') {
      setMobileDrawerOpen(false);
      setYouOpen(true);
      return;
    }
    setYouOpen(false);
    if (tab === 'home') {
      setMobileDrawerOpen(true);
      return;
    }
    setMobileDrawerOpen(false);
    setRoute({ kind: tab === 'messages' ? 'dms' : 'mentions' });
  };

  // Back from a detail view: Friends returns to Messages, everything else to the channel list.
  const mobileBack = () => {
    setNarrowMembersOpen(false);
    if (route.kind === 'friends') setRoute({ kind: 'dms' });
    else setMobileDrawerOpen(true);
  };

  // Phone top bar menu button: opens the channel list, or closes it to go back to
  // the current page. From the You screen it always opens the list.
  const toggleMobileMenu = () => {
    setNarrowMembersOpen(false);
    if (youOpen) {
      setYouOpen(false);
      setMobileDrawerOpen(true);
      return;
    }
    setMobileDrawerOpen(!mobileDrawerOpen);
  };

  // Android hardware back button closes overlays/drawers/sub-views before minimizing
  useEffect(() => {
    return platformBridge.onAndroidBack(() => {
      if (sheet) {
        closeSheet();
        return true;
      }
      if (preferencesOpen) {
        setPreferencesOpen(false);
        return true;
      }
      if (quickSwitcherOpen) {
        setQuickSwitcherOpen(false);
        return true;
      }
      if (cataloguePickerMode) {
        setCataloguePickerMode(null);
        return true;
      }
      if (narrowMembersOpen) {
        setNarrowMembersOpen(false);
        return true;
      }
      if (companion) {
        if (route.kind === 'companion' && route.page === 'home') return false;
        if (mobileCompanion() && route.kind === 'dms') {
          const close = document.querySelector<HTMLButtonElement>('.msg-dm-shell.has-active .msg-conv-back-btn');
          if (close) { close.click(); return true; }
        }
        setRoute(companionBack(route));
        return true;
      }
      if (isPhone) {
        const dmBack = document.querySelector<HTMLButtonElement>('.msg-dm-shell.has-active .msg-conv-back-btn');
        if (dmBack) {
          dmBack.click();
          return true;
        }
        if (mobileMode === 'home') return false;
        if (mobileMode === 'detail') mobileBack();
        else selectMobileTab('home');
        return true;
      }
      if (mobileDrawerOpen) {
        setMobileDrawerOpen(false);
        return true;
      }
      if (route.kind === 'dms' && (route.peer || route.groupId)) {
        setRoute({ kind: 'dms' });
        return true;
      }
      if (route.kind !== 'friends') {
        setRoute({ kind: 'friends' });
        return true;
      }
      return false;
    });
  });

  // Opening Preferences from the mobile drawer should not leave the drawer behind the sheet.
  useEffect(() => {
    if (preferencesOpen) setMobileDrawerOpen(false);
  }, [preferencesOpen, setMobileDrawerOpen]);

  // Navigating anywhere closes the members sheet, the channel list and the You screen.
  const routeKey = JSON.stringify(route);
  const prevRouteKey = useRef(routeKey);
  const wasCompanion = useRef(companion);
  useEffect(() => {
    const returningToCommunity = wasCompanion.current && !companion && route.kind === 'updates';
    wasCompanion.current = companion;
    if (prevRouteKey.current === routeKey) return;
    prevRouteKey.current = routeKey;
    setNarrowMembersOpen(false);
    // Community starts at the channel list so the phone tab bar stays reachable.
    setMobileDrawerOpen(isPhone && returningToCommunity);
    setYouOpen(false);
  }, [routeKey, route.kind, companion, isPhone, setMobileDrawerOpen]);

  // Tapping the channel you are already in still closes the phone channel list.
  useEffect(() => {
    if (!isPhone || !mobileDrawerOpen) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target?.closest?.('.app-sidebar .app-nav-item') && !target.closest('.app-nav-remove')) {
        window.setTimeout(() => setMobileDrawerOpen(false), 0);
      }
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [isPhone, mobileDrawerOpen, setMobileDrawerOpen]);

  // Discord-style swipes: in a detail view swipe right to go back to the list and
  // swipe left for members; on the channel list swipe left to return to the chat.
  useEffect(() => {
    if (!isPhone || companion) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const onStart = (event: TouchEvent) => {
      tracking = false;
      if (event.touches.length !== 1 || sheet || preferencesOpen) return;
      const target = event.target as Element | null;
      // Leave horizontally scrolling strips (tabs, chips, carousels) alone.
      let el: Element | null = target;
      while (el && el !== document.body) {
        const style = window.getComputedStyle(el);
        if (/(auto|scroll)/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 2) return;
        el = el.parentElement;
      }
      if (target?.closest?.('input, textarea, select, .m-rail')) return;
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
    };
    const onEnd = (event: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = Math.abs(touch.clientY - startY);
      if (Math.abs(dx) < 70 || dy > Math.abs(dx) * 0.7) return;
      if (narrowMembersOpen) {
        if (dx > 0) setNarrowMembersOpen(false);
        return;
      }
      if (mobileMode === 'home') {
        if (dx < 0) setMobileDrawerOpen(false);
        return;
      }
      if (mobileMode === 'detail') {
        if (dx > 0) mobileBack();
        else if (hasMembers) setNarrowMembersOpen(true);
        return;
      }
      if (mobileMode === 'messages' && dx > 0) {
        document.querySelector<HTMLButtonElement>('.msg-dm-shell.has-active .msg-conv-back-btn')?.click();
      }
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
    };
  });

  const friendsPendingCount = incomingRequests.length;

  const showMembers = isNarrow ? narrowMembersOpen : prefs.membersOpen;
  const toggleMembers = () => {
    if (isNarrow) setNarrowMembersOpen((o) => !o);
    else updatePrefs({ membersOpen: !prefs.membersOpen });
  };

  const handleAnswerCall = async () => {
    if (!incomingRing) return;
    const code = incomingRing.code;
    clearIncomingRing();
    await voice.joinRoom(code, { answer: true });
    setRoute({ kind: 'voice' });
  };

  const handleDeclineCall = async () => {
    if (!incomingRing) return;
    const code = incomingRing.code;
    clearIncomingRing();
    await client.declineVoiceCall(code).catch(() => {});
  };

  const rootClass = [
    'app-root',
    prefs.navCollapsed ? 'is-nav-collapsed' : '',
    mobileDrawerOpen ? 'is-mobile-drawer-open' : '',
    isNarrow && narrowMembersOpen ? 'is-members-sheet-open' : '',
    companion ? 'is-companion' : '',
    isPhone ? `is-phone m-mode-${mobileMode} m-route-${route.kind}` : '',
    isPhone && mobileMode !== 'detail' ? 'is-m-root' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const showTitlebar = !mobileCompanion() && (isElectron || !isPhone);
  const isMacDesktop = isElectron && typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

  const header = (
    <header className="app-header">
      {isPhone && (
        <div className="app-header-nav">
          <button
            type="button"
            className={`icon-btn mobile-menu-btn${mobileMode === 'home' ? ' is-active' : ''}`}
            onClick={toggleMobileMenu}
            aria-label={mobileMode === 'home' ? ui("ui.Close navigation") : ui("ui.Open navigation")}
            aria-expanded={mobileMode === 'home'}
          >
            <Menu size={16} />
          </button>
        </div>
      )}
      <div className="app-header-main">
        {!isPhone && prefs.navCollapsed && (
          <button
            type="button"
            className="icon-btn desktop-nav-toggle"
            onClick={() => updatePrefs({ navCollapsed: false })}
            title={ui("ui.Expand navigation")}
            aria-label={ui("ui.Expand navigation")}
          >
            <PanelLeftOpen size={15} />
          </button>
        )}
        <div className="app-header-title-wrap">
          <span className="app-header-icon">{headerMeta.icon}</span>
          <h1 className="app-header-title">
            {isPhone && mobileMode === 'home'
              ? 'OpenPak'
              : isPhone && mobileMode === 'notifications'
                ? ui("ui.Notifications")
                : isPhone && mobileMode === 'you'
                  ? ui("ui.You")
                  : isPhone && mobileMode === 'messages' && route.kind === 'dms' && !route.peer && !route.groupId
                    ? ui("ui.Messages")
                    : headerMeta.title}
          </h1>
          {headerMeta.desc && <span className="app-header-desc">{headerMeta.desc}</span>}
        </div>

        <div className="app-header-actions">
          <ConnectionStatus />
          {!showTitlebar && (
            <button
              type="button"
              className={`icon-btn m-mentions-btn${route.kind === 'mentions' ? ' is-active' : ''}`}
              {...preloadOnIntent('mentions')}
              onClick={() => setRoute({ kind: 'mentions' })}
              onMouseUp={(e) => e.currentTarget.blur()}
              title={ui("ui.Mentions")}
              aria-label={ui("ui.Mentions")}
              style={{ position: 'relative' }}
            >
              <AtSign size={15} />
              {mentionUnreadTotal > 0 && (
                <span className="app-titlebar-badge">{mentionUnreadTotal > 99 ? '99+' : mentionUnreadTotal}</span>
              )}
            </button>
          )}

          <button
            type="button"
            className={`icon-btn${showMembers ? ' is-active' : ''}`}
            onClick={toggleMembers}
            onMouseUp={(e) => e.currentTarget.blur()}
            title={showMembers ? ui("ui.Hide members") : ui("ui.Show members")}
            aria-label={showMembers ? ui("ui.Hide members") : ui("ui.Show members")}
          >
            <Users size={15} />
          </button>
        </div>
      </div>
    </header>
  );

  return (
    <div className={`${rootClass}${showTitlebar ? ' has-titlebar' : ''}${isMacDesktop ? ' is-mac-desktop' : ''}`}>
      {showTitlebar && (
        <div className="app-titlebar">
          <div className="app-titlebar-start">
            <button type="button" className="app-titlebar-brand" onClick={() => setRoute(prefs.companion ? {kind:'companion',page:'home'} : { kind: 'updates' })}>
              <OpenPakMark size={15} />
              <span>OpenPak</span>
            </button>
          </div>
          <button
            type="button"
            className="app-titlebar-search"
            onClick={() => setQuickSwitcherOpen(true)}
            title={ui("ui.Quick switcher (Ctrl+K)")}
          >
            <Search size={13} />
            <span>{t('nav.jumpTo')}</span>
            <kbd className="app-kbd">{typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? '⌘K' : 'Ctrl+K'}</kbd>
          </button>
          <div className="app-titlebar-end">
            <button
              type="button"
              className={`icon-btn app-titlebar-btn${route.kind === 'mentions' ? ' is-active' : ''}`}
              {...preloadOnIntent('mentions')}
              onClick={() => setRoute({ kind: 'mentions' })}
              onMouseUp={(e) => e.currentTarget.blur()}
              title={ui("ui.Mentions")}
              aria-label={ui("ui.Mentions")}
            >
              <AtSign size={15} />
              {mentionUnreadTotal > 0 && (
                <span className="app-titlebar-badge">{mentionUnreadTotal > 99 ? '99+' : mentionUnreadTotal}</span>
              )}
            </button>
            {isElectron && (
              <div className="app-win-controls">
                <button
                  type="button"
                  className="app-win-btn"
                  onClick={() => void window.openpakDesktop?.windowMinimize()}
                  aria-label={ui("ui.Minimize window")}
                >
                  <Minus size={14} />
                </button>
                <button
                  type="button"
                  className="app-win-btn"
                  onClick={() => void window.openpakDesktop?.windowToggleMaximize()}
                  aria-label={ui("ui.Maximize window")}
                >
                  <Square size={12} />
                </button>
                <button
                  type="button"
                  className="app-win-btn is-close"
                  onClick={() => void window.openpakDesktop?.windowClose()}
                  aria-label={ui("ui.Close window")}
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {isPhone && !companion && header}
      {isPhone && route.kind !== 'voice' && <MobileCallControls />}

      {(() => {
        if (!updateState || updateState.installMode === 'play-store') return null;
        const { status, availableVersion, installMode, downloadProgress } = updateState;
        const actionable = status === 'staged' || status === 'available' || status === 'downloading';
        if (!actionable) return null;
        const bannerKey = `${availableVersion || 'web-reload'}:${status === 'staged' ? 'staged' : 'avail'}`;
        if (dismissedUpdateKey === bannerKey) return null;

        const verLabel = availableVersion ? `v${availableVersion}` : 'a new version';
        const needsVoiceExit = Boolean(voice.room) && (status === 'staged' || installMode === 'web-reload');
        const primaryLabel =
          status === 'staged'
            ? installMode === 'web-reload'
              ? t('prefs.reloadUpdate')
              : installMode === 'android-apk'
                ? t('prefs.installUpdate')
                : t('prefs.restartInstall')
            : installMode === 'web-reload'
              ? t('prefs.reloadUpdate')
              : `${t('prefs.downloadUpdate')} (${verLabel})`;

        const handlePrimary = () => {
          if (status === 'staged' || installMode === 'ios-manual' || installMode === 'external' || installMode === 'web-reload') {
            void platformBridge.installStagedUpdate();
          } else {
            void platformBridge.downloadUpdate();
          }
        };

        return (
          <div className="call-ring-banner" role="status" aria-label={ui("ui.App update available")} style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              {status === 'downloading' ? (
                <RefreshCw size={15} className="gm-spin" style={{ color: 'var(--teal)', flexShrink: 0 }} />
              ) : (
                <Download size={15} style={{ color: 'var(--teal)', flexShrink: 0 }} />
              )}
              <span style={{ fontWeight: 550, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {status === 'downloading'
                  ? availableVersion
                    ? t('update.downloading', { version: availableVersion, percent: typeof downloadProgress === 'number' ? downloadProgress : 0 })
                    : `Downloading OpenPak ${verLabel}…`
                  : status === 'staged'
                    ? needsVoiceExit
                      ? `Update ${verLabel} ready — leave your voice call to apply`
                      : installMode === 'web-reload'
                        ? t('update.webReady')
                        : availableVersion
                          ? t('update.ready', { version: availableVersion })
                          : `OpenPak ${verLabel} is ready to install`
                    : availableVersion
                      ? t('update.available', { version: availableVersion })
                      : `OpenPak ${verLabel} is available`}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {status !== 'downloading' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={needsVoiceExit}
                  onClick={handlePrimary}
                >
                  {primaryLabel}
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                aria-label={ui("ui.Dismiss update notice")}
                title={t('update.dismiss')}
                onClick={() => setDismissedUpdateKey(bannerKey)}
              >
                <X size={13} />
              </button>
            </div>
          </div>
        );
      })()}

      {previewTheme && (
        <div className="call-ring-banner" role="status" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <Gift size={15} style={{ color: 'var(--teal)', flexShrink: 0 }} />
            <span style={{ fontWeight: 550 }}>{ui("ui.Previewing theme:")} {previewTheme.name}</span>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setPreviewTheme(null)}>
            <X size={13} />
            {ui("ui.Stop preview")}
          </button>
        </div>
      )}

      {incomingRing && (
        <div className="call-ring-banner" role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <PhoneIncoming size={16} style={{ color: 'var(--teal)', flexShrink: 0 }} />
            <span style={{ fontWeight: 550 }}>{ui("ui.Incoming voice call")}</span>
            <span className="badge">{incomingRing.code}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAnswerCall()}>
              <PhoneIncoming size={13} />
              {ui("ui.Answer")}
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleDeclineCall()}>
              <PhoneOff size={13} />
              {ui("ui.Decline")}
            </button>
          </div>
        </div>
      )}

      <div className="app-body">
        <div
          className="drawer-scrim"
          role="presentation"
          onClick={() => {
            setMobileDrawerOpen(false);
            setNarrowMembersOpen(false);
          }}
        />
        {companion ? (
          <CompanionShell>{children}</CompanionShell>
        ) : isPhone ? (
          <>
            {mobileMode === 'home' && <MobileRail onShowMessages={() => selectMobileTab('messages')} />}
            <Sidebar />
            <main className="app-content">{children}</main>
            {youOpen && <MobileYouScreen onClose={() => setYouOpen(false)} />}
            {showMembers && <MembersSidebar />}
          </>
        ) : (
          <>
            <MobileRail onShowMessages={() => setRoute({ kind: 'dms' })} showBottomUser={prefs.navCollapsed} />
            <Sidebar />
            <div className="app-main">
              {header}
              <div className="app-main-body">
                <main className="app-content">{children}</main>
                {showMembers && <MembersSidebar />}
              </div>
            </div>
          </>
        )}
      </div>

      {isPhone && !companion && <MobileTabBar active={mobileTab} onSelect={selectMobileTab} />}
      {sheet && <MessageActionSheet sheet={sheet} onClose={closeSheet} />}

      {platformBridge.isMobile() && <MobileIntegration key={account?.account_id} setYouOpen={setYouOpen} />}
      <ProfilePopover />
      {!mobileCompanion() && <><QuickSwitcher /><CataloguePicker /></>}
      {preferencesOpen && <PreferencesModal key={account?.account_id} />}
      {mentionAlert && (() => {
        const dest = resolveMentionDestination(mentionAlert, catalogue, isStaff);
        const gameIndex = buildGameMentionIndex(catalogue);
        const targetBadge = formatMentionTargetLabel(mentionAlert.target, gameIndex);
        const cleanAuthor = mentionAlert.author.startsWith('@')
          ? mentionAlert.author
          : `@${mentionAlert.author}`;
        const isPakka = isPakkaAuthor(undefined, cleanAuthor, mentionAlert.official);
        return (
          <div className="app-mention-toast" role="status" aria-live="polite" aria-label={ui("ui.New mention")}>
            <div className="app-mention-toast-head">
              <AtSign size={14} style={{ color: 'var(--teal)', flexShrink: 0 }} />
              <strong className="truncate">{cleanAuthor}</strong>
              {isPakka && <PakkaBadge />}
              {targetBadge && (
                <span className={`msg-mention-target-badge${targetBadge.isEveryone ? ' is-everyone' : ''}`}>
                  {targetBadge.text}
                </span>
              )}
              <span style={{ color: 'var(--text-faint)', marginLeft: 'auto', fontSize: 11 }}>
                {dest.label}
              </span>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 20, height: 20 }}
                aria-label={ui("ui.Dismiss alert")}
                onClick={dismissMentionAlert}
              >
                <X size={12} />
              </button>
            </div>
            <div className="app-mention-toast-preview">
              {mentionAlert.spoiler
                ? ui("ui.Spoiler content — open Mentions to reveal")
                : mentionAlert.preview || ui("ui.New mention")}
            </div>
            <div className="app-mention-toast-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const postId = mentionAlert.post;
                  dismissMentionAlert();
                  setRoute(dest.route);
                  void client
                    .markMentionsRead([postId])
                    .then(() => refreshMentions())
                    .catch(() => {});
                }}
              >
                {ui("ui.Open")} {dest.label}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  dismissMentionAlert();
                  setRoute({ kind: 'mentions' });
                }}
              >
                {ui("ui.Inbox")}
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
