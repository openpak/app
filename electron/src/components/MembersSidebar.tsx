import { useMemo } from 'react';
import { Gamepad2, Radio } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { CommunityMember } from '../api/types';
import { UserAvatar } from './BrandIcons';

type OnlineRoleKey = 'admin' | 'developer' | 'moderator' | 'online';

const ONLINE_GROUPS: Array<{ key: OnlineRoleKey; label: string; colorVar: string }> = [
  { key: 'admin', label: 'Admin', colorVar: 'var(--role-admin)' },
  { key: 'developer', label: 'Developer', colorVar: 'var(--role-developer)' },
  { key: 'moderator', label: 'Moderator', colorVar: 'var(--role-moderator)' },
  { key: 'online', label: 'Online', colorVar: 'var(--role-member)' },
];

function normalizeRole(role?: string): OnlineRoleKey {
  const lower = (role || '').toLowerCase();
  if (lower === 'admin') return 'admin';
  if (lower === 'developer' || lower === 'dev') return 'developer';
  if (lower === 'moderator' || lower === 'mod') return 'moderator';
  return 'online';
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

type RosterEntry = CommunityMember;

export function MembersSidebar() {
  const { members, friends, catalogue, setProfilePopover, setRoute } = useApp();

  const catalogueByTitle = useMemo(() => {
    const map = new Map<string, (typeof catalogue)[number]>();
    for (const item of catalogue) {
      map.set(item.name.toLowerCase(), item);
    }
    return map;
  }, [catalogue]);

  const mergedRoster = useMemo<RosterEntry[]>(() => {
    const byId = new Map<string, RosterEntry>();

    for (const m of members) {
      if (m.status === 'invisible') continue;
      byId.set(m.account_id, { ...m });
    }

    for (const f of friends) {
      const existing = byId.get(f.account_id);
      const handle = f.handle || f.display_name || f.account_id;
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

    return Array.from(byId.values());
  }, [members, friends]);

  const { activePlaying, onlineBuckets, offlineList } = useMemo(() => {
    const onlineBuckets: Record<OnlineRoleKey, RosterEntry[]> = {
      admin: [],
      developer: [],
      moderator: [],
      online: [],
    };
    const offlineList: RosterEntry[] = [];
    const activePlaying: RosterEntry[] = [];

    for (const entry of mergedRoster) {
      if (isOnlineStatus(entry.status)) {
        onlineBuckets[normalizeRole(entry.role)].push(entry);
        if (entry.game && entry.game.trim().length > 0) {
          activePlaying.push(entry);
        }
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
        if (k === 'admin') return 0;
        if (k === 'developer') return 1;
        if (k === 'moderator') return 2;
        return 3;
      };
      const diff = rank(a.role) - rank(b.role);
      return diff !== 0 ? diff : a.handle.localeCompare(b.handle);
    });
    activePlaying.sort((a, b) => {
      const aLobby = a.game_activity === 'lobby' ? 0 : 1;
      const bLobby = b.game_activity === 'lobby' ? 0 : 1;
      if (aLobby !== bLobby) return aLobby - bLobby;
      return a.handle.localeCompare(b.handle);
    });

    return { activePlaying, onlineBuckets, offlineList };
  }, [mergedRoster]);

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

  return (
    <aside className="app-members" aria-label="Members">
      {mergedRoster.length === 0 ? (
        <div className="empty-state" style={{ padding: '24px 12px' }}>
          <strong>No members</strong>
          <p>Community members and friends will appear here.</p>
        </div>
      ) : (
        <>
          {activePlaying.length > 0 && (
            <div className="app-members-section">
              <div className="app-members-group-title app-members-activity-title">
                <Radio size={11} style={{ color: 'var(--teal)' }} />
                <span>Activity — {activePlaying.length}</span>
              </div>
              <div className="app-activity-list">
                {activePlaying.map((m) => {
                  const cat = m.game ? catalogueByTitle.get(m.game.toLowerCase()) : undefined;
                  const isLobby = m.game_activity === 'lobby';
                  const consoleLabel = m.console || cat?.console;
                  return (
                    <div
                      key={`act-${m.account_id}`}
                      className="app-activity-card"
                      role="button"
                      tabIndex={0}
                      onClick={() => openPopover(m)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openPopover(m);
                        }
                      }}
                    >
                      <div className="app-activity-head">
                        <UserAvatar
                          label={m.handle}
                          url={m.avatar_url}
                          size={22}
                          status={m.status}
                        />
                        <span
                          className="app-activity-user"
                          style={{
                            color: normalizeRole(m.role) === 'online' ? 'var(--text-primary)' : roleColor(m.role),
                          }}
                        >
                          @{m.handle}
                        </span>
                        <span className={`badge ${isLobby ? 'badge-teal' : ''}`} style={{ fontSize: 9.5, padding: '0 5px', flexShrink: 0 }}>
                          {isLobby ? 'In lobby' : 'Playing'}
                        </span>
                      </div>
                      <div className="app-activity-game">
                        {cat?.art_url ? (
                          <img src={cat.art_url} alt="" className="app-activity-art" />
                        ) : (
                          <span className="app-activity-art-fallback">
                            <Gamepad2 size={13} />
                          </span>
                        )}
                        <div className="app-activity-game-meta">
                          <span className="app-activity-game-name">{m.game}</span>
                          {consoleLabel && <span className="app-activity-game-sub">{consoleLabel}</span>}
                        </div>
                        {cat?.verse_url && (
                          <button
                            type="button"
                            className="app-activity-jump"
                            title={`Open ${cat.name} community`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setRoute({ kind: 'game', gameId: cat.id });
                            }}
                          >
                            View
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {ONLINE_GROUPS.map(({ key, label, colorVar }) => {
            const list = onlineBuckets[key];
            if (list.length === 0) return null;
            return (
              <div key={key} className="app-members-section">
                <div className="app-members-group-title">
                  {label} — {list.length}
                </div>
                {list.map((m) => {
                  const activityLabel =
                    m.game_activity === 'lobby'
                      ? 'In lobby'
                      : m.game_activity === 'connected'
                        ? 'Playing'
                        : null;
                  return (
                    <button
                      key={m.account_id}
                      type="button"
                      className="app-member-row"
                      onClick={() => openPopover(m)}
                    >
                      <UserAvatar
                        label={m.handle}
                        url={m.avatar_url}
                        size={28}
                        status={m.status}
                      />
                      <span className="app-member-info">
                        <span
                          className="app-member-name"
                          style={{ color: key === 'online' ? 'var(--text-primary)' : colorVar }}
                        >
                          @{m.handle}
                        </span>
                        {(m.game || m.console) && (
                          <span className="app-member-game" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Gamepad2 size={11} style={{ flexShrink: 0, opacity: 0.8 }} />
                            {m.game ? (
                              <>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {m.game}
                                </span>
                                {m.console && (
                                  <span style={{ opacity: 0.75, flexShrink: 0 }}>
                                    · {m.console}
                                  </span>
                                )}
                                {activityLabel && (
                                  <span
                                    className={`badge ${m.game_activity === 'lobby' ? 'badge-teal' : ''}`}
                                    style={{ padding: '0 4px', fontSize: 10, flexShrink: 0 }}
                                  >
                                    {activityLabel}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                Online on {m.console}
                              </span>
                            )}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}

          {offlineList.length > 0 && (
            <div className="app-members-section">
              <div className="app-members-group-title">
                Offline — {offlineList.length}
              </div>
              {offlineList.map((m) => {
                const roleKey = normalizeRole(m.role);
                return (
                  <button
                    key={m.account_id}
                    type="button"
                    className="app-member-row is-offline"
                    onClick={() => openPopover(m)}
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
                        @{m.handle}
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
