import { type CSSProperties, useCallback, useEffect, useMemo, useState } from 'react';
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
import type {
  CatalogueGame,
  FindPlayersActivePlayer,
  FindPlayersRoom,
  FindPlayersRoomMember,
  FindPlayersSnapshot,
  Friend,
} from '../api/types';
import { GameArt, UserAvatar } from '../components/BrandIcons';
import { useApp } from '../state/AppContext';
import { resolveLobbyTheme } from '../styles/lobbyThemes';
import './gaming.css';

interface ActiveGameRow {
  title: string;
  console: string;
  network: string;
  titleId?: string;
  players?: number;
  rooms: FindPlayersRoom[];
  activePlayers: FindPlayersActivePlayer[];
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

const EMULATOR_LABELS: Record<string, string> = {
  harbor: 'Harbor',
  lemonx: 'LemoNX',
  ryujinx: 'Ryujinx',
  eden: 'Eden',
  citron: 'Citron',
  quay: 'Quay',
  marina: 'Marina',
  pier: 'Pier',
  wharf: 'Wharf',
  berth: 'Berth',
  cemu: 'Cemu',
  azahar: 'Azahar',
  dolphin: 'Dolphin',
  melonds: 'melonDS',
  xemu: 'xemu',
  xenia: 'Xenia',
  pcsx2: 'PCSX2',
  rpcs3: 'RPCS3',
  ppsspp: 'PPSSPP',
  vita3k: 'Vita3K',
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

function formatClientName(client?: string): string {
  const trimmed = (client || '').trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  return EMULATOR_LABELS[lower] || SYSTEM_LABELS[lower] || trimmed[0].toUpperCase() + trimmed.slice(1);
}

function hasDistinctClient(ap: FindPlayersActivePlayer, consoleName: string, net: string): boolean {
  const client = (ap.client || '').trim();
  return Boolean(client && norm(client) !== norm(consoleName) && norm(client) !== norm(networkLabel(net)));
}

function playerConsoleLabel(ap: FindPlayersActivePlayer, net: string): string {
  const client = (ap.client || '').trim();
  return client ? formatClientName(client) : networkLabel(net);
}

function clientTag(ap: FindPlayersActivePlayer, consoleName: string, net: string): string | null {
  const os = (ap.os || '').trim();
  const cleanClient = hasDistinctClient(ap, consoleName, net) ? formatClientName(ap.client) : '';
  if (cleanClient && os) return `${cleanClient} · ${os}`;
  if (cleanClient) return cleanClient;
  if (os) return os;
  return null;
}

function buildActiveGames(snapshot: FindPlayersSnapshot, catalogue: CatalogueGame[], canInspect: boolean): ActiveGameRow[] {
  const rows = new Map<string, ActiveGameRow>();

  const catByTitleId = new Map<string, CatalogueGame>();
  for (const item of catalogue) {
    if (item.title_id) catByTitleId.set(item.title_id.toLowerCase(), item);
    for (const tid of item.title_ids ?? []) {
      catByTitleId.set(tid.toLowerCase(), item);
    }
  }

  for (const g of snapshot.playing ?? []) {
    if (g.players && g.players > 0) {
      const net = canonicalNetwork(g.network);
      rows.set(`${net}:${norm(g.title)}`, {
        title: g.title,
        console: g.console,
        network: net,
        players: g.players,
        rooms: [],
        activePlayers: [],
      });
    }
  }

  for (const st of snapshot.status_titles ?? []) {
    if (!st.players || st.players <= 0) continue;
    const net = canonicalNetwork(st.namespace || 'switch');
    const matched = st.title_id ? catByTitleId.get(st.title_id.toLowerCase()) : undefined;
    const title = matched?.name || st.name || st.title_id;
    if (!title) continue;
    const key = `${net}:${norm(title)}`;
    const existing = rows.get(key);
    if (existing) {
      rows.set(key, {
        ...existing,
        titleId: existing.titleId || st.title_id,
        players: Math.max(existing.players ?? 0, st.players),
      });
    } else {
      rows.set(key, {
        title,
        console: matched?.console || networkLabel(net),
        network: net,
        titleId: st.title_id,
        players: st.players,
        rooms: [],
        activePlayers: [],
      });
    }
  }

  // Room feeds currently come from Switch; merge onto playing rows using exact normalized key.
  for (const g of snapshot.games ?? []) {
    if (!g.available) continue;
    const rooms = (g.rooms ?? [])
      .map((room) => canInspect && room.members
        ? { ...room, players: room.members.map((member) => member.account_id) }
        : room)
      .filter((r) => Array.isArray(r.players) && r.players.length > 0);
    if (!rooms.length) continue;
    const key = `switch:${norm(g.title)}`;
    const existing = rows.get(key) ?? {
      title: g.title,
      network: 'switch',
      console: 'Switch',
      rooms: [],
      activePlayers: [],
    };
    rows.set(key, { ...existing, rooms });
  }

  if (canInspect) {
    for (const ap of snapshot.active_players ?? []) {
      const tid = (ap.title_id || '').trim();
      const apTitle = (ap.title || '').trim();
      if (!tid && !apTitle) continue;
      const net = canonicalNetwork(ap.namespace || 'switch');
      const matched = tid ? catByTitleId.get(tid.toLowerCase()) : undefined;
      const title = matched?.name || apTitle || tid;
      if (!title) continue;
      const key = `${net}:${norm(title)}`;
      const existing = rows.get(key) ?? {
        title,
        console: matched?.console || networkLabel(net),
        network: net,
        titleId: tid || undefined,
        rooms: [],
        activePlayers: [],
      };
      const activePlayers = existing.activePlayers.some((p) => p.account_id === ap.account_id)
        ? existing.activePlayers
        : [...existing.activePlayers, ap];
      rows.set(key, {
        ...existing,
        titleId: existing.titleId || tid || undefined,
        activePlayers,
        players: Math.max(existing.players ?? 0, activePlayers.length),
      });
    }
  }

  return Array.from(rows.values()).sort(
    (a, b) =>
      (b.players ?? 0) - (a.players ?? 0) ||
      b.rooms.length - a.rooms.length ||
      a.title.localeCompare(b.title),
  );
}

function RoomMetadata({ room }: { room: FindPlayersRoom }) {
  const pills = [
    room.gid != null && room.gid > 0 && `GID #${room.gid}`,
    room.open === true ? 'Open' : room.open === false ? 'Closed' : null,
    room.password ? `Password: ${room.password}` : room.has_password && 'Password protected',
    room.game_mode != null && `Mode ${room.game_mode}`,
    room.policy != null && `Policy ${room.policy}`,
  ].filter(Boolean);
  const description = room.description?.trim();
  if (!pills.length && !room.code && !description) return null;

  return (
    <div className="gm-room-meta-strip">
      {pills.map((pill) => <span className="gm-room-meta-pill" key={String(pill)}>{pill}</span>)}
      {room.code && <code className="gm-room-meta-pill">Code: {room.code}</code>}
      {description && <span className="gm-room-desc">{description}</span>}
    </div>
  );
}

export function FindPlayersView() {
  const { client, account, isStaff, friends, catalogue, setRoute, setProfilePopover } = useApp();

  const [snapshot, setSnapshot] = useState<FindPlayersSnapshot | null>(null);
  const canInspect = Boolean(snapshot?.staff_view || isStaff);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const [network, setNetwork] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'friends' | 'spots'>('all');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());
  const [menuExpanded, setMenuExpanded] = useState(true);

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

  const allGames = useMemo(
    () => (snapshot ? buildActiveGames(snapshot, catalogue, canInspect) : []),
    [snapshot, catalogue, canInspect],
  );

  const matchedGames = useMemo<MatchedGameRow[]>(() => {
    const myId = account?.account_id ?? '';
    const trimmedQuery = query.trim().toLowerCase();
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
              g.rooms.some((r) => r.players.includes(f.account_id)) ||
              (canInspect && g.activePlayers.some((ap) => ap.account_id === f.account_id))),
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
        if (trimmedQuery) {
          const titleMatches = g.title.toLowerCase().includes(trimmedQuery);
          const playerMatches =
            canInspect &&
            (g.activePlayers.some(
              (p) =>
                (p.handle || '').toLowerCase().includes(trimmedQuery) ||
                p.account_id.toLowerCase().includes(trimmedQuery),
            ) ||
              g.rooms.some((r) =>
                (r.members ?? []).some(
                  (m) =>
                    (m.handle || '').toLowerCase().includes(trimmedQuery) ||
                    m.account_id.toLowerCase().includes(trimmedQuery),
                ),
              ));
          if (!titleMatches && !playerMatches) return false;
        }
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
  }, [account?.account_id, allGames, canInspect, catalogue, filter, friends, network, query]);

  const menuPlayers = useMemo<FindPlayersActivePlayer[]>(() => {
    if (!canInspect || !snapshot?.active_players) return [];
    const seen = new Set<string>();
    const trimmedQuery = query.trim().toLowerCase();
    return snapshot.active_players.filter((ap) => {
      if ((ap.title_id || '').trim() || (ap.title || '').trim()) return false;
      const net = canonicalNetwork(ap.namespace || '');
      if (network && net !== network) return false;
      if (trimmedQuery) {
        const handle = (ap.handle || '').toLowerCase();
        const client = (ap.client || '').toLowerCase();
        if (
          !handle.includes(trimmedQuery) &&
          !ap.account_id.toLowerCase().includes(trimmedQuery) &&
          !client.includes(trimmedQuery)
        ) {
          return false;
        }
      }
      const dedupKey = `${ap.account_id}:${net}`;
      if (seen.has(dedupKey)) return false;
      seen.add(dedupKey);
      return true;
    });
  }, [canInspect, network, query, snapshot?.active_players]);

  const openActivePlayerProfile = (ap: FindPlayersActivePlayer, gameTitle?: string, net?: string) => {
    setProfilePopover({
      accountId: ap.account_id,
      fallbackHandle: ap.handle || ap.account_id,
      fallbackAvatarUrl: ap.avatar_url ?? null,
      status: ap.idle ? 'away' : 'online',
      game: gameTitle,
      console: playerConsoleLabel(ap, net || canonicalNetwork(ap.namespace || 'switch')),
    });
  };

  const renderActivePlayerPill = (
    ap: FindPlayersActivePlayer,
    opts: { consoleName: string; net: string; gameTitle?: string; inRoom?: boolean; showNet?: boolean },
  ) => {
    const label = ap.handle ? `@${ap.handle}` : ap.account_id;
    const distinct = hasDistinctClient(ap, opts.consoleName, opts.net);
    const tag = clientTag(ap, opts.consoleName, opts.net);
    return (
      <button
        key={`${ap.account_id}:${opts.net}:${ap.title_id || ''}`}
        type="button"
        className="gm-roster-slot is-friend"
        onClick={() => openActivePlayerProfile(ap, opts.gameTitle, opts.net)}
      >
        <UserAvatar label={label} url={ap.avatar_url} size={18} />
        <span>{label}</span>
        {opts.showNet && !distinct && <span className="gm-player-tag">{networkLabel(opts.net)}</span>}
        {opts.inRoom && <span className="gm-player-tag is-room">In room</span>}
        {tag && <span className="gm-player-tag">{tag}</span>}
        {ap.idle && <span className="gm-player-tag is-idle">Idle</span>}
      </button>
    );
  };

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
      console: friend.label || friend.platform,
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
                <div className="gm-game-title-row">
                  <h3>Currently played games</h3>
                  {snapshot?.staff_view && <span className="badge badge-teal">Staff view</span>}
                </div>
                <small>
                  {matchedGames.length} {matchedGames.length === 1 ? 'game' : 'games'} · {totalRooms}{' '}
                  {totalRooms === 1 ? 'room' : 'rooms'}
                </small>
              </div>

              {snapshot && (!(snapshot.playing || snapshot.status_titles || (canInspect && snapshot.active_players)) || unavailableFeeds > 0) && (
                <div className="gm-banner is-warn" role="status">
                  <AlertCircle size={15} />
                  <span className="gm-banner-text">
                    {!(snapshot.playing || snapshot.status_titles || (canInspect && snapshot.active_players)) ? 'Player totals unavailable. ' : ''}
                    {unavailableFeeds > 0 ? 'Some room feeds are temporarily unavailable.' : ''}
                  </span>
                </div>
              )}

              {matchedGames.length === 0 && (!canInspect || menuPlayers.length === 0 || filter !== 'all') ? (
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
                    const roomMemberIds = new Set<string>(
                      g.rooms.flatMap((r) => (r.members ? r.members.map((m) => m.account_id) : r.players)),
                    );
                    const showStaffPlayers = canInspect && g.activePlayers.length > 0;
                    const theme = resolveLobbyTheme({
                      title: g.title,
                      console: g.system,
                      network: g.network,
                      titleId: g.titleId || g.catalogueGame?.title_id,
                      titleIds: g.catalogueGame?.title_ids,
                    });

                    const artSrc =
                      g.catalogueGame?.art_url ||
                      (g.network === 'switch' && g.titleId && /^[0-9a-fA-F]{16}$/.test(g.titleId)
                        ? `/titles/icon/${g.titleId.toUpperCase()}`
                        : undefined);

                    const headerContent = (
                      <>
                        <GameArt src={artSrc} size={36} radius={7} />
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
                      <article
                        className={`gm-game-card gm-game-card-themed${expanded ? ' is-expanded' : ''}`}
                        key={g.key}
                        data-lobby-theme={theme.id}
                        data-lobby-pattern={theme.pattern}
                        style={
                          {
                            '--lobby-accent': theme.primary,
                            '--lobby-accent-2': theme.secondary,
                          } as CSSProperties
                        }
                      >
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

                        {showStaffPlayers ? (
                          <div className="gm-staff-players" aria-label={`Active players in ${g.title}`}>
                            {g.activePlayers.map((ap) =>
                              renderActivePlayerPill(ap, {
                                consoleName: g.system,
                                net: g.network,
                                gameTitle: g.title,
                                inRoom: roomMemberIds.has(ap.account_id),
                              }),
                            )}
                          </div>
                        ) : g.friends.length > 0 ? (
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
                        ) : null}

                        {hasRooms && expanded && (
                          <div className="gm-room-list">
                            {g.rooms.map((room, roomIdx) => {
                              const isPrivate = room.private === true;
                              const openSeats = isPrivate
                                ? 0
                                : Math.max(0, room.capacity - room.players.length);
                              const occupancyPct =
                                room.capacity > 0
                                  ? Math.max(
                                      0,
                                      Math.min(100, Math.round((room.players.length / room.capacity) * 100)),
                                    )
                                  : 0;

                              const members: FindPlayersRoomMember[] = (canInspect && room.members) ||
                                room.players.map((account_id) => ({ account_id }));
                              const visibleSlots = members.map((member, index) => {
                                const id = member.account_id;
                                const isSelf = id === 'self' || (Boolean(id) && id === account?.account_id);
                                const friend = id ? friends.find((f) => f.account_id === id) : undefined;
                                if (!canInspect && isPrivate && !isSelf && !friend?.handle) return null;

                                const identifiable = Boolean(id) && !id.startsWith('pid:');
                                const handle = member.handle || friend?.handle;
                                const avatar = member.avatar_url ?? friend?.avatar_url ?? null;
                                const placeholder = `Player ${index + 1}`;
                                const label = isSelf ? 'You'
                                  : canInspect && !identifiable ? id || placeholder
                                  : handle ? `@${handle}`
                                  : canInspect ? id : placeholder;
                                const host = canInspect && (member.is_host || (id && room.host === id));
                                const content = (
                                  <>
                                    <UserAvatar label={label} url={isSelf ? account?.avatar_url : avatar} size={18} />
                                    <span>{label}</span>
                                    {host && <span className="gm-host-pill">Host</span>}
                                  </>
                                );

                                let openProfile: (() => void) | undefined;
                                if (canInspect && identifiable) {
                                  openProfile = () => setProfilePopover({
                                    accountId: id,
                                    fallbackHandle: handle || id,
                                    fallbackAvatarUrl: avatar,
                                    game: g.title,
                                  });
                                } else if (!canInspect && friend && !isSelf) {
                                  openProfile = () => openFriendProfile(friend, g.title);
                                }
                                if (openProfile) {
                                  return (
                                    <button
                                      key={index}
                                      type="button"
                                      className="gm-roster-slot is-friend"
                                      onClick={openProfile}
                                    >
                                      {content}
                                    </button>
                                  );
                                }
                                return (
                                  <span key={index} className={`gm-roster-slot ${isSelf ? 'is-self' : ''}`}>
                                    {content}
                                  </span>
                                );
                              }).filter(Boolean);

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

                                  <div className="gm-room-bar" aria-hidden="true">
                                    <div className="gm-room-bar-fill" style={{ width: `${occupancyPct}%` }} />
                                  </div>

                                  {canInspect && <RoomMetadata room={room} />}
                                  {visibleSlots.length > 0 ? (
                                    <div className="gm-roster">{visibleSlots}</div>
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

                  {canInspect && menuPlayers.length > 0 && filter === 'all' && (
                    <article className="gm-game-card gm-menu-card">
                      <button
                        type="button"
                        className="gm-game-top gm-game-top-btn"
                        aria-expanded={menuExpanded}
                        onClick={() => setMenuExpanded((prev) => !prev)}
                      >
                        <div className="gm-game-info">
                          <div className="gm-game-title-row">
                            <span className="gm-game-title">Online on console menu</span>
                            <span className="badge badge-teal">Staff view</span>
                          </div>
                          <div className="gm-game-sub">
                            <span>Signed in online without an active game session</span>
                          </div>
                        </div>
                        <div className="gm-game-right">
                          <span className="gm-live-count">
                            <Users size={13} />
                            {menuPlayers.length}
                          </span>
                          <ChevronDown
                            size={16}
                            className={`gm-chevron ${menuExpanded ? 'is-open' : ''}`}
                          />
                        </div>
                      </button>
                      {menuExpanded && (
                        <div className="gm-staff-players">
                          {menuPlayers.map((ap) => {
                            const net = canonicalNetwork(ap.namespace || 'switch');
                            return renderActivePlayerPill(ap, {
                              consoleName: networkLabel(net),
                              net,
                              showNet: true,
                            });
                          })}
                        </div>
                      )}
                    </article>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
