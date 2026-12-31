import { useInterfaceText } from '../i18n/interfaceText';
import { mobileCompanion } from '../platform/companion';
import { embeddedStaff } from '../state/staffHandoff';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  AtSign,
  Bell,
  Calendar,
  Cloud,
  FileWarning,
  Gamepad2,
  Gift,
  Hash,
  Headphones,
  LifeBuoy,
  Lock,
  MessageSquare,
  PlayCircle,
  Radar,
  ScrollText,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { AppRoute } from '../api/types';
import { GameArt, UserAvatar } from './BrandIcons';

interface SwitcherItem {
  id: string;
  group: 'People & Groups' | 'Pages' | 'Channels' | 'Games';
  title: string;
  subtitle?: string;
  keywords: string;
  icon: ReactNode;
  route: AppRoute;
  isPeopleOrGroup?: boolean;
}

export function QuickSwitcher() {
  const ui = useInterfaceText();
  const {
    quickSwitcherOpen,
    setQuickSwitcherOpen,
    setRoute,
    channels,
    catalogue,
    friends,
    groups,
    isStaff,
    prefs,
  } = useApp();
  const dialogRef = useDialogFocus(quickSwitcherOpen);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (quickSwitcherOpen) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [quickSwitcherOpen]);

  const allItems = useMemo<SwitcherItem[]>(() => {
    const items: SwitcherItem[] = [];

    // Friends
    for (const f of friends) {
      const handle = f.handle || f.display_name || f.account_id;
      items.push({
        id: `friend-${f.account_id}`,
        group: 'People & Groups',
        title: `@${handle}`,
        subtitle: f.title_name ? `Playing ${f.title_name}` : f.online ? 'Online friend' : 'Friend',
        keywords: `${handle} ${f.display_name || ''} dm friend`,
        icon: <UserAvatar label={handle} url={f.avatar_url} size={22} status={f.status || (f.online ? 'online' : 'offline')} />,
        route: { kind: 'dms', peer: f.account_id },
        isPeopleOrGroup: true,
      });
    }

    // Joined private groups
    for (const g of groups) {
      if (!g.joined) continue;
      items.push({
        id: `group-${g.id}`,
        group: 'People & Groups',
        title: g.title,
        subtitle: 'Private group',
        keywords: `${g.title} group chat`,
        icon: <Users size={15} />,
        route: { kind: 'dms', groupId: g.id },
        isPeopleOrGroup: true,
      });
    }

    // Main pages
    const pages: Array<{ id: string; title: string; subtitle: string; keywords: string; icon: ReactNode; route: AppRoute }> = [
      { id: 'p-friends', title: 'Friends', subtitle: 'Friends & requests', keywords: 'friends requests online', icon: <Users size={15} />, route: { kind: 'friends' } },
      { id: 'p-dms', title: 'DMs', subtitle: 'Direct messages & private groups', keywords: 'dm direct messages inbox', icon: <MessageSquare size={15} />, route: { kind: 'dms' } },
      { id: 'p-rules', title: 'Rules', subtitle: 'Community guidelines', keywords: 'rules guidelines', icon: <ScrollText size={15} />, route: { kind: 'rules' } },
      { id: 'p-calendar', title: 'Calendar', subtitle: 'Community events & cups', keywords: 'calendar events schedule tournament', icon: <Calendar size={15} />, route: { kind: 'calendar' } },
      { id: 'p-updates', title: 'Updates', subtitle: 'Official announcements', keywords: 'updates news announcements', icon: <Bell size={15} />, route: { kind: 'updates' } },
      { id: 'p-status', title: 'Status', subtitle: 'Live service health', keywords: 'status network health uptime', icon: <Activity size={15} />, route: { kind: 'status' } },
      { id: 'p-reports', title: 'Games', subtitle: 'Compatibility reports', keywords: 'games reports compatibility works broken', icon: <Gamepad2 size={15} />, route: { kind: 'reports' } },
      { id: 'p-find', title: 'Lobbies', subtitle: 'Live multiplayer rooms', keywords: 'find players lobbies rooms', icon: <Radar size={15} />, route: { kind: 'find-players' } },
      { id: 'p-saves', title: 'Saves', subtitle: 'Cloud save backups & storage', keywords: 'cloud saves backups google drive nextcloud s3', icon: <Cloud size={15} />, route: { kind: 'saves' } },
      { id: 'p-rewards', title: 'Rewards', subtitle: 'Missions, shop, activity & trophies', keywords: 'rewards points missions shop activity trophies', icon: <Gift size={15} />, route: { kind: 'rewards' } },
      { id: 'p-mentions', title: 'Mentions', subtitle: 'Mentions inbox', keywords: 'mentions inbox notifications', icon: <AtSign size={15} />, route: { kind: 'mentions' } },
      { id: 'p-support', title: 'Support tickets', subtitle: 'Get private help from staff', keywords: 'support tickets help', icon: <LifeBuoy size={15} />, route: { kind: 'support' } },
      { id: 'p-guides', title: 'Video guides', subtitle: 'Short tutorials & error fixes in 10 languages', keywords: 'guides videos tutorials install patcher help fix errors rewards 2123 2321 2618', icon: <PlayCircle size={15} />, route: { kind: 'guides' } },
      { id: 'p-voice', title: 'Voice channels', subtitle: 'Voice & video rooms', keywords: 'voice calls audio rooms', icon: <Headphones size={15} />, route: { kind: 'voice' } },
    ];

    if (embeddedStaff() && isStaff) {
      pages.push(
        { id: 'p-staff-chat', title: '#chat', subtitle: 'Staff chat', keywords: 'staff chat lounge', icon: <Shield size={15} />, route: { kind: 'staff', tool: 'staff-chat' } },
        { id: 'p-staff-tickets', title: 'Staff · Tickets', subtitle: 'Support ticket queue', keywords: 'staff tickets queue', icon: <Shield size={15} />, route: { kind: 'staff', tool: 'tickets' } },
        { id: 'p-staff-alerts', title: 'Staff · Alerts', subtitle: 'Moderation alerts', keywords: 'staff alerts', icon: <Shield size={15} />, route: { kind: 'staff', tool: 'alerts' } },
        { id: 'p-staff-logs', title: 'Staff · Activity logs', subtitle: 'Audit & system logs', keywords: 'staff logs audit', icon: <Shield size={15} />, route: { kind: 'staff', tool: 'logs' } },
        { id: 'p-staff-mod', title: 'Staff · Moderation', subtitle: 'Reports & appeals', keywords: 'staff moderation reports', icon: <Shield size={15} />, route: { kind: 'staff', tool: 'moderation' } },
        { id: 'p-staff-roles', title: 'Staff · Roles & permissions', subtitle: 'Role administration', keywords: 'staff roles permissions', icon: <Shield size={15} />, route: { kind: 'staff', tool: 'roles' } },
      );
    }

    for (const p of pages) {
      items.push({ ...p, group: 'Pages' });
    }

    // Permitted channels
    for (const ch of channels) {
      if (ch.name === 'updates' || ch.name === 'rules' || ch.name === 'welcome') continue;
      if (ch.category === 'staff') continue;
      items.push({
        id: `ch-${ch.name}`,
        group: 'Channels',
        title: `#${ch.name}`,
        subtitle: ch.description || ch.category,
        keywords: `${ch.name} ${ch.category} ${ch.description || ''}`,
        icon: ch.private ? <Lock size={15} /> : <Hash size={15} />,
        route: { kind: 'channel', channel: ch.name },
      });
    }

    // Full game catalogue (including unsubscribed games)
    for (const g of catalogue) {
      const subscribed = prefs.subscribedGames.includes(g.id);
      items.push({
        id: `game-${g.id}`,
        group: 'Games',
        title: g.name,
        subtitle: `${g.console}${subscribed ? ' · Subscribed' : ''}`,
        keywords: `${g.name} ${g.console} game openverse`,
        icon: <GameArt src={g.art_url} size={22} />,
        route: { kind: 'game', gameId: g.id },
      });
    }

    return mobileCompanion() ? items.filter((item) => item.route.kind !== 'rewards') : items;
  }, [catalogue, channels, friends, groups, isStaff, prefs.subscribedGames]);

  const results = useMemo(() => {
    const trimmed = query.trim();
    const peopleOnly = trimmed.startsWith('@');
    const needle = (peopleOnly ? trimmed.slice(1) : trimmed).trim().toLowerCase();

    const pool = peopleOnly ? allItems.filter((item) => item.isPeopleOrGroup) : allItems;
    if (!needle) return pool.slice(0, 28);

    return pool
      .filter((item) => {
        const hay = `${item.title} ${item.subtitle || ''} ${item.keywords}`.toLowerCase();
        return hay.includes(needle);
      })
      .sort((a, b) => {
        const aStarts = a.title.toLowerCase().replace(/^[@#]/, '').startsWith(needle) ? 0 : 1;
        const bStarts = b.title.toLowerCase().replace(/^[@#]/, '').startsWith(needle) ? 0 : 1;
        return aStarts - bStarts;
      })
      .slice(0, 32);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!quickSwitcherOpen) return null;

  const selectItem = (item: SwitcherItem) => {
    setRoute(item.route);
    setQuickSwitcherOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) setActiveIndex((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) setActiveIndex((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIndex];
      if (target) selectItem(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setQuickSwitcherOpen(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) setQuickSwitcherOpen(false);
      }}
    >
      <div
        className="modal-dialog"
        ref={dialogRef}
        aria-modal="true"
        role="dialog"
        aria-label={ui("ui.Quick Switcher")}
        onKeyDown={onKeyDown}
        style={{ width: 'min(560px, 100%)', maxHeight: 'min(74vh, 560px)' }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 14px',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <Search size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ui("ui.Jump to a channel, game, page, or type @ for friends & groups...")}
            style={{
              flex: 1,
              minWidth: 0,
              background: 'transparent',
              border: 0,
              outline: 'none',
              fontSize: 14,
              color: 'var(--text-primary)',
            }}
          />
          {query && (
            <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label={ui("ui.Clear search")}>
              <X size={14} />
            </button>
          )}
        </div>

        <div ref={listRef} className="modal-body" style={{ padding: '8px 8px 10px' }}>
          {results.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 16px' }}>
              <Gamepad2 size={22} />
              <strong>{ui("ui.No matches")}</strong>
              <p>{ui("ui.Try a channel name, game title, or prefix with @ to filter friends and private groups.")}</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {results.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-idx={idx}
                    className={`app-nav-item${isActive ? ' is-active' : ''}`}
                    style={{ minHeight: 38, padding: '6px 10px' }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectItem(item)}
                  >
                    <span className="app-nav-item-icon" style={{ width: 22, height: 22 }}>
                      {item.icon}
                    </span>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                      <span className="app-nav-item-label" style={{ fontWeight: 550 }}>
                        {item.title}
                      </span>
                      {item.subtitle && (
                        <span
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.subtitle}
                        </span>
                      )}
                    </span>
                    <span className="badge" style={{ flexShrink: 0 }}>
                      {item.group}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div
          className="modal-foot"
          style={{ justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)', padding: '8px 14px' }}
        >
          <span>{ui("ui.Prefix @ for friends & groups")}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span>{ui("ui.↑↓ Navigate")}</span>
            <span>{ui("ui.↵ Open")}</span>
            <span>{ui("ui.Esc Close")}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
