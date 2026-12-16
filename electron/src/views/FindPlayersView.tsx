import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Gamepad2,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import type { CatalogueGame, FindPlayersRoom, FindPlayersSnapshot, Friend } from '../api/types';
import { GameArt, UserAvatar } from '../components/BrandIcons';
import { useApp } from '../state/AppContext';
import './gaming.css';

interface ActiveGameRow {
  title: string;
  console: string;
  network: string;
  players?: number;
  rooms: FindPlayersRoom[];
}

interface MatchedGameRow extends ActiveGameRow {
  key: string;
  system: string;
  catalogueGame?: CatalogueGame;
  friends: Friend[];
  publicSpots: number;
}

const NETWORK_TILES: Array<{ id: string; label: string; aliases?: string[] }> = [
  { id: '', label: 'All networks' },
  { id: 'switch', label: 'Switch' },
  { id: 'wiiu', label: 'Wii U' },
  { id: '3ds', label: '3DS' },
  { id: 'wii', label: 'Wii' },
  { id: 'ds', label: 'DS' },
  { id: 'ps3', label: 'PS3' },
  { id: 'ps4', label: 'PS4' },
  { id: 'xbox', label: 'Xbox' },
  { id: 'xbox360', label: 'Xbox 360', aliases: ['x360'] },
];

const SYSTEM_LABELS: Record<string, string> = {
  switch: 'Switch',
  wiiu: 'Wii U',
  '3ds': '3DS',
  wii: 'Wii',
  ds: 'DS',
  ps3: 'PS3',
  ps4: 'PS4',
  ps5: 'PS5',
  xbox: 'Xbox',
  xbox360: 'Xbox 360',
  x360: 'Xbox 360',
};

function canonicalNetwork(net: string): string {
  const lower = net.toLowerCase();
  if (lower === 'x360') return 'xbox360';
  return lower;
}

function networkLabel(net: string): string {
  return SYSTEM_LABELS[net.toLowerCase()] || net.toUpperCase();
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function buildActiveGames(snapshot: FindPlayersSnapshot): ActiveGameRow[] {
  const rows = new Map<string, ActiveGameRow>();

  for (const g of snapshot.playing ?? []) {
    if (g.players && g.players > 0) {
      const net = canonicalNetwork(g.network);
      rows.set(`${net}:${norm(g.title)}`, {
        title: g.title,
        console: g.console,
        network: net,
        players: g.players,
        rooms: [],
      });
    }
  }

  // Room feeds currently come from Switch; merge onto playing rows using exact normalized key.
  for (const g of snapshot.games ?? []) {
    if (!g.available) continue;
    const rooms = (g.rooms ?? []).filter((r) => Array.isArray(r.players) && r.players.length > 0);
    if (!rooms.length) continue;
    const key = `switch:${norm(g.title)}`;
    const existing = rows.get(key) ?? {
      title: g.title,
      network: 'switch',
      console: 'Switch',
      rooms: [],
    };
    rows.set(key, { ...existing, rooms });
  }

  return Array.from(rows.values()).sort(
    (a, b) =>
      (b.players ?? 0) - (a.players ?? 0) ||
      b.rooms.length - a.rooms.length ||
      a.title.localeCompare(b.title),
  );
}

export function FindPlayersView() {
  const { client, account, friends, catalogue, setRoute, setProfilePopover } = useApp();

  const [snapshot, setSnapshot] = useState<FindPlayersSnapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const [network, setNetwork] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'friends' | 'spots'>('all');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

  const fetchLobbies = useCallback(
    async (background = false) => {
      if (background) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await client.getLobbies();
        setSnapshot(data);
        setFailed(false);
        setUpdatedAt(new Date());
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client],
  );

  useEffect(() => {
    let alive = true;
    let pending = false;

    const poll = async (background: boolean) => {
      if (!alive || pending) return;
      if (background && document.hidden) return;
      pending = true;
      try {
        await fetchLobbies(background);
      } finally {
        pending = false;
      }
    };

    void poll(false);
    const timer = window.setInterval(() => {
      void poll(true);
    }, 10000);

    const onVis = () => {
      if (!document.hidden) void poll(true);
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [fetchLobbies]);

  const networkCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!snapshot?.networks) return counts;
    for (const [k, v] of Object.entries(snapshot.networks)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        const canon = canonicalNetwork(k);
        counts[canon] = (counts[canon] ?? 0) + v;
      }
    }
    return counts;
  }, [snapshot]);

  const totalConnected = useMemo(() => {
    if (typeof snapshot?.online === 'number') return snapshot.online;
    const sum = Object.values(networkCounts).reduce((a, b) => a + b, 0);
    return sum > 0 ? sum : undefined;
  }, [networkCounts, snapshot?.online]);

  const allGames = useMemo(() => (snapshot ? buildActiveGames(snapshot) : []), [snapshot]);

  const matchedGames = useMemo<MatchedGameRow[]>(() => {
    const myId = account?.account_id ?? '';
    return allGames
      .map((g) => {
        const system = g.console || networkLabel(g.network);
        const catalogueGame = catalogue.find(
          (c) => norm(c.name) === norm(g.title) && norm(c.console) === norm(system),
        );
        const gameFriends = friends.filter(
          (f) =>
            Boolean(f.handle) &&
            ((f.title_name &&
              norm(f.title_name) === norm(g.title) &&
              canonicalNetwork(f.namespace || '') === g.network) ||
              g.rooms.some((r) => r.players.includes(f.account_id))),
        );
        // Never count private rooms toward public open spots.
        const publicSpots = g.rooms.reduce(
          (sum, r) => sum + (r.private ? 0 : Math.max(0, r.capacity - r.players.length)),
          0,
        );
        void myId;
        return {
          ...g,
          key: `${g.network}:${norm(g.title)}`,
          system,
          catalogueGame,
          friends: gameFriends,
          publicSpots,
        };
      })
      .filter((g) => {
        if (network && g.network !== network) return false;
        if (query.trim() && !g.title.toLowerCase().includes(query.trim().toLowerCase())) return false;
        if (filter === 'friends' && g.friends.length === 0) return false;
        if (filter === 'spots' && g.publicSpots === 0) return false;
        return true;
      })
      .sort(
        (a, b) =>
          b.friends.length - a.friends.length ||
          Number(b.publicSpots > 0) - Number(a.publicSpots > 0) ||
          (b.players ?? 0) - (a.players ?? 0) ||
          b.rooms.length - a.rooms.length ||
          a.title.localeCompare(b.title),
      );
  }, [account?.account_id, allGames, catalogue, filter, friends, network, query]);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const openFriendProfile = (friend: Friend, gameTitle?: string) => {
    setProfilePopover({
      accountId: friend.account_id,
      fallbackHandle: friend.handle || friend.display_name || 'Friend',
      fallbackAvatarUrl: friend.avatar_url ?? null,
      status: friend.status || (friend.online ? 'online' : 'offline'),
      game: friend.title_name || gameTitle,
    });
  };

  const unavailableFeeds = (snapshot?.games ?? []).filter((g) => !g.available).length;
  const totalRooms = matchedGames.reduce((sum, g) => sum + g.rooms.length, 0);

  return (
    <section className="gm-view" aria-label="Find players">
      <div className="gm-toolbar">
        <label className="gm-search-box">
          <Search size={14} />
          <input
            type="search"
            aria-label="Search active games"
            placeholder="Search active games…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

        <div className="gm-filter-row" role="group" aria-label="Game filters">
          {(
            [
              ['all', 'All games'],
              ['friends', 'With friends'],
              ['spots', 'Public spots'],
            ] as const
          ).map(([id, text]) => (
            <button
              key={id}
              type="button"
              className={`chip ${filter === id ? 'is-active' : ''}`}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {text}
            </button>
          ))}
        </div>

        <div className="gm-toolbar-spacer" />

        <button
          type="button"
          className="icon-btn"
          title="Refresh live activity"
          aria-label="Refresh live activity"
          disabled={loading || refreshing}
          onClick={() => void fetchLobbies(true)}
        >
          <RefreshCw size={15} className={refreshing ? 'gm-spin' : ''} />
        </button>
      </div>

      <div className="gm-scroll">
        <div className="gm-inner">
          {loading && !snapshot ? (
            <div className="empty-state" role="status">
              <RefreshCw size={22} className="gm-spin" />
              <strong>Checking live network activity…</strong>
              <p>Fetching connected player counts and live game rooms.</p>
            </div>
          ) : failed && !snapshot ? (
            <div className="empty-state" role="alert">
              <AlertCircle size={24} />
              <strong>Couldn’t load network activity</strong>
              <p>Check your connection and try refreshing.</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void fetchLobbies(false)}
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              <div className="gm-section-head">
                <h3>Connected players</h3>
                <small>
                  {updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : 'Live'}
                </small>
              </div>

              <div className="gm-net-grid" role="group" aria-label="Filter by console network">
                {NETWORK_TILES.map((tile) => {
                  const count = tile.id === '' ? totalConnected : (networkCounts[tile.id] ?? 0);
                  const isActive = network === tile.id;
                  const isZero = tile.id !== '' && (count ?? 0) === 0;
                  return (
                    <button
                      key={tile.id || 'all'}
                      type="button"
                      className={`gm-net-tile ${isActive ? 'is-active' : ''} ${isZero ? 'is-zero' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => setNetwork(isActive && tile.id !== '' ? '' : tile.id)}
                    >
                      <span className="gm-net-tile-label">{tile.label}</span>
                      <span className="gm-net-tile-count">
                        {count !== undefined ? count.toLocaleString() : '–'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="gm-section-head">
                <h3>Currently played games</h3>
                <small>
                  {matchedGames.length} {matchedGames.length === 1 ? 'game' : 'games'} · {totalRooms}{' '}
                  {totalRooms === 1 ? 'room' : 'rooms'}
                </small>
              </div>

              {snapshot && (!snapshot.playing || unavailableFeeds > 0 || !snapshot.games.length) && (
                <div className="gm-banner is-warn" role="status">
                  <AlertCircle size={15} />
                  <span className="gm-banner-text">
                    {!snapshot.playing ? 'Player totals unavailable. ' : ''}
                    {unavailableFeeds > 0 || !snapshot.games.length
                      ? 'Some room feeds are temporarily unavailable.'
                      : ''}
                  </span>
                </div>
              )}

              {matchedGames.length === 0 ? (
                <div className="empty-state">
                  <Gamepad2 size={24} />
                  <strong>
                    {query.trim()
                      ? 'No games match your search'
                      : filter === 'friends'
                        ? 'No friends in active games'
                        : filter === 'spots'
                          ? 'No public open spots'
                          : 'No active titles reported'}
                  </strong>
                  <p>
                    {network
                      ? `No active players reported on ${networkLabel(network)} right now.`
                      : 'Live rooms and online sessions will appear here automatically.'}
                  </p>
                </div>
              ) : (
                <div className="gm-game-list">
                  {matchedGames.map((g) => {
                    const hasRooms = g.rooms.length > 0;
                    const expanded = expandedKeys.has(g.key);

                    const headerContent = (
                      <>
                        <GameArt src={g.catalogueGame?.art_url} size={36} radius={7} />
                        <div className="gm-game-info">
                          <div className="gm-game-title-row">
                            <span className="gm-game-title">{g.title}</span>
                            <span className="badge">{g.system}</span>
                            {g.publicSpots > 0 && (
                              <span className="badge badge-teal">
                                {g.publicSpots} public {g.publicSpots === 1 ? 'spot' : 'spots'}
                              </span>
                            )}
                          </div>
                          <div className="gm-game-sub">
                            <span>
                              {g.rooms.length > 0
                                ? `${g.rooms.length} ${g.rooms.length === 1 ? 'active room' : 'active rooms'}`
                                : 'No rooms reported'}
                            </span>
                            {g.friends.length > 0 && (
                              <span>
                                · {g.friends.length} {g.friends.length === 1 ? 'friend' : 'friends'} playing
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="gm-game-right">
                          {g.players !== undefined && (
                            <span className="gm-live-count">
                              <Users size={13} />
                              {g.players}
                            </span>
                          )}
                          {hasRooms && (
                            <ChevronDown
                              size={16}
                              className={`gm-chevron ${expanded ? 'is-open' : ''}`}
                            />
                          )}
                        </div>
                      </>
                    );

                    return (
                      <article className="gm-game-card" key={g.key}>
                        {hasRooms ? (
                          <button
                            type="button"
                            className="gm-game-top gm-game-top-btn"
                            aria-expanded={expanded}
                            onClick={() => toggleExpand(g.key)}
                          >
                            {headerContent}
                          </button>
                        ) : (
                          <div className="gm-game-top">{headerContent}</div>
                        )}

                        {g.friends.length > 0 && (
                          <div className="gm-game-friends">
                            {g.friends.map((f) => (
                              <button
                                key={f.account_id}
                                type="button"
                                className="gm-friend-pill"
                                onClick={() => openFriendProfile(f, g.title)}
                              >
                                @{f.handle}
                              </button>
                            ))}
                          </div>
                        )}

                        {hasRooms && expanded && (
                          <div className="gm-room-list">
                            {g.rooms.map((room, roomIdx) => {
                              const isPrivate = room.private === true;
                              const openSeats = isPrivate
                                ? 0
                                : Math.max(0, room.capacity - room.players.length);

                              const visibleSlots = room.players
                                .map((id, slotIdx) => {
                                  const isSelf = id === 'self' || (Boolean(account?.account_id) && id === account?.account_id);
                                  const friend = id
                                    ? friends.find((f) => f.account_id === id)
                                    : undefined;

                                  // Strict privacy: never expose non-friend slots in private rooms.
                                  if (isPrivate && !isSelf && !friend?.handle) {
                                    return null;
                                  }

                                  return {
                                    key: `${roomIdx}-${slotIdx}`,
                                    isSelf,
                                    friend,
                                    label: isSelf
                                      ? 'You'
                                      : friend?.handle
                                        ? `@${friend.handle}`
                                        : `Player ${slotIdx + 1}`,
                                  };
                                })
                                .filter((slot): slot is NonNullable<typeof slot> => slot !== null);

                              return (
                                <div className="gm-room-row" key={roomIdx}>
                                  <div className="gm-room-head">
                                    <span className="gm-room-label">
                                      {isPrivate ? <Lock size={13} /> : <Users size={13} />}
                                      {isPrivate ? 'Private' : 'Public'} room {roomIdx + 1}
                                      {isPrivate && <span className="badge">Private</span>}
                                    </span>
                                    <span className="gm-room-occupancy">
                                      {openSeats > 0 && (
                                        <span className="badge badge-teal">
                                          {openSeats} open
                                        </span>
                                      )}
                                      <span>
                                        {room.players.length}/{room.capacity}
                                      </span>
                                    </span>
                                  </div>

                                  {visibleSlots.length > 0 ? (
                                    <div className="gm-roster">
                                      {visibleSlots.map((slot) =>
                                        slot.friend && !slot.isSelf ? (
                                          <button
                                            key={slot.key}
                                            type="button"
                                            className="gm-roster-slot is-friend"
                                            onClick={() => openFriendProfile(slot.friend!, g.title)}
                                          >
                                            <UserAvatar
                                              label={slot.label}
                                              url={slot.friend.avatar_url}
                                              size={18}
                                            />
                                            <span>{slot.label}</span>
                                          </button>
                                        ) : (
                                          <span
                                            key={slot.key}
                                            className={`gm-roster-slot ${slot.isSelf ? 'is-self' : ''}`}
                                          >
                                            <UserAvatar
                                              label={slot.label}
                                              url={slot.isSelf ? account?.avatar_url : null}
                                              size={18}
                                            />
                                            <span>{slot.label}</span>
                                          </span>
                                        ),
                                      )}
                                    </div>
                                  ) : isPrivate ? (
                                    <span className="gm-room-privacy-note">
                                      Private room roster hidden ({room.players.length}/{room.capacity} occupied)
                                    </span>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {g.catalogueGame && (
                          <div className="gm-game-foot">
                            <span className="gm-game-sub">
                              {hasRooms
                                ? expanded
                                  ? 'Showing live server-reported rooms'
                                  : 'Click card to inspect live rooms'
                                : 'Live player count reported'}
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                setRoute({ kind: 'game', gameId: g.catalogueGame!.id })
                              }
                            >
                              <MessageSquare size={13} />
                              OpenVerse community
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
