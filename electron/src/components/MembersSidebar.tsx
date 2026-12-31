import { useInterfaceText } from '../i18n/interfaceText';
import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Copy, Gamepad2, MessageSquare, Shield, User } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { CommunityMember } from '../api/types';
import { platformBridge } from '../platform/bridge';
import { isPakkaAuthor, PAKKA_OFFICIAL_HANDLE, PAKKA_OFFICIAL_ID, UserAvatar } from './BrandIcons';
import { isPlatformChannel, normalizePlatformSlug } from '../utils/channels';
import { useContextMenu, type ContextMenuItem } from './ContextMenu';

type OnlineRoleKey = 'bot' | 'admin' | 'developer' | 'moderator' | 'online';

const ONLINE_GROUPS: Array<{
  key: OnlineRoleKey;
  labelKey: 'members.bot' | 'members.admin' | 'members.developer' | 'members.moderator' | 'members.online';
  colorVar: string;
}> = [
  { key: 'bot', labelKey: 'members.bot', colorVar: 'var(--role-bot)' },
  { key: 'admin', labelKey: 'members.admin', colorVar: 'var(--role-admin)' },
  { key: 'developer', labelKey: 'members.developer', colorVar: 'var(--role-developer)' },
  { key: 'moderator', labelKey: 'members.moderator', colorVar: 'var(--role-moderator)' },
  { key: 'online', labelKey: 'members.online', colorVar: 'var(--role-member)' },
];

function normalizeRole(role?: string): OnlineRoleKey {
  const lower = (role || '').toLowerCase();
  if (lower === 'bot' || lower === 'official') return 'bot';
  if (lower === 'admin') return 'admin';
  if (lower === 'developer' || lower === 'dev') return 'developer';
  if (lower === 'moderator' || lower === 'mod') return 'moderator';
  return 'online';
}

const PAKKA_ROSTER_ENTRY: RosterEntry = {
  account_id: PAKKA_OFFICIAL_ID,
  handle: PAKKA_OFFICIAL_HANDLE,
  role: 'bot',
  status: 'online',
  is_official: true,
};

function isPakkaEntry(entry: RosterEntry): boolean {
  return isPakkaAuthor(entry.account_id, entry.handle, Boolean(entry.is_official) || normalizeRole(entry.role) === 'bot');
}

function mergePakkaEntry(existing: RosterEntry | undefined, incoming: Partial<RosterEntry>): RosterEntry {
  return {
    ...(existing ?? {}),
    account_id: PAKKA_OFFICIAL_ID,
    handle: PAKKA_OFFICIAL_HANDLE,
    role: 'bot',
    status: 'online',
    is_official: true,
    avatar_url: incoming.avatar_url ?? existing?.avatar_url,
    game: incoming.game ?? existing?.game,
    game_activity: incoming.game_activity ?? existing?.game_activity,
    console: incoming.console ?? existing?.console,
    platform: incoming.platform ?? existing?.platform,
    client: incoming.client ?? existing?.client,
  };
}

function isStaffRole(role?: string): boolean {
  return normalizeRole(role) !== 'online';
}

function roleColor(role?: string): string {
  const key = normalizeRole(role);
  return ONLINE_GROUPS.find((g) => g.key === key)?.colorVar ?? 'var(--text-primary)';
}

function isOnlineStatus(status?: string): boolean {
  const s = (status || '').toLowerCase();
  return s === 'online' || s === 'away' || s === 'dnd';
}

const GENERIC_CONSOLE_LABELS = new Set([
  'switch',
  'wii u',
  'wiiu',
  '3ds',
  'wii',
  'ds',
  'nds',
  'ps3',
  'ps4',
  'ps5',
  'xbox',
  'xbox 360',
  'xbox360',
  'x360',
]);

function isGenericConsole(label?: string, platform?: string): boolean {
  const normalized = (label || '').trim().toLowerCase();
  if (!normalized) return true;
  if (GENERIC_CONSOLE_LABELS.has(normalized)) return true;
  const plat = (platform || '').trim().toLowerCase();
  return Boolean(plat && normalized === plat);
}

function normalizeTitleKey(name: string): string {
  return name.toLowerCase().replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim();
}

type RosterEntry = CommunityMember;

export function MembersSidebar() {
  const ui = useInterfaceText();
  const { members, friends, catalogue, channels, route, account, prefs, isStaff, client, setProfilePopover, setRoute, t } = useApp();
  const contextMenu = useContextMenu();
  const [subscribersState, setSubscribersState] = useState<{ key: string; ids: Set<string> } | null>(null);

  const channelScope = useMemo(() => {
    if (route.kind === 'game') {
      return { kind: 'game' as const, gameId: route.gameId, key: `game:${route.gameId}` };
    }
    if (route.kind === 'channel') {
      const slug = normalizePlatformSlug(route.channel);
      if (isPlatformChannel(slug, channels)) {
        return { kind: 'platform' as const, platform: slug, key: `platform:${slug}` };
      }
    }
    return null;
  }, [channels, route]);

  const subscribedGamesKey = prefs.subscribedGames.join(',');
  const subscribedPlatformsKey = prefs.subscribedPlatforms.map(normalizePlatformSlug).join(',');

  useEffect(() => {
    if (!channelScope) {
      setSubscribersState(null);
      return;
    }
    let cancelled = false;
    const req =
      channelScope.kind === 'game'
        ? client.getChannelSubscribers({ game: channelScope.gameId })
        : client.getChannelSubscribers({ platform: channelScope.platform });
    void req
      .then((res) => {
        if (cancelled) return;
        setSubscribersState({
          key: channelScope.key,
          ids: new Set(Array.isArray(res?.account_ids) ? res.account_ids : []),
        });
      })
      .catch(() => {
        if (cancelled) return;
        setSubscribersState({ key: channelScope.key, ids: new Set() });
      });
    return () => {
      cancelled = true;
    };
  }, [channelScope, client, members, subscribedGamesKey, subscribedPlatformsKey]);

  const catalogueByTitle = useMemo(() => {
    const map = new Map<string, (typeof catalogue)[number]>();
    for (const item of catalogue) {
      map.set(normalizeTitleKey(item.name), item);
    }
    return map;
  }, [catalogue]);

  const mergedRoster = useMemo<RosterEntry[]>(() => {
    const byId = new Map<string, RosterEntry>();

    for (const m of members) {
      if (isPakkaEntry(m)) {
        byId.set(PAKKA_OFFICIAL_ID, mergePakkaEntry(byId.get(PAKKA_OFFICIAL_ID), m));
        continue;
      }
      if (m.status === 'invisible') continue;
      byId.set(m.account_id, { ...m });
    }

    for (const f of friends) {
      const handle = f.handle || f.display_name || f.account_id;
      if (Boolean(f.is_official) || isPakkaAuthor(f.account_id, f.handle || f.display_name)) {
        byId.set(
          PAKKA_OFFICIAL_ID,
          mergePakkaEntry(byId.get(PAKKA_OFFICIAL_ID), {
            account_id: f.account_id,
            handle: f.handle || f.display_name,
            avatar_url: f.avatar_url,
            game: f.online ? f.title_name : undefined,
            game_activity: f.online ? f.game_activity : undefined,
            console: f.online ? (f.label || f.platform) : undefined,
            platform: f.online ? f.platform : undefined,
            client: f.online ? f.client : undefined,
          }),
        );
        continue;
      }
      const existing = byId.get(f.account_id);
      if (existing) {
        if (!existing.avatar_url && f.avatar_url) existing.avatar_url = f.avatar_url;
        if (f.online && !isOnlineStatus(existing.status)) {
          existing.status = f.status && f.status !== 'invisible' && f.status !== 'offline' ? f.status : 'online';
        }
        if (!existing.game && f.online && f.title_name) existing.game = f.title_name;
        if (!existing.game_activity && f.online && f.game_activity) existing.game_activity = f.game_activity;
        const friendConsole = f.online ? (f.label || f.platform) : undefined;
        if (
          friendConsole &&
          (!existing.console ||
            (isGenericConsole(existing.console, existing.platform) &&
              !isGenericConsole(friendConsole, f.platform)))
        ) {
          existing.console = friendConsole;
        }
        if (!existing.platform && f.online && f.platform) existing.platform = f.platform;
        if (
          f.online &&
          f.client &&
          (!existing.client || isGenericConsole(existing.client, existing.platform))
        ) {
          existing.client = f.client;
        }
      } else {
        byId.set(f.account_id, {
          account_id: f.account_id,
          handle,
          avatar_url: f.avatar_url,
          role: 'member',
          status: f.online ? (f.status && f.status !== 'invisible' ? f.status : 'online') : 'offline',
          game: f.online ? f.title_name : undefined,
          game_activity: f.online ? f.game_activity : undefined,
          console: f.online ? (f.label || f.platform) : undefined,
          platform: f.online ? f.platform : undefined,
          client: f.online ? f.client : undefined,
        });
      }
    }

    if (!byId.has(PAKKA_OFFICIAL_ID)) {
      byId.set(PAKKA_OFFICIAL_ID, { ...PAKKA_ROSTER_ENTRY });
    }

    return Array.from(byId.values());
  }, [members, friends]);

  const normalizedSubscribedPlatforms = useMemo(
    () => new Set(prefs.subscribedPlatforms.map(normalizePlatformSlug)),
    [prefs.subscribedPlatforms],
  );

  const visibleRoster = useMemo<RosterEntry[]>(() => {
    if (!channelScope) return mergedRoster;
    const subIds = subscribersState?.key === channelScope.key ? subscribersState.ids : null;
    const viewerSubscribed =
      channelScope.kind === 'game'
        ? prefs.subscribedGames.includes(channelScope.gameId)
        : normalizedSubscribedPlatforms.has(channelScope.platform);

    return mergedRoster.filter((entry) => {
      if (isStaffRole(entry.role)) return true;
      if (account?.account_id && entry.account_id === account.account_id) {
        return viewerSubscribed;
      }
      return Boolean(subIds?.has(entry.account_id));
    });
  }, [
    mergedRoster,
    channelScope,
    subscribersState,
    account?.account_id,
    prefs.subscribedGames,
    normalizedSubscribedPlatforms,
  ]);

  const { onlineBuckets, offlineList } = useMemo(() => {
    const onlineBuckets: Record<OnlineRoleKey, RosterEntry[]> = {
      bot: [],
      admin: [],
      developer: [],
      moderator: [],
      online: [],
    };
    const offlineList: RosterEntry[] = [];

    for (const entry of visibleRoster) {
      if (isOnlineStatus(entry.status)) {
        onlineBuckets[normalizeRole(entry.role)].push(entry);
      } else {
        offlineList.push(entry);
      }
    }

    for (const key of Object.keys(onlineBuckets) as OnlineRoleKey[]) {
      onlineBuckets[key].sort((a, b) => a.handle.localeCompare(b.handle));
    }
    offlineList.sort((a, b) => {
      const rank = (r?: string) => {
        const k = normalizeRole(r);
        if (k === 'bot') return 0;
        if (k === 'admin') return 1;
        if (k === 'developer') return 2;
        if (k === 'moderator') return 3;
        return 4;
      };
      const diff = rank(a.role) - rank(b.role);
      return diff !== 0 ? diff : a.handle.localeCompare(b.handle);
    });

    return { onlineBuckets, offlineList };
  }, [visibleRoster]);

  const openPopover = (m: RosterEntry) => {
    setProfilePopover({
      accountId: m.account_id,
      fallbackHandle: m.handle,
      fallbackAvatarUrl: m.avatar_url,
      role: m.role,
      status: m.status,
      game: m.game,
      gameActivity: m.game_activity,
      console: m.console,
    });
  };

  const openMemberMenu = (
    e: React.MouseEvent,
    m: RosterEntry,
    gameCat?: (typeof catalogue)[number],
  ) => {
    const isPakka = isPakkaEntry(m);
    const isSelf = Boolean(account?.account_id && m.account_id === account.account_id);
    const cleanHandle = isPakka ? PAKKA_OFFICIAL_HANDLE : m.handle.replace(/^@+/, '');
    const mention = `@${cleanHandle}`;
    const items: ContextMenuItem[] = [
      {
        id: 'mem-profile',
        label: 'View profile',
        icon: <User size={14} />,
        onSelect: () => openPopover(m),
      },
    ];
    if (!isSelf && !isPakka) {
      items.push({
        id: 'mem-dm',
        label: 'Send message',
        icon: <MessageSquare size={14} />,
        onSelect: () => setRoute({ kind: 'dms', peer: m.account_id }),
      });
    }
    items.push({
      id: 'mem-copy-handle',
      label: `Copy ${mention}`,
      icon: <Copy size={14} />,
      onSelect: () => {
        void platformBridge.copyText(mention);
      },
    });
    if (gameCat && gameCat.verse_url) {
      items.push(
        { kind: 'separator' },
        {
          id: 'mem-game',
          label: `Open ${gameCat.name} channel`,
          icon: <Gamepad2 size={14} />,
          onSelect: () => setRoute({ kind: 'game', gameId: gameCat.id }),
        },
      );
    }
    if (isStaff && !isSelf && !isPakka) {
      items.push(
        { kind: 'separator' },
        {
          id: 'mem-mod',
          label: 'Inspect & Moderate',
          icon: <Shield size={14} />,
          onSelect: () => openPopover(m),
        },
      );
    }
    contextMenu.open(e, items);
  };

  return (
    <aside className="app-members" aria-label={ui("ui.Members")}>
      {visibleRoster.length === 0 ? (
        <div className="empty-state" style={{ padding: '24px 12px' }}>
          <strong>{channelScope ? ui("ui.No channel members") : ui("ui.No members")}</strong>
          <p>
            {channelScope
              ? ui("ui.No members have added this channel yet.")
              : ui("ui.Community members and friends will appear here.")}
          </p>
        </div>
      ) : (
        <>
          {ONLINE_GROUPS.map(({ key, labelKey, colorVar }) => {
            const list = onlineBuckets[key];
            if (list.length === 0) return null;
            return (
              <div key={key} className="app-members-section">
                <div className="app-members-group-title">
                  {t(labelKey)} — {list.length}
                </div>
                {list.map((m) => {
                  const isPakka = isPakkaEntry(m);
                  const isBot = key === 'bot';
                  const gameText = m.game ? (m.console ? `${m.game} (${m.console})` : m.game) : '';
                  const gameCat = m.game ? catalogueByTitle.get(normalizeTitleKey(m.game)) : undefined;
                  return (
                    <div
                      key={m.account_id}
                      role="button"
                      tabIndex={0}
                      className="app-member-row"
                      onClick={() => openPopover(m)}
                      onContextMenu={(e) => openMemberMenu(e, m, gameCat)}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          openPopover(m);
                        }
                      }}
                    >
                      <UserAvatar
                        label={isPakka ? PAKKA_OFFICIAL_HANDLE : m.handle}
                        url={m.avatar_url}
                        size={28}
                        status={m.status}
                        isPakka={isPakka}
                      />
                      <span className="app-member-info">
                        <span className="app-member-name-row">
                          <span
                            className="app-member-name"
                            style={{ color: key === 'online' ? 'var(--text-primary)' : colorVar }}
                          >
                            {isPakka ? PAKKA_OFFICIAL_HANDLE : m.handle.replace(/^@+/, '')}
                          </span>
                          {isBot && (
                            <span className="app-member-bot-badge" title={ui("ui.Verified official OpenPak bot")}>
                              <BadgeCheck size={10} />
                              {ui("ui.BOT")}
                            </span>
                          )}
                        </span>
                        {m.game ? (
                          <div className="app-member-game">
                            {gameCat && gameCat.verse_url ? (
                              <button
                                type="button"
                                className="app-member-game-link"
                                title={`Open ${gameCat.name} channel`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRoute({ kind: 'game', gameId: gameCat.id });
                                }}
                              >
                                {gameText}
                              </button>
                            ) : (
                              <span className="app-member-game-text" title={gameText}>
                                {gameText}
                              </span>
                            )}
                          </div>
                        ) : m.console ? (
                          <div className="app-member-game">
                            <span className="app-member-game-text" title={`Online on ${m.console}`}>
                              {ui("ui.Online on")} {m.console}
                            </span>
                          </div>
                        ) : null}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}

          {offlineList.length > 0 && (
            <div className="app-members-section">
              <div className="app-members-group-title">
                {t('members.offline')} — {offlineList.length}
              </div>
              {offlineList.map((m) => {
                const roleKey = normalizeRole(m.role);
                return (
                  <button
                    key={m.account_id}
                    type="button"
                    className="app-member-row is-offline"
                    onClick={() => openPopover(m)}
                    onContextMenu={(e) => openMemberMenu(e, m)}
                  >
                    <UserAvatar
                      label={m.handle}
                      url={m.avatar_url}
                      size={28}
                      status="offline"
                    />
                    <span className="app-member-info">
                      <span
                        className="app-member-name"
                        style={{ color: roleKey === 'online' ? 'var(--text-secondary)' : roleColor(m.role) }}
                      >
                        {m.handle.replace(/^@+/, '')}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
