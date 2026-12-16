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
import { OpenPakMark, PLATFORM_CATALOGUE } from './BrandIcons';
import { Sidebar } from './Sidebar';
import { MembersSidebar } from './MembersSidebar';
import { ProfilePopover } from './ProfilePopover';
import { QuickSwitcher } from './QuickSwitcher';
import { CataloguePicker } from './CataloguePicker';
import { PreferencesModal } from './PreferencesModal';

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
    dmConversations,
    groups,
    members,
    mentionUnreadTotal,
    mobileDrawerOpen,
    setMobileDrawerOpen,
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
              title={showMembers ? 'Hide members' : 'Show members'}
              aria-label={showMembers ? 'Hide members' : 'Show members'}
            >
              <Users size={15} />
            </button>
          </div>
        </div>

        {showMembers && !isNarrow && (
          <div className="app-header-members-cap">
            <span>{t('header.members')}</span>
            <span className="app-nav-badge is-neutral">{members.length}</span>
          </div>
        )}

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

      <ProfilePopover />
      <QuickSwitcher />
      <CataloguePicker />
      <PreferencesModal />
    </div>
  );
}
