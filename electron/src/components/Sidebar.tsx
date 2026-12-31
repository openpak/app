import { useInterfaceText } from '../i18n/interfaceText';
import { embeddedStaff, openStaff } from '../state/staffHandoff';
import { preloadOnIntent } from '../utils/prefetch';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PartyPopper,
  Activity,
  AlertTriangle,
  Bell,
  BellOff,
  Bug,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Cloud,
  Copy,
  Eye,
  Gamepad2,
  Gift,
  Globe,
  Hash,
  Headphones,
  HeadphoneOff,
  HelpCircle,
  LifeBuoy,
  Lightbulb,
  Link2,
  Lock,
  LogOut,
  Mic,
  MicOff,
  Palette,
  PanelLeftClose,
  PhoneOff,
  Pin,
  PlayCircle,
  Plus,
  Radar,
  ScrollText,
  Search,
  Settings,
  Shield,
  Ticket,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useVoice } from '../state/VoiceContext';
import type { PresenceMode } from '../api/types';
import { platformBridge } from '../platform/bridge';
import { GameArt, UserAvatar } from './BrandIcons';
import { useContextMenu, type ContextMenuItem } from './ContextMenu';
import { isCommunityChannel, isHelpChannel, normalizePlatformSlug, resolveGlobalChannelName, resolvePlatformInfo } from '../utils/channels';

const PRESENCE_OPTIONS: Array<{ mode: PresenceMode; label: string; dotClass: string }> = [
  { mode: 'online', label: 'Online', dotClass: 'is-online' },
  { mode: 'away', label: 'Away', dotClass: 'is-away' },
  { mode: 'dnd', label: 'Do not disturb', dotClass: 'is-dnd' },
  { mode: 'invisible', label: 'Invisible', dotClass: 'is-invisible' },
];

function unreadCountOf(ch?: { unread?: boolean; unread_count?: number; muted?: boolean }): number {
  if (!ch || ch.muted) return 0;
  if (typeof ch.unread_count === 'number' && ch.unread_count > 0) return ch.unread_count;
  return ch.unread ? 1 : 0;
}

function formatUnreadBadge(count: number): string {
  return count > 99 ? '99+' : String(count);
}

const STAFF_ITEMS: Array<{
  tool: 'staff-chat' | 'tickets' | 'alerts' | 'logs' | 'moderation' | 'roles';
  labelKey: 'staff.chat' | 'staff.tickets' | 'staff.alerts' | 'staff.logs' | 'staff.moderation' | 'staff.roles';
  channelKey?: string;
}> = [
  { tool: 'staff-chat', labelKey: 'staff.chat', channelKey: 'staff' },
  { tool: 'tickets', labelKey: 'staff.tickets', channelKey: 'tickets' },
  { tool: 'alerts', labelKey: 'staff.alerts', channelKey: 'alerts' },
  { tool: 'logs', labelKey: 'staff.logs', channelKey: 'logs' },
  { tool: 'moderation', labelKey: 'staff.moderation', channelKey: 'moderation' },
  { tool: 'roles', labelKey: 'staff.roles' },
];

export function Sidebar() {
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
    gameUnreads,
    catalogue,
    incomingRequests,
    invitations,
    rewardsReadyCount,
    activeRoomCount,
    isStaff,
    equippedTheme,
    ownedThemes,
    switchingTheme,
    selectShopTheme,
    serviceAlertCount,
    staffLogsUnreadCount,
    staffOpenTicketsCount,
    presenceMode,
    effectiveStatus,
    isIdle,
    gameAudience,
    setPresence,
    setQuickSwitcherOpen,
    setCataloguePickerMode,
    setPreferencesOpen,
    openPreferences,
    refreshCommunity,
    clearChannelUnread,
    markAllRead,
    toggleSubscribedGame,
    toggleSubscribedPlatform,
    togglePinnedRailGame,
    togglePinnedRailPlatform,
    toggleSubscribedChannel,
    signOut,
  } = useApp();
  const voice = useVoice();
  const contextMenu = useContextMenu();

  const [presenceMenuOpen, setPresenceMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const presenceRef = useRef<HTMLDivElement | null>(null);
  const themeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!presenceMenuOpen && !themeMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (presenceMenuOpen && presenceRef.current && !presenceRef.current.contains(target)) {
        setPresenceMenuOpen(false);
      }
      if (themeMenuOpen && themeRef.current && !themeRef.current.contains(target)) {
        setThemeMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresenceMenuOpen(false);
        setThemeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [presenceMenuOpen, themeMenuOpen]);

  const updatesUnreadCount = useMemo(
    () => unreadCountOf(channels.find((c) => c.name === 'updates')),
    [channels],
  );

  const mainUnreadTotal = updatesUnreadCount;

  const globalChannelName = useMemo(() => resolveGlobalChannelName(channels), [channels]);

  const communityChannels = useMemo(() => {
    const allCommunity = channels.filter(isCommunityChannel);
    const subscribedSet = new Set(
      (prefs.subscribedChannels ?? []).map((s) => s.trim().toLowerCase()),
    );
    return allCommunity
      .filter((c) => {
        const lower = c.name.toLowerCase();
        if (globalChannelName && lower === globalChannelName.toLowerCase()) return true;
        return subscribedSet.has(lower);
      })
      .sort((a, b) => {
        if (globalChannelName && a.name.toLowerCase() === globalChannelName.toLowerCase()) return -1;
        if (globalChannelName && b.name.toLowerCase() === globalChannelName.toLowerCase()) return 1;
        return a.name.localeCompare(b.name);
      });
  }, [channels, globalChannelName, prefs.subscribedChannels]);

  const pinnedRailGameSet = useMemo(
    () => new Set(prefs.pinnedRailGames ?? []),
    [prefs.pinnedRailGames],
  );
  const pinnedRailPlatformSet = useMemo(
    () =>
      new Set(
        (prefs.pinnedRailPlatforms ?? []).map((raw) =>
          raw === 'wiiu' ? 'wii-u' : raw === 'xbox360' ? 'xbox-360' : raw,
        ),
      ),
    [prefs.pinnedRailPlatforms],
  );

  const subscribedGamesList = useMemo(() => {
    const byId = new Map(catalogue.filter((g) => Boolean(g.verse_url)).map((g) => [g.id, g]));
    return prefs.subscribedGames
      .filter((id) => !pinnedRailGameSet.has(id))
      .map((id) => byId.get(id))
      .filter((g): g is NonNullable<typeof g> => Boolean(g));
  }, [catalogue, pinnedRailGameSet, prefs.subscribedGames]);

  const pinnedGamesCount = useMemo(
    () => prefs.subscribedGames.filter((id) => pinnedRailGameSet.has(id)).length,
    [pinnedRailGameSet, prefs.subscribedGames],
  );

  const subscribedPlatformsList = useMemo(() => {
    const chByName = new Map(channels.map((c) => [normalizePlatformSlug(c.name), c]));
    return prefs.subscribedPlatforms
      .map(normalizePlatformSlug)
      .filter(
        (slug, idx, arr) =>
          arr.indexOf(slug) === idx &&
          !pinnedRailPlatformSet.has(slug) &&
          (chByName.size === 0 || chByName.has(slug)),
      )
      .map((slug) => {
        const channel = chByName.get(slug);
        return {
          slug,
          info: resolvePlatformInfo(slug, channel),
          channel,
        };
      });
  }, [channels, pinnedRailPlatformSet, prefs.subscribedPlatforms]);

  const pinnedPlatformsCount = useMemo(
    () =>
      prefs.subscribedPlatforms
        .map((raw) => (raw === 'wiiu' ? 'wii-u' : raw === 'xbox360' ? 'xbox-360' : raw))
        .filter((slug, idx, arr) => arr.indexOf(slug) === idx && pinnedRailPlatformSet.has(slug)).length,
    [pinnedRailPlatformSet, prefs.subscribedPlatforms],
  );

  const troubleshootingChannels = useMemo(
    () =>
      channels
        .filter((c) => isHelpChannel(c.name, c.category))
        .sort((a, b) => {
          if (a.name.toLowerCase() === 'help') return -1;
          if (b.name.toLowerCase() === 'help') return 1;
          return a.name.localeCompare(b.name);
        }),
    [channels],
  );

  const developmentChannels = useMemo(() => {
    const order: Record<string, number> = { development: 0, suggestions: 1, bugs: 2 };
    return channels
      .filter(
        (c) =>
          c.category === 'development' ||
          ['development', 'bugs', 'suggestions'].includes(c.name.toLowerCase()),
      )
      .sort((a, b) => {
        const oa = order[a.name.toLowerCase()] ?? 10;
        const ob = order[b.name.toLowerCase()] ?? 10;
        return oa !== ob ? oa - ob : a.name.localeCompare(b.name);
      });
  }, [channels]);

  const staffChannelMap = useMemo(() => {
    const map = new Map<string, (typeof channels)[number]>();
    for (const c of channels) {
      if (c.category === 'staff') map.set(c.name, c);
    }
    return map;
  }, [channels]);

  const communityUnreadTotal = useMemo(
    () => communityChannels.reduce((sum, c) => sum + unreadCountOf(c), 0),
    [communityChannels],
  );

  const gamesUnreadTotal = useMemo(
    () => subscribedGamesList.reduce((sum, g) => sum + (gameUnreads[g.id] ?? 0), 0),
    [subscribedGamesList, gameUnreads],
  );

  const platformsUnreadTotal = useMemo(
    () => subscribedPlatformsList.reduce((sum, p) => sum + unreadCountOf(p.channel), 0),
    [subscribedPlatformsList],
  );

  const troubleshootingUnreadTotal = useMemo(
    () => troubleshootingChannels.reduce((sum, c) => sum + unreadCountOf(c), 0),
    [troubleshootingChannels],
  );

  const developmentUnreadTotal = useMemo(
    () => developmentChannels.reduce((sum, c) => sum + unreadCountOf(c), 0),
    [developmentChannels],
  );

  const staffChatUnread = useMemo(
    () => unreadCountOf(staffChannelMap.get('staff') ?? channels.find((c) => c.name === 'staff')),
    [channels, staffChannelMap],
  );

  const staffTicketsCount = useMemo(() => {
    const ch = staffChannelMap.get('tickets') ?? channels.find((c) => c.name === 'tickets');
    return Math.max(staffOpenTicketsCount, ch?.pending || 0);
  }, [channels, staffChannelMap, staffOpenTicketsCount]);

  const staffAlertsCount = useMemo(() => {
    const ch = staffChannelMap.get('alerts') ?? channels.find((c) => c.name === 'alerts');
    return serviceAlertCount + unreadCountOf(ch);
  }, [channels, serviceAlertCount, staffChannelMap]);

  const staffLogsCount = useMemo(() => {
    const ch = staffChannelMap.get('logs') ?? channels.find((c) => c.name === 'logs');
    return staffLogsUnreadCount + unreadCountOf(ch);
  }, [channels, staffChannelMap, staffLogsUnreadCount]);

  const staffModerationCount = useMemo(() => {
    const syntheticStaff = new Set(['tickets', 'alerts', 'logs', 'moderation']);
    let total = 0;
    for (const c of channels) {
      if (c.manage && !syntheticStaff.has(c.name.toLowerCase())) {
        total += (c.reports ?? 0) + (c.appeals ?? 0) + (c.pending ?? 0);
      }
    }
    const modCh = staffChannelMap.get('moderation') ?? channels.find((c) => c.name === 'moderation');
    return Math.max(total, modCh?.reports || 0);
  }, [channels, staffChannelMap]);

  const staffUnreadTotal =
    staffChatUnread + staffTicketsCount + staffAlertsCount + staffLogsCount + staffModerationCount;

  const statusText = useMemo(() => {
    if (presenceMode === 'online' && isIdle) return t('presence.awayAuto');
    if (presenceMode === 'online') return t('presence.online');
    if (presenceMode === 'away') return t('presence.away');
    if (presenceMode === 'dnd') return t('presence.dnd');
    return t('presence.invisible');
  }, [isIdle, presenceMode, t]);

  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
  const collapsed = prefs.navCollapsed;

  const isSectionCollapsed = (key: string) =>
    key === 'main'
      ? Boolean(prefs.shortcutsCollapsed || prefs.collapsedSections?.main)
      : Boolean(prefs.collapsedSections?.[key]);

  const toggleSection = (key: string) => {
    const next = !isSectionCollapsed(key);
    const nextSections = { ...(prefs.collapsedSections ?? {}), [key]: next };
    if (key === 'main') {
      updatePrefs({ shortcutsCollapsed: next, collapsedSections: nextSections });
    } else {
      updatePrefs({ collapsedSections: nextSections });
    }
  };

  const staffIcon = (tool: (typeof STAFF_ITEMS)[number]['tool']) => {
    switch (tool) {
      case 'staff-chat':
        return <Hash size={15} />;
      case 'tickets':
        return <Ticket size={15} />;
      case 'alerts':
        return <AlertTriangle size={15} />;
      case 'logs':
        return <ClipboardList size={15} />;
      case 'moderation':
        return <Shield size={15} />;
      case 'roles':
        return <UserCog size={15} />;
    }
  };

  const openChannelMenu = (
    e: React.MouseEvent,
    ch: { name: string; unread?: boolean; unread_count?: number; muted?: boolean; manage?: boolean },
    opts?: { platformSlug?: string; removableCommunitySlug?: string },
  ) => {
    const unread = unreadCountOf(ch) > 0;
    const items: ContextMenuItem[] = [
      {
        id: 'ch-open',
        label: `Open #${ch.name}`,
        icon: <Hash size={14} />,
        onSelect: () => setRoute({ kind: 'channel', channel: ch.name }),
      },
    ];
    if (unread) {
      items.push({
        id: 'ch-read',
        label: 'Mark as read',
        icon: <CheckCheck size={14} />,
        onSelect: () => {
          clearChannelUnread(ch.name);
          void client
            .community({ action: 'read', channel: ch.name })
            .then(() => refreshCommunity())
            .catch(() => {});
        },
      });
    }
    items.push(
      {
        id: 'ch-mute',
        label: ch.muted ? 'Unmute channel' : 'Mute channel',
        icon: ch.muted ? <Bell size={14} /> : <BellOff size={14} />,
        onSelect: () => {
          void client
            .community({ action: ch.muted ? 'unmute' : 'mute', channel: ch.name })
            .then(() => refreshCommunity())
            .catch(() => {});
        },
      },
      { kind: 'separator' },
      {
        id: 'ch-copy-name',
        label: `Copy #${ch.name}`,
        icon: <Copy size={14} />,
        onSelect: () => {
          void platformBridge.copyText(`#${ch.name}`);
        },
      },
      {
        id: 'ch-copy-link',
        label: 'Copy channel link',
        icon: <Link2 size={14} />,
        onSelect: () => {
          void platformBridge.copyText(`openpak://channel/${encodeURIComponent(ch.name)}`);
        },
      },
    );
    if (embeddedStaff() && isStaff && ch.manage) {
      items.push(
        { kind: 'separator' },
        {
          id: 'ch-mod',
          label: 'Open in Moderation',
          icon: <Shield size={14} />,
          onSelect: () => setRoute({ kind: 'staff', tool: 'moderation' }),
        },
      );
    }
    if (opts?.platformSlug) {
      const slug = opts.platformSlug;
      items.push(
        { kind: 'separator' },
        {
          id: 'ch-pin-platform',
          label: 'Pin to rail',
          icon: <Pin size={14} />,
          onSelect: () => togglePinnedRailPlatform(slug),
        },
        {
          id: 'ch-remove-platform',
          label: 'Remove from sidebar',
          icon: <X size={14} />,
          danger: true,
          onSelect: () => toggleSubscribedPlatform(slug),
        },
      );
    }
    if (opts?.removableCommunitySlug) {
      const slug = opts.removableCommunitySlug;
      items.push(
        { kind: 'separator' },
        {
          id: 'ch-remove-community',
          label: 'Remove from sidebar',
          icon: <X size={14} />,
          danger: true,
          onSelect: () => toggleSubscribedChannel(slug),
        },
      );
    }
    contextMenu.open(e, items);
  };

  const openGameMenu = (e: React.MouseEvent, g: { id: number; name: string }, unread: boolean) => {
    const items: ContextMenuItem[] = [
      {
        id: 'game-open',
        label: `Open ${g.name}`,
        icon: <Gamepad2 size={14} />,
        onSelect: () => setRoute({ kind: 'game', gameId: g.id }),
      },
      {
        id: 'game-pin-rail',
        label: 'Pin to rail',
        icon: <Pin size={14} />,
        onSelect: () => togglePinnedRailGame(g.id),
      },
    ];
    if (unread) {
      items.push({
        id: 'game-read',
        label: 'Mark as read',
        icon: <CheckCheck size={14} />,
        onSelect: () => {
          void markAllRead();
        },
      });
    }
    items.push(
      { kind: 'separator' },
      {
        id: 'game-copy-link',
        label: 'Copy game link',
        icon: <Link2 size={14} />,
        onSelect: () => {
          void platformBridge.copyText(`openpak://titles/${g.id}`);
        },
      },
      { kind: 'separator' },
      {
        id: 'game-remove',
        label: 'Remove from sidebar',
        icon: <X size={14} />,
        danger: true,
        onSelect: () => toggleSubscribedGame(g.id),
      },
    );
    contextMenu.open(e, items);
  };

  const openSectionMenu = (e: React.MouseEvent, key: string) => {
    const isCol = isSectionCollapsed(key);
    const items: ContextMenuItem[] = [
      {
        id: 'sec-toggle',
        label: isCol ? 'Expand section' : 'Collapse section',
        icon: isCol ? <ChevronDown size={14} /> : <ChevronRight size={14} />,
        onSelect: () => toggleSection(key),
      },
    ];
    if (key === 'community') {
      items.push({
        id: 'sec-add-channels',
        label: 'Browse channels…',
        icon: <Plus size={14} />,
        onSelect: () => setCataloguePickerMode('channels'),
      });
    } else if (key === 'games') {
      items.push({
        id: 'sec-add-games',
        label: 'Add games…',
        icon: <Plus size={14} />,
        onSelect: () => setCataloguePickerMode('games'),
      });
    } else if (key === 'platforms') {
      items.push({
        id: 'sec-add-platforms',
        label: 'Add platforms…',
        icon: <Plus size={14} />,
        onSelect: () => setCataloguePickerMode('platforms'),
      });
    }
    items.push(
      { kind: 'separator' },
      {
        id: 'sec-mark-all',
        label: 'Mark all as read',
        icon: <CheckCheck size={14} />,
        onSelect: () => {
          void markAllRead();
        },
      },
    );
    contextMenu.open(e, items);
  };

  const openNavItemMenu = (
    e: React.MouseEvent,
    label: string,
    onOpen: () => void,
    withMarkAll = false,
  ) => {
    const items: ContextMenuItem[] = [
      {
        id: 'nav-open',
        label: `Open ${label}`,
        icon: <ChevronRight size={14} />,
        onSelect: onOpen,
      },
    ];
    if (withMarkAll) {
      items.push({
        id: 'nav-mark-all',
        label: 'Mark all as read',
        icon: <CheckCheck size={14} />,
        onSelect: () => {
          void markAllRead();
        },
      });
    }
    contextMenu.open(e, items);
  };

  const openUserStripMenu = (e: React.MouseEvent) => {
    const items: ContextMenuItem[] = [
      { kind: 'label', label: 'Status' },
      ...PRESENCE_OPTIONS.map<ContextMenuItem>((opt) => ({
        id: `status-${opt.mode}`,
        label: opt.label,
        checked: presenceMode === opt.mode,
        onSelect: () => {
          void setPresence(opt.mode);
        },
      })),
      { kind: 'separator' },
    ];
    if (account?.handle) {
      const handleText = `@${account.handle.replace(/^@+/, '')}`;
      items.push({
        id: 'user-copy-handle',
        label: `Copy ${handleText}`,
        icon: <Copy size={14} />,
        onSelect: () => {
          void platformBridge.copyText(handleText);
        },
      });
    }
    items.push(
      {
        id: 'user-prefs',
        label: 'Preferences',
        icon: <Settings size={14} />,
        onSelect: () => setPreferencesOpen(true),
      },
      { kind: 'separator' },
      {
        id: 'user-signout',
        label: 'Sign out',
        icon: <LogOut size={14} />,
        danger: true,
        onSelect: () => {
          void signOut();
        },
      },
    );
    contextMenu.open(e, items);
  };

  return (
    <aside className="app-sidebar" aria-label={ui("ui.Primary navigation")}>
      <div className="app-sidebar-head">
        <button
          type="button"
          className="app-sidebar-brand"
          onClick={() => setRoute({ kind: 'updates' })}
        >
          <span className="app-sidebar-brand-name">OpenPak</span>
        </button>
        <button
          type="button"
          className="icon-btn desktop-nav-toggle"
          onClick={() => updatePrefs({ navCollapsed: !prefs.navCollapsed })}
          title={prefs.navCollapsed ? ui("ui.Expand navigation") : ui("ui.Collapse navigation")}
          aria-label={prefs.navCollapsed ? ui("ui.Expand navigation") : ui("ui.Collapse navigation")}
        >
          <PanelLeftClose size={15} />
        </button>
      </div>
      <div className="app-sidebar-scroll">
        <button
          type="button"
          className="app-sidebar-search-trigger"
          onClick={() => setQuickSwitcherOpen(true)}
          title={ui("ui.Quick switcher (Ctrl+K)")}
        >
          <Search size={14} style={{ flexShrink: 0 }} />
          <span>{t('nav.jumpTo')}</span>
          <kbd className="app-kbd">{isMac ? '⌘K' : 'Ctrl+K'}</kbd>
        </button>

        {import.meta.env.VITE_COMPANION_ENABLED !== 'false' && <button type="button" className="app-nav-item" title={ui("ui.OpenPak Companion")} onClick={() => {
          updatePrefs({ companion: true });
          setRoute({ kind: 'companion', page: 'home' });
        }}>
          <Gamepad2 size={16} />
          <span className="app-nav-item-label">{ui("ui.Companion")}</span>
        </button>}
        {/* Main navigation shortcuts */}
        <section className="app-nav-section" aria-label={ui("ui.Main navigation")}>
          <div className="app-nav-section-head" onContextMenu={(e) => openSectionMenu(e, 'main')}>
            <button
              type="button"
              className={`app-nav-section-toggle${isSectionCollapsed('main') && !collapsed && mainUnreadTotal > 0 ? ' is-unread' : ''}`}
              onClick={() => toggleSection('main')}
              aria-expanded={!isSectionCollapsed('main')}
            >
              {isSectionCollapsed('main') ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <span>{t('nav.main')}</span>
            </button>
            {isSectionCollapsed('main') && !collapsed && mainUnreadTotal > 0 && (
              <span
                className="app-nav-badge is-unread app-nav-section-badge"
                aria-label={`${mainUnreadTotal} unread messages`}
              >
                {formatUnreadBadge(mainUnreadTotal)}
              </span>
            )}
          </div>

          {(!isSectionCollapsed('main') || collapsed) && (
            <>
              <button
                type="button"
                className={`app-nav-item${route.kind === 'friends' ? ' is-active' : ''}${(incomingRequests.length + invitations.length) > 0 ? ' is-unread' : ''}`}
                onClick={() => setRoute({ kind: 'friends' })}
                onContextMenu={(e) => openNavItemMenu(e, t('nav.friends'), () => setRoute({ kind: 'friends' }))}
                title={t('nav.friends')}
              >
                <span className="app-nav-item-icon"><Users size={15} /></span>
                <span className="app-nav-item-label">{t('nav.friends')}</span>
                {(incomingRequests.length + invitations.length) > 0 && (
                  <span className="app-nav-badge">{incomingRequests.length + invitations.length}</span>
                )}
              </button>

              <button
                type="button"
                className={`app-nav-item${route.kind === 'rules' ? ' is-active' : ''}`}
                onClick={() => setRoute({ kind: 'rules' })}
                onContextMenu={(e) => openNavItemMenu(e, t('nav.rules'), () => setRoute({ kind: 'rules' }))}
                title={t('nav.rules')}
              >
                <span className="app-nav-item-icon"><ScrollText size={15} /></span>
                <span className="app-nav-item-label">{t('nav.rules')}</span>
              </button>

              <button
                type="button"
                className={`app-nav-item${route.kind === 'calendar' ? ' is-active' : ''}`}
                {...preloadOnIntent('calendar')}
                onClick={() => setRoute({ kind: 'calendar' })}
                onContextMenu={(e) => openNavItemMenu(e, t('nav.calendar'), () => setRoute({ kind: 'calendar' }))}
                title={t('nav.calendar')}
              >
                <span className="app-nav-item-icon"><Calendar size={15} /></span>
                <span className="app-nav-item-label">{t('nav.calendar')}</span>
              </button>

              <button
                type="button"
                className={`app-nav-item${route.kind === 'events' ? ' is-active' : ''}`}
                {...preloadOnIntent('events')}
                onClick={() => setRoute({ kind: 'events' })}
                title={t('nav.events')}
              >
                <span className="app-nav-item-icon"><PartyPopper size={15} /></span>
                <span className="app-nav-item-label">{t('nav.events')}</span>
              </button>

              <button
                type="button"
                className={`app-nav-item${route.kind === 'updates' ? ' is-active' : ''}${updatesUnreadCount > 0 ? ' is-unread' : ''}`}
                onClick={() => setRoute({ kind: 'updates' })}
                onContextMenu={(e) => openNavItemMenu(e, t('nav.updates'), () => setRoute({ kind: 'updates' }), true)}
                title={t('nav.updates')}
              >
                <span className="app-nav-item-icon"><Bell size={15} /></span>
                <span className="app-nav-item-label">{t('nav.updates')}</span>
                {updatesUnreadCount > 0 && (
                  <span
                    className="app-nav-badge is-unread"
                    aria-label={`${updatesUnreadCount} unread messages`}
                  >
                    {formatUnreadBadge(updatesUnreadCount)}
                  </span>
                )}
              </button>

              <button
                type="button"
                className={`app-nav-item${route.kind === 'status' ? ' is-active' : ''}`}
                onClick={() => setRoute({ kind: 'status' })}
                onContextMenu={(e) => openNavItemMenu(e, t('nav.status'), () => setRoute({ kind: 'status' }))}
                title={t('nav.status')}
              >
                <span className="app-nav-item-icon"><Activity size={15} /></span>
                <span className="app-nav-item-label">{t('nav.status')}</span>
              </button>

              <button
                type="button"
                className={`app-nav-item${route.kind === 'reports' ? ' is-active' : ''}`}
                onClick={() => setRoute({ kind: 'reports' })}
                onContextMenu={(e) => openNavItemMenu(e, t('nav.games'), () => setRoute({ kind: 'reports' }))}
                title={t('nav.games')}
              >
                <span className="app-nav-item-icon"><Gamepad2 size={15} /></span>
                <span className="app-nav-item-label">{t('nav.games')}</span>
              </button>

              <button
                type="button"
                className={`app-nav-item${route.kind === 'find-players' ? ' is-active' : ''}`}
                onClick={() => setRoute({ kind: 'find-players' })}
                onContextMenu={(e) => openNavItemMenu(e, t('nav.lobbies'), () => setRoute({ kind: 'find-players' }))}
                title={t('nav.lobbies')}
              >
                <span className="app-nav-item-icon"><Radar size={15} /></span>
                <span className="app-nav-item-label">{t('nav.lobbies')}</span>
                {activeRoomCount > 0 && <span className="app-nav-badge">{activeRoomCount}</span>}
              </button>

              <button
                type="button"
                className={`app-nav-item${route.kind === 'saves' ? ' is-active' : ''}`}
                {...preloadOnIntent('saves')}
                onClick={() => setRoute({ kind: 'saves' })}
                onContextMenu={(e) => openNavItemMenu(e, t('nav.saves'), () => setRoute({ kind: 'saves' }))}
                title={t('nav.saves')}
              >
                <span className="app-nav-item-icon"><Cloud size={15} /></span>
                <span className="app-nav-item-label">{t('nav.saves')}</span>
              </button>

              <button
                type="button"
                className={`app-nav-item${route.kind === 'rewards' ? ' is-active' : ''}`}
                {...preloadOnIntent('rewards')}
                onClick={() => setRoute({ kind: 'rewards' })}
                onContextMenu={(e) => openNavItemMenu(e, t('nav.rewards'), () => setRoute({ kind: 'rewards' }))}
                title={t('nav.rewards')}
              >
                <span className="app-nav-item-icon"><Gift size={15} /></span>
                <span className="app-nav-item-label">{t('nav.rewards')}</span>
                {rewardsReadyCount > 0 && <span className="app-nav-badge">{rewardsReadyCount}</span>}
              </button>
            </>
          )}
        </section>

        {/* 1. Community */}
        <section className="app-nav-section" aria-label={ui("ui.Community channels")}>
          <div className="app-nav-section-head" onContextMenu={(e) => openSectionMenu(e, 'community')}>
            <button
              type="button"
              className={`app-nav-section-toggle${isSectionCollapsed('community') && !collapsed && communityUnreadTotal > 0 ? ' is-unread' : ''}`}
              onClick={() => toggleSection('community')}
              aria-expanded={!isSectionCollapsed('community')}
            >
              {isSectionCollapsed('community') ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <span>{t('cat.community')}</span>
            </button>
            {isSectionCollapsed('community') && !collapsed && communityUnreadTotal > 0 && (
              <span
                className="app-nav-badge is-unread app-nav-section-badge"
                aria-label={`${communityUnreadTotal} unread messages`}
              >
                {formatUnreadBadge(communityUnreadTotal)}
              </span>
            )}
            <button
              type="button"
              className="app-nav-section-add"
              onClick={() => setCataloguePickerMode('channels')}
              title={t('sidebar.browseCommunity')}
              aria-label={t('sidebar.browseCommunity')}
            >
              <Plus size={13} />
            </button>
          </div>
          {(!isSectionCollapsed('community') || collapsed) &&
            communityChannels.map((ch) => {
              const active = route.kind === 'channel' && route.channel === ch.name;
              const unreadCount = unreadCountOf(ch);
              const unread = unreadCount > 0;
              const isGlobal = Boolean(globalChannelName && ch.name.toLowerCase() === globalChannelName.toLowerCase());
              return (
                <div key={ch.name} className={`app-nav-row${active ? ' is-active' : ''}`}>
                  <button
                    type="button"
                    className={`app-nav-item${active ? ' is-active' : ''}${unread ? ' is-unread' : ''}${ch.muted ? ' is-muted' : ''}`}
                    onClick={() => setRoute({ kind: 'channel', channel: ch.name })}
                    onContextMenu={(e) =>
                      openChannelMenu(e, ch, isGlobal ? undefined : { removableCommunitySlug: ch.name })
                    }
                    title={`#${ch.name}`}
                  >
                    <span className="app-nav-item-icon">
                      {isGlobal ? <Globe size={15} /> : ch.private ? <Lock size={14} /> : <Hash size={15} />}
                    </span>
                    <span className="app-nav-item-label">{ch.name}</span>
                    {unread && (
                      <span className="app-nav-badge is-unread">{formatUnreadBadge(unreadCount)}</span>
                    )}
                  </button>
                  {!collapsed && !isGlobal && (
                    <button
                      type="button"
                      className="app-nav-remove"
                      title={`Remove #${ch.name} from sidebar`}
                      aria-label={`Remove #${ch.name} from sidebar`}
                      onClick={() => toggleSubscribedChannel(ch.name)}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })}
        </section>

        {/* 2. Games */}
        <section className="app-nav-section" aria-label={ui("ui.Games")}>
          <div className="app-nav-section-head" onContextMenu={(e) => openSectionMenu(e, 'games')}>
            <button
              type="button"
              className={`app-nav-section-toggle${isSectionCollapsed('games') && !collapsed && gamesUnreadTotal > 0 ? ' is-unread' : ''}`}
              onClick={() => toggleSection('games')}
              aria-expanded={!isSectionCollapsed('games')}
            >
              {isSectionCollapsed('games') ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <span>{t('cat.games')}</span>
            </button>
            {isSectionCollapsed('games') && !collapsed && gamesUnreadTotal > 0 && (
              <span
                className="app-nav-badge is-unread app-nav-section-badge"
                aria-label={`${gamesUnreadTotal} unread messages`}
              >
                {formatUnreadBadge(gamesUnreadTotal)}
              </span>
            )}
            <button
              type="button"
              className="app-nav-section-add"
              onClick={() => setCataloguePickerMode('games')}
              title={t('sidebar.addGames')}
              aria-label={t('sidebar.addGames')}
            >
              <Plus size={13} />
            </button>
          </div>
          {(!isSectionCollapsed('games') || collapsed) &&
            (subscribedGamesList.length === 0 ? (
              <div className="app-nav-empty">
                {pinnedGamesCount > 0 ? t('sidebar.allGamesPinned') : t('sidebar.noGames')}
              </div>
            ) : (
              subscribedGamesList.map((g) => {
                const active = route.kind === 'game' && route.gameId === g.id;
                const unreadCount = gameUnreads[g.id] ?? 0;
                const unread = unreadCount > 0;
                return (
                  <div key={g.id} className={`app-nav-row${active ? ' is-active' : ''}`}>
                    <button
                      type="button"
                      className={`app-nav-item${active ? ' is-active' : ''}${unread ? ' is-unread' : ''}`}
                      {...preloadOnIntent('game')}
                      onClick={() => setRoute({ kind: 'game', gameId: g.id })}
                      onContextMenu={(e) => openGameMenu(e, g, unread)}
                      title={`${g.name} (${g.console})`}
                    >
                      <span className="app-nav-item-icon">
                        <GameArt src={g.art_url} size={18} radius={4} />
                      </span>
                      <span className="app-nav-item-label">{g.name}</span>
                      {unread && (
                        <span className="app-nav-badge is-unread">{formatUnreadBadge(unreadCount)}</span>
                      )}
                    </button>
                    {!collapsed && (
                      <>
                        <button
                          type="button"
                          className="app-nav-pin"
                          title={`Pin ${g.name} to rail`}
                          aria-label={`Pin ${g.name} to rail`}
                          onClick={() => togglePinnedRailGame(g.id)}
                        >
                          <Pin size={12} />
                        </button>
                        <button
                          type="button"
                          className="app-nav-remove"
                          title={`Remove ${g.name} from sidebar`}
                          aria-label={`Remove ${g.name} from sidebar`}
                          onClick={() => toggleSubscribedGame(g.id)}
                        >
                          <X size={12} />
                        </button>
                      </>
                    )}
                  </div>
                );
              })
            ))}
        </section>

        {/* 3. Platforms */}
        <section className="app-nav-section" aria-label={ui("ui.Platforms")}>
          <div className="app-nav-section-head" onContextMenu={(e) => openSectionMenu(e, 'platforms')}>
            <button
              type="button"
              className={`app-nav-section-toggle${isSectionCollapsed('platforms') && !collapsed && platformsUnreadTotal > 0 ? ' is-unread' : ''}`}
              onClick={() => toggleSection('platforms')}
              aria-expanded={!isSectionCollapsed('platforms')}
            >
              {isSectionCollapsed('platforms') ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <span>{t('cat.platforms')}</span>
            </button>
            {isSectionCollapsed('platforms') && !collapsed && platformsUnreadTotal > 0 && (
              <span
                className="app-nav-badge is-unread app-nav-section-badge"
                aria-label={`${platformsUnreadTotal} unread messages`}
              >
                {formatUnreadBadge(platformsUnreadTotal)}
              </span>
            )}
            <button
              type="button"
              className="app-nav-section-add"
              onClick={() => setCataloguePickerMode('platforms')}
              title={t('sidebar.addPlatforms')}
              aria-label={t('sidebar.addPlatforms')}
            >
              <Plus size={13} />
            </button>
          </div>
          {(!isSectionCollapsed('platforms') || collapsed) &&
            (subscribedPlatformsList.length === 0 ? (
              <div className="app-nav-empty">
                {pinnedPlatformsCount > 0 ? t('sidebar.allPlatformsPinned') : t('sidebar.noPlatforms')}
              </div>
            ) : (
              subscribedPlatformsList.map(({ slug, info, channel }) => {
                const active = route.kind === 'channel' && route.channel === slug;
                const unreadCount = unreadCountOf(channel);
                const unread = unreadCount > 0;
                const label = info?.name || slug;
                return (
                  <div key={slug} className={`app-nav-row${active ? ' is-active' : ''}`}>
                    <button
                      type="button"
                      className={`app-nav-item${active ? ' is-active' : ''}${unread ? ' is-unread' : ''}${channel?.muted ? ' is-muted' : ''}`}
                      onClick={() => setRoute({ kind: 'channel', channel: slug })}
                      onContextMenu={(e) =>
                        openChannelMenu(e, channel ?? { name: slug }, { platformSlug: slug })
                      }
                      title={info?.name || `#${slug}`}
                    >
                      <span className="app-nav-item-icon">
                        {info?.icon ? (
                          <img
                            src={info.icon}
                            alt=""
                            width={15}
                            height={15}
                            style={{ objectFit: 'contain' }}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <Hash size={15} />
                        )}
                      </span>
                      <span className="app-nav-item-label">{label}</span>
                      {unread && (
                        <span className="app-nav-badge is-unread">{formatUnreadBadge(unreadCount)}</span>
                      )}
                    </button>
                    {!collapsed && (
                      <>
                        <button
                          type="button"
                          className="app-nav-pin"
                          title={`Pin ${label} to rail`}
                          aria-label={`Pin ${label} to rail`}
                          onClick={() => togglePinnedRailPlatform(slug)}
                        >
                          <Pin size={12} />
                        </button>
                        <button
                          type="button"
                          className="app-nav-remove"
                          title={`Remove ${label} from sidebar`}
                          aria-label={`Remove ${label} from sidebar`}
                          onClick={() => toggleSubscribedPlatform(slug)}
                        >
                          <X size={12} />
                        </button>
                      </>
                    )}
                  </div>
                );
              })
            ))}
        </section>

        {/* 4. Voice channels */}
        <section className="app-nav-section" aria-label={ui("ui.Voice channels")}>
          <div className="app-nav-section-head" onContextMenu={(e) => openSectionMenu(e, 'voice')}>
            <button
              type="button"
              className="app-nav-section-toggle"
              onClick={() => toggleSection('voice')}
              aria-expanded={!isSectionCollapsed('voice')}
            >
              {isSectionCollapsed('voice') ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <span>{t('cat.voice')}</span>
            </button>
          </div>
          {(!isSectionCollapsed('voice') || collapsed) && (
            <button
              type="button"
              className={`app-nav-item${route.kind === 'voice' ? ' is-active' : ''}`}
              {...preloadOnIntent('voice')}
              onClick={() => setRoute({ kind: 'voice' })}
              title={t('cat.voice')}
            >
              <span className="app-nav-item-icon"><Headphones size={15} /></span>
              <span className="app-nav-item-label">{t('sidebar.voiceLobby')}</span>
              {voice.room && <span className="app-nav-badge">{ui("ui.Live")}</span>}
            </button>
          )}
        </section>

        {/* 5. Troubleshooting */}
        <section className="app-nav-section" aria-label={ui("ui.Troubleshooting")}>
          <div className="app-nav-section-head" onContextMenu={(e) => openSectionMenu(e, 'troubleshooting')}>
            <button
              type="button"
              className={`app-nav-section-toggle${isSectionCollapsed('troubleshooting') && !collapsed && troubleshootingUnreadTotal > 0 ? ' is-unread' : ''}`}
              onClick={() => toggleSection('troubleshooting')}
              aria-expanded={!isSectionCollapsed('troubleshooting')}
            >
              {isSectionCollapsed('troubleshooting') ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              <span>{t('cat.troubleshooting')}</span>
            </button>
            {isSectionCollapsed('troubleshooting') && !collapsed && troubleshootingUnreadTotal > 0 && (
              <span
                className="app-nav-badge is-unread app-nav-section-badge"
                aria-label={`${troubleshootingUnreadTotal} unread messages`}
              >
                {formatUnreadBadge(troubleshootingUnreadTotal)}
              </span>
            )}
          </div>
          {(!isSectionCollapsed('troubleshooting') || collapsed) && (
            <>
              <button
                type="button"
                className={`app-nav-item${route.kind === 'guides' ? ' is-active' : ''}`}
                onClick={() => setRoute({ kind: 'guides' })}
                title={t('sidebar.guides')}
              >
                <span className="app-nav-item-icon"><PlayCircle size={15} /></span>
                <span className="app-nav-item-label">{t('sidebar.guides')}</span>
              </button>
              {(() => {
                const helpActive = route.kind === 'channel' && isHelpChannel(route.channel);
                const helpUnread = troubleshootingUnreadTotal > 0;
                const primaryHelp = troubleshootingChannels[0]?.name || 'help';
                return (
                  <button
                    type="button"
                    className={`app-nav-item${helpActive ? ' is-active' : ''}${helpUnread ? ' is-unread' : ''}`}
                    onClick={() => setRoute({ kind: 'channel', channel: primaryHelp })}
                    onContextMenu={(e) =>
                      openChannelMenu(e, troubleshootingChannels[0] ?? { name: primaryHelp })
                    }
                    title={t('sidebar.helpForum')}
                  >
                    <span className="app-nav-item-icon"><HelpCircle size={15} /></span>
                    <span className="app-nav-item-label">{t('sidebar.helpForum')}</span>
                    {helpUnread && (
                      <span className="app-nav-badge is-unread">
                        {formatUnreadBadge(troubleshootingUnreadTotal)}
                      </span>
                    )}
                  </button>
                );
              })()}
              <button
                type="button"
                className={`app-nav-item${route.kind === 'support' ? ' is-active' : ''}`}
                onClick={() => setRoute({ kind: 'support' })}
                title={t('sidebar.supportTickets')}
              >
                <span className="app-nav-item-icon"><LifeBuoy size={15} /></span>
                <span className="app-nav-item-label">{t('sidebar.supportTickets')}</span>
              </button>
            </>
          )}
        </section>

        {/* 6. Development */}
        {developmentChannels.length > 0 && (
          <section className="app-nav-section" aria-label={ui("ui.Development")}>
            <div className="app-nav-section-head" onContextMenu={(e) => openSectionMenu(e, 'development')}>
              <button
                type="button"
                className={`app-nav-section-toggle${isSectionCollapsed('development') && !collapsed && developmentUnreadTotal > 0 ? ' is-unread' : ''}`}
                onClick={() => toggleSection('development')}
                aria-expanded={!isSectionCollapsed('development')}
              >
                {isSectionCollapsed('development') ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                <span>{t('cat.development')}</span>
              </button>
              {isSectionCollapsed('development') && !collapsed && developmentUnreadTotal > 0 && (
                <span
                  className="app-nav-badge is-unread app-nav-section-badge"
                  aria-label={`${developmentUnreadTotal} unread messages`}
                >
                  {formatUnreadBadge(developmentUnreadTotal)}
                </span>
              )}
            </div>
            {(!isSectionCollapsed('development') || collapsed) &&
              developmentChannels.map((ch) => {
                const active = route.kind === 'channel' && route.channel === ch.name;
                const unreadCount = unreadCountOf(ch);
                const unread = unreadCount > 0;
                return (
                  <button
                    key={ch.name}
                    type="button"
                    className={`app-nav-item${active ? ' is-active' : ''}${unread ? ' is-unread' : ''}${ch.muted ? ' is-muted' : ''}`}
                    onClick={() => setRoute({ kind: 'channel', channel: ch.name })}
                    onContextMenu={(e) => openChannelMenu(e, ch)}
                    title={`#${ch.name}`}
                  >
                    <span className="app-nav-item-icon">
                      {ch.name === 'suggestions' ? (
                        <Lightbulb size={15} />
                      ) : ch.name === 'bugs' ? (
                        <Bug size={15} />
                      ) : ch.private && ch.name !== 'development' ? (
                        <Lock size={14} />
                      ) : (
                        <Hash size={15} />
                      )}
                    </span>
                    <span className="app-nav-item-label">{ch.name}</span>
                    {unread && (
                      <span className="app-nav-badge is-unread">{formatUnreadBadge(unreadCount)}</span>
                    )}
                  </button>
                );
              })}
          </section>
        )}

        {/* 7. Staff (visible only when isStaff) */}
        {isStaff && !embeddedStaff() && (
          <button type="button" className="app-nav-item" title={ui("ui.OpenPak Staff")} aria-label={ui("ui.OpenPak Staff")} onClick={() => void openStaff()}>
            <span className="app-nav-item-icon"><Shield size={15} /></span>
            <span className="app-nav-item-label">{ui("ui.OpenPak Staff")}</span>
          </button>
        )}
        {isStaff && embeddedStaff() && (
          <section className="app-nav-section" aria-label={ui("ui.Staff")}>
            <div className="app-nav-section-head" onContextMenu={(e) => openSectionMenu(e, 'staff')}>
              <button
                type="button"
                className={`app-nav-section-toggle${isSectionCollapsed('staff') && !collapsed && staffUnreadTotal > 0 ? ' is-unread' : ''}`}
                onClick={() => toggleSection('staff')}
                aria-expanded={!isSectionCollapsed('staff')}
              >
                {isSectionCollapsed('staff') ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                <span>{t('cat.staff')}</span>
              </button>
              {isSectionCollapsed('staff') && !collapsed && staffUnreadTotal > 0 && (
                <span
                  className={`app-nav-badge ${staffAlertsCount > 0 ? 'is-alert' : 'is-unread'} app-nav-section-badge`}
                  aria-label={`${staffUnreadTotal} staff alerts and unread items`}
                >
                  {formatUnreadBadge(staffUnreadTotal)}
                </span>
              )}
            </div>
            {(!isSectionCollapsed('staff') || collapsed) &&
              STAFF_ITEMS.map((item) => {
                const active = route.kind === 'staff' && route.tool === item.tool;
                const count =
                  item.tool === 'staff-chat'
                    ? staffChatUnread
                    : item.tool === 'tickets'
                      ? staffTicketsCount
                      : item.tool === 'alerts'
                        ? staffAlertsCount
                        : item.tool === 'logs'
                          ? staffLogsCount
                          : item.tool === 'moderation'
                            ? staffModerationCount
                            : 0;
                const isAlertBadge =
                  item.tool === 'alerts' || item.tool === 'moderation' || item.tool === 'tickets';
                const label = t(item.labelKey);
                return (
                  <button
                    key={item.tool}
                    type="button"
                    className={`app-nav-item${active ? ' is-active' : ''}${count > 0 ? ' is-unread' : ''}${item.tool === 'alerts' && count > 0 ? ' is-alert-active' : ''}`}
                    onClick={() => setRoute({ kind: 'staff', tool: item.tool })}
                    onContextMenu={(e) => openNavItemMenu(e, label, () => setRoute({ kind: 'staff', tool: item.tool }))}
                    title={label}
                  >
                    <span className="app-nav-item-icon">{staffIcon(item.tool)}</span>
                    <span className="app-nav-item-label">{label}</span>
                    {count > 0 && (
                      <span className={`app-nav-badge ${isAlertBadge ? 'is-alert' : 'is-unread'}`}>
                        {formatUnreadBadge(count)}
                      </span>
                    )}
                  </button>
                );
              })}
          </section>
        )}
      </div>

      {/* Persistent Voice Dock */}
      {voice.room && (
        <div className="app-voice-dock" aria-label={ui("ui.Active voice session")}>
          {collapsed ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="icon-btn is-active"
                {...preloadOnIntent('voice')}
                onClick={() => setRoute({ kind: 'voice' })}
                title={`Return to ${voice.room.title || voice.room.code}`}
              >
                <Headphones size={15} />
              </button>
              <button
                type="button"
                className={`icon-btn${voice.muted ? ' is-danger' : ''}`}
                onClick={voice.toggleMute}
                title={voice.muted ? ui("ui.Unmute") : ui("ui.Mute")}
              >
                {voice.muted ? <MicOff size={15} /> : <Mic size={15} />}
              </button>
              <button
                type="button"
                className="icon-btn is-danger"
                onClick={voice.leaveRoom}
                title={ui("ui.Leave voice")}
              >
                <PhoneOff size={15} />
              </button>
            </div>
          ) : (
            <>
              <div className="app-voice-dock-top">
                <button
                  type="button"
                  className="app-voice-dock-status"
                  {...preloadOnIntent('voice')}
                  onClick={() => setRoute({ kind: 'voice' })}
                  title={ui("ui.Return to voice")}
                >
                  <strong>{voice.status === 'connecting' ? 'Connecting...' : ui("ui.Voice connected")}</strong>
                  <small>
                    {voice.room.title || voice.room.code} · {voice.peers.length + 1} {ui("ui.in room")}
                  </small>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  {...preloadOnIntent('voice')}
                  onClick={() => setRoute({ kind: 'voice' })}
                  style={{ padding: '3px 7px', fontSize: 11.5 }}
                >
                  {ui("ui.Return")}
                </button>
              </div>
              <div className="app-voice-dock-controls">
                <button
                  type="button"
                  className={`icon-btn${voice.muted ? ' is-danger' : ''}`}
                  onClick={voice.toggleMute}
                  title={voice.muted ? ui("ui.Unmute microphone") : ui("ui.Mute microphone")}
                  aria-label={voice.muted ? ui("ui.Unmute microphone") : ui("ui.Mute microphone")}
                >
                  {voice.muted ? <MicOff size={15} /> : <Mic size={15} />}
                </button>
                <button
                  type="button"
                  className={`icon-btn${voice.deafened ? ' is-danger' : ''}`}
                  onClick={voice.toggleDeafen}
                  title={voice.deafened ? ui("ui.Undeafen") : ui("ui.Deafen")}
                  aria-label={voice.deafened ? ui("ui.Undeafen") : ui("ui.Deafen")}
                >
                  {voice.deafened ? <HeadphoneOff size={15} /> : <Headphones size={15} />}
                </button>
                <button
                  type="button"
                  className="icon-btn is-danger"
                  onClick={voice.leaveRoom}
                  title={ui("ui.Leave voice room")}
                  aria-label={ui("ui.Leave voice room")}
                  style={{ marginLeft: 'auto' }}
                >
                  <PhoneOff size={15} />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Current-User Presence Strip */}
      <div className="app-user-strip" ref={presenceRef} onContextMenu={openUserStripMenu}>
        {presenceMenuOpen && (
          <div className="popover-menu" role="menu" aria-label={ui("ui.Presence options")}>
            <div style={{ padding: '4px 8px', fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-faint)' }}>
              {ui("ui.Status")}
            </div>
            {PRESENCE_OPTIONS.map((opt) => (
              <button
                key={opt.mode}
                type="button"
                role="menuitemradio"
                aria-checked={presenceMode === opt.mode}
                className={`popover-item${presenceMode === opt.mode ? ' is-active' : ''}`}
                onClick={() => {
                  void setPresence(opt.mode);
                  setPresenceMenuOpen(false);
                }}
              >
                <span
                  className={`avatar-status-dot ${opt.dotClass}`}
                  style={{ position: 'static', border: 0, width: 8, height: 8 }}
                />
                <span>{opt.label}</span>
              </button>
            ))}

            <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />

            <button
              type="button"
              role="menuitem"
              className="popover-item"
              onClick={() => {
                setPresenceMenuOpen(false);
                openPreferences('privacy');
              }}
            >
              <Eye size={14} />
              <span style={{ flex: 1 }}>{ui("ui.Game visibility")}</span>
              <span className="badge">
                {gameAudience === 'community' ? ui("ui.Everyone") : gameAudience === 'friends' ? ui("ui.Friends") : ui("ui.Off")}
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="popover-item"
              style={{ color: 'var(--danger)' }}
              onClick={() => {
                setPresenceMenuOpen(false);
                void signOut();
              }}
            >
              <LogOut size={14} />
              <span>{ui("ui.Sign out")}</span>
            </button>
          </div>
        )}

        <button
          type="button"
          className="app-user-trigger"
          onClick={() => {
            setThemeMenuOpen(false);
            setPresenceMenuOpen((o) => !o);
          }}
          aria-expanded={presenceMenuOpen}
          title={account ? `@${account.handle} — ${statusText}` : ui("ui.Status")}
        >
          <UserAvatar
            label={account?.handle || account?.display_name || '?'}
            url={account?.avatar_url}
            size={30}
            status={effectiveStatus}
          />
          <span className="app-user-meta">
            <strong>@{account?.handle || 'player'}</strong>
            <small>{statusText}</small>
          </span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexDirection: collapsed ? 'column' : 'row' }}>
          <div ref={themeRef} style={{ position: 'static' }}>
            {themeMenuOpen && (
              <div
                className="popover-menu"
                role="menu"
                aria-label={ui("ui.Theme selector")}
                style={{ right: 8, left: 'auto', minWidth: 220 }}
              >
                <div style={{ padding: '4px 8px', fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-faint)' }}>
                  {ui("ui.Color mode")}
                </div>
                <div style={{ display: 'flex', gap: 6, padding: '2px 8px 6px' }}>
                  {(['dark', 'light'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`chip${prefs.theme === mode ? ' is-active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', textTransform: 'capitalize' }}
                      onClick={() => updatePrefs({ theme: mode })}
                    >
                      {prefs.theme === mode && <Check size={12} />}
                      {mode}
                    </button>
                  ))}
                </div>

                <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />

                <div style={{ padding: '4px 8px', fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-faint)' }}>
                  {ui("ui.Theme")}
                </div>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={!equippedTheme}
                  className={`popover-item${!equippedTheme ? ' is-active' : ''}`}
                  disabled={switchingTheme}
                  onClick={() => {
                    void selectShopTheme('').catch(() => {});
                    setThemeMenuOpen(false);
                  }}
                >
                  <span style={{ width: 14, display: 'inline-flex', justifyContent: 'center' }}>
                    {!equippedTheme && <Check size={13} />}
                  </span>
                  <span style={{ flex: 1 }}>{ui("ui.Default (OpenPak)")}</span>
                </button>
                {ownedThemes.map((th) => {
                  const active = equippedTheme?.id === th.id;
                  return (
                    <button
                      key={th.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      className={`popover-item${active ? ' is-active' : ''}`}
                      disabled={switchingTheme}
                      onClick={() => {
                        void selectShopTheme(th.id).catch(() => {});
                        setThemeMenuOpen(false);
                      }}
                    >
                      <span style={{ width: 14, display: 'inline-flex', justifyContent: 'center' }}>
                        {active && <Check size={13} />}
                      </span>
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {th.name}
                      </span>
                    </button>
                  );
                })}
                {ownedThemes.length === 0 && (
                  <div style={{ padding: '4px 10px 6px', fontSize: 11.5, color: 'var(--text-faint)' }}>
                    {ui("ui.Purchase themes in Rewards")}
                  </div>
                )}

                <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />

                <button
                  type="button"
                  role="menuitem"
                  className="popover-item"
                  onClick={() => {
                    setThemeMenuOpen(false);
                    setRoute({ kind: 'rewards', tab: 'shop', shopCategory: 'theme' });
                  }}
                >
                  <Gift size={14} />
                  <span>{ui("ui.Browse theme shop")}</span>
                </button>
              </div>
            )}
            <button
              type="button"
              className={`icon-btn${themeMenuOpen ? ' is-active' : ''}`}
              onClick={() => {
                setPresenceMenuOpen(false);
                setThemeMenuOpen((o) => !o);
              }}
              title={ui("ui.Theme selector")}
              aria-label={ui("ui.Theme selector")}
              aria-haspopup="menu"
              aria-expanded={themeMenuOpen}
            >
              <Palette size={15} />
            </button>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setPreferencesOpen(true)}
            title={ui("ui.Preferences")}
            aria-label={ui("ui.Preferences")}
          >
            <Settings size={15} />
          </button>
        </div>
      </div>
    </aside>
  );
}
