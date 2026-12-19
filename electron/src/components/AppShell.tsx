import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  AtSign,
  Bell,
  Bug,
  Calendar,
  Cloud,
  FileWarning,
  Gamepad2,
  Gift,
  Hash,
  Headphones,
  LifeBuoy,
  Lightbulb,
  Lock,
  Menu,
  MessageSquare,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneIncoming,
  PhoneOff,
  PlayCircle,
  Radar,
  ScrollText,
  Shield,
  Square,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useVoice } from '../state/VoiceContext';
import { platformBridge } from '../platform/bridge';
import { isPakkaAuthor, OpenPakMark, PLATFORM_CATALOGUE, PakkaBadge } from './BrandIcons';
import { Sidebar } from './Sidebar';
import { MembersSidebar } from './MembersSidebar';
import { ProfilePopover } from './ProfilePopover';
import { QuickSwitcher } from './QuickSwitcher';
import { CataloguePicker } from './CataloguePicker';
import { PreferencesModal } from './PreferencesModal';
import {
  buildGameMentionIndex,
  formatMentionTargetLabel,
  resolveMentionDestination,
} from '../utils/mentions';

export function AppShell({ children }: { children: ReactNode }) {
  const {
    client,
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
  } = useApp();
  const voice = useVoice();

  const headerMeta = useMemo<{ icon: ReactNode; title: string; desc?: string }>(() => {
    switch (route.kind) {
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
        const plat = PLATFORM_CATALOGUE.find((p) => p.slug === route.channel);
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
        return {
          icon: ch?.private && route.channel !== 'development' ? <Lock size={14} /> : <Hash size={15} />,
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
    typeof window !== 'undefined' ? window.innerWidth < 920 : false,
  );
  const [narrowMembersOpen, setNarrowMembersOpen] = useState(false);

  useEffect(() => {
    const onResize = () => {
      const narrow = window.innerWidth < 920;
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
            setRoute({ kind: 'friends' });
            break;
          case 'saves':
            setRoute({ kind: 'saves' });
            break;
          case 'guides':
            setRoute({ kind: 'guides', slug: seg || undefined });
            break;
          case 'profile':
            setPreferencesOpen(true);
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
            if (Number.isFinite(id) && id > 0) {
              setRoute({ kind: 'game', gameId: id });
            } else {
              setRoute({ kind: 'reports' });
            }
            break;
          }
          case 'home':
          default:
            setRoute({ kind: 'updates' });
            break;
        }
      } catch {
        // ignore malformed deep link
      }
    });
  }, [setMobileDrawerOpen, setPreferencesOpen, setRoute]);

  // Android hardware back button closes overlays/drawers/sub-views before minimizing
  useEffect(() => {
    return platformBridge.onAndroidBack(() => {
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
  }, [
    cataloguePickerMode,
    mobileDrawerOpen,
    narrowMembersOpen,
    preferencesOpen,
    quickSwitcherOpen,
    route,
    setCataloguePickerMode,
    setMobileDrawerOpen,
    setPreferencesOpen,
    setQuickSwitcherOpen,
    setRoute,
  ]);

  // Opening Preferences from the mobile drawer should not leave the drawer behind the sheet.
  useEffect(() => {
    if (preferencesOpen) setMobileDrawerOpen(false);
  }, [preferencesOpen, setMobileDrawerOpen]);

  // Navigating anywhere closes the narrow-layout members sheet and the mobile drawer.
  const routeKey = JSON.stringify(route);
  useEffect(() => {
    setNarrowMembersOpen(false);
    setMobileDrawerOpen(false);
  }, [routeKey, setMobileDrawerOpen]);

  // Touch devices have no hover: tap a message to reveal its action bar, tap elsewhere to hide it.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia?.('(hover: none), (pointer: coarse)').matches) {
      return;
    }
    const clear = (except?: Element | null) => {
      document.querySelectorAll('.msg-row.is-touch-active').forEach((el) => {
        if (el !== except) el.classList.remove('is-touch-active');
      });
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest) return;
      const row = target.closest('.msg-row');
      if (!row) {
        clear();
        return;
      }
      // Buttons, links, inputs and the action bar itself keep their own behaviour.
      if (target.closest('button, a, input, textarea, select, label, [role="button"], .msg-actions')) return;
      if (window.getSelection?.()?.toString()) return;
      clear(row);
      row.classList.toggle('is-touch-active');
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // Swipe from the left edge to open the mobile drawer, swipe left to close it.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const onStart = (event: TouchEvent) => {
      if (window.innerWidth > 680 || event.touches.length !== 1) return;
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = mobileDrawerOpen || startX <= 24;
    };
    const onEnd = (event: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = Math.abs(touch.clientY - startY);
      if (dy > Math.abs(dx)) return;
      if (!mobileDrawerOpen && dx > 60) setMobileDrawerOpen(true);
      else if (mobileDrawerOpen && dx < -60) setMobileDrawerOpen(false);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
    };
  }, [mobileDrawerOpen, setMobileDrawerOpen]);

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
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rootClass}>
      <header className="app-header">
        <div className="app-header-nav">
          <button
            type="button"
            className="icon-btn mobile-menu-btn"
            onClick={() => setMobileDrawerOpen(!mobileDrawerOpen)}
            aria-label={mobileDrawerOpen ? 'Close navigation' : 'Open navigation'}
          >
            <Menu size={16} />
          </button>

          {!prefs.navCollapsed && (
            <button
              type="button"
              className="app-brand-btn"
              onClick={() => setRoute({ kind: 'updates' })}
              style={{ flex: 1 }}
            >
              <OpenPakMark size={19} />
              <span className="app-brand-wordmark">OpenPak</span>
            </button>
          )}

          <button
            type="button"
            className="icon-btn desktop-nav-toggle"
            onClick={() => updatePrefs({ navCollapsed: !prefs.navCollapsed })}
            title={prefs.navCollapsed ? 'Expand navigation' : 'Collapse navigation'}
            aria-label={prefs.navCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {prefs.navCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <div className="app-header-main">
          <div className="app-header-title-wrap">
            <span className="app-header-icon">{headerMeta.icon}</span>
            <h1 className="app-header-title">{headerMeta.title}</h1>
            {headerMeta.desc && <span className="app-header-desc">{headerMeta.desc}</span>}
          </div>

          <div className="app-header-actions">
            <button
              type="button"
              className={`icon-btn${route.kind === 'mentions' ? ' is-active' : ''}`}
              onClick={() => setRoute({ kind: 'mentions' })}
              onMouseUp={(e) => e.currentTarget.blur()}
              title="Mentions"
              aria-label="Mentions"
              style={{ position: 'relative' }}
            >
              <AtSign size={15} />
              {mentionUnreadTotal > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: 1,
                    right: 1,
                    minWidth: 14,
                    height: 14,
                    padding: '0 3px',
                    borderRadius: 999,
                    background: 'var(--teal)',
                    color: 'var(--teal-on)',
                    fontSize: 9.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1,
                  }}
                >
                  {mentionUnreadTotal > 99 ? '99+' : mentionUnreadTotal}
                </span>
              )}
            </button>

            <button
              type="button"
              className={`icon-btn${showMembers ? ' is-active' : ''}`}
              onClick={toggleMembers}
              onMouseUp={(e) => e.currentTarget.blur()}
              title={showMembers ? 'Hide members' : 'Show members'}
              aria-label={showMembers ? 'Hide members' : 'Show members'}
            >
              <Users size={15} />
            </button>
          </div>
        </div>

        {isElectron && (
          <div className="app-win-controls">
            <button
              type="button"
              className="app-win-btn"
              onClick={() => void window.openpakDesktop?.windowMinimize()}
              aria-label="Minimize window"
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="app-win-btn"
              onClick={() => void window.openpakDesktop?.windowToggleMaximize()}
              aria-label="Maximize window"
            >
              <Square size={12} />
            </button>
            <button
              type="button"
              className="app-win-btn is-close"
              onClick={() => void window.openpakDesktop?.windowClose()}
              aria-label="Close window"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </header>

      {previewTheme && (
        <div className="call-ring-banner" role="status" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <Gift size={15} style={{ color: 'var(--teal)', flexShrink: 0 }} />
            <span style={{ fontWeight: 550 }}>Previewing theme: {previewTheme.name}</span>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setPreviewTheme(null)}>
            <X size={13} />
            Stop preview
          </button>
        </div>
      )}

      {incomingRing && (
        <div className="call-ring-banner" role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <PhoneIncoming size={16} style={{ color: 'var(--teal)', flexShrink: 0 }} />
            <span style={{ fontWeight: 550 }}>Incoming voice call</span>
            <span className="badge">{incomingRing.code}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAnswerCall()}>
              <PhoneIncoming size={13} />
              Answer
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleDeclineCall()}>
              <PhoneOff size={13} />
              Decline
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
        <Sidebar />
        <main className="app-content">{children}</main>
        {showMembers && <MembersSidebar />}
      </div>

      <nav className="app-mobile-tabbar" aria-label="Primary mobile navigation">
        <button
          type="button"
          className={`app-mobile-tab${route.kind === 'friends' && !mobileDrawerOpen ? ' is-active' : ''}`}
          onClick={() => {
            void platformBridge.hapticTap();
            setMobileDrawerOpen(false);
            setRoute({ kind: 'friends' });
          }}
        >
          <span className="app-mobile-tab-icon">
            <Users size={18} />
            {friendsPendingCount > 0 && (
              <span className="app-mobile-tab-badge">{friendsPendingCount > 99 ? '99+' : friendsPendingCount}</span>
            )}
          </span>
          <span className="app-mobile-tab-label">{t('nav.friends')}</span>
        </button>

        <button
          type="button"
          className={`app-mobile-tab${route.kind === 'dms' && !mobileDrawerOpen ? ' is-active' : ''}`}
          onClick={() => {
            void platformBridge.hapticTap();
            setMobileDrawerOpen(false);
            setRoute({ kind: 'dms' });
          }}
        >
          <span className="app-mobile-tab-icon">
            <MessageSquare size={18} />
            {dmUnreadTotal > 0 && (
              <span className="app-mobile-tab-badge">{dmUnreadTotal > 99 ? '99+' : dmUnreadTotal}</span>
            )}
          </span>
          <span className="app-mobile-tab-label">{t('nav.dms')}</span>
        </button>

        <button
          type="button"
          className={`app-mobile-tab${route.kind === 'find-players' && !mobileDrawerOpen ? ' is-active' : ''}`}
          onClick={() => {
            void platformBridge.hapticTap();
            setMobileDrawerOpen(false);
            setRoute({ kind: 'find-players' });
          }}
        >
          <span className="app-mobile-tab-icon">
            <Radar size={18} />
          </span>
          <span className="app-mobile-tab-label">{t('nav.lobbies')}</span>
        </button>

        <button
          type="button"
          className={`app-mobile-tab${route.kind === 'saves' && !mobileDrawerOpen ? ' is-active' : ''}`}
          onClick={() => {
            void platformBridge.hapticTap();
            setMobileDrawerOpen(false);
            setRoute({ kind: 'saves' });
          }}
        >
          <span className="app-mobile-tab-icon">
            <Cloud size={18} />
          </span>
          <span className="app-mobile-tab-label">{t('nav.saves')}</span>
        </button>

        <button
          type="button"
          className={`app-mobile-tab${mobileDrawerOpen ? ' is-active' : ''}`}
          onClick={() => {
            void platformBridge.hapticTap();
            setMobileDrawerOpen(!mobileDrawerOpen);
          }}
          aria-expanded={mobileDrawerOpen}
        >
          <span className="app-mobile-tab-icon">
            <Menu size={18} />
          </span>
          <span className="app-mobile-tab-label">{t('nav.more') || 'Menu'}</span>
        </button>
      </nav>

      <ProfilePopover />
      <QuickSwitcher />
      <CataloguePicker />
      <PreferencesModal />
      {mentionAlert && (() => {
        const dest = resolveMentionDestination(mentionAlert, catalogue, isStaff);
        const gameIndex = buildGameMentionIndex(catalogue);
        const targetBadge = formatMentionTargetLabel(mentionAlert.target, gameIndex);
        const cleanAuthor = mentionAlert.author.startsWith('@')
          ? mentionAlert.author
          : `@${mentionAlert.author}`;
        const isPakka = isPakkaAuthor(undefined, cleanAuthor, mentionAlert.official);
        return (
          <div className="app-mention-toast" role="status" aria-live="polite" aria-label="New mention">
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
                aria-label="Dismiss alert"
                onClick={dismissMentionAlert}
              >
                <X size={12} />
              </button>
            </div>
            <div className="app-mention-toast-preview">
              {mentionAlert.spoiler
                ? 'Spoiler content — open Mentions to reveal'
                : mentionAlert.preview || 'New mention'}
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
                Open {dest.label}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  dismissMentionAlert();
                  setRoute({ kind: 'mentions' });
                }}
              >
                Inbox
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
