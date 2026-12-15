import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Clock,
  Gamepad2,
  Globe,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Server,
  Star,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import './theme.css';
import './lobbies.css';

export interface LobbiesProps {
  api: (action: string, input?: any) => Promise<any>;
  me: any;
}

interface ServerRoom {
  players: string[];
  capacity: number;
  private: boolean;
}

interface ServerGame {
  title: string;
  available: boolean;
  rooms: ServerRoom[];
}

interface CommunityLobby {
  id: string;
  channel: string;
  body: string;
  count: number;
  capacity: number;
  expires: string;
  members: string[];
  host: string;
  joined: boolean;
  own: boolean;
}

interface CatalogItem {
  id: string;
  kind: string;
  name: string;
  console: string;
  artUrl: string;
}

interface PulseMeta {
  activeRooms: number;
  responding: number;
  total: number;
  checked: Date | null;
  lastOccupied: Date | null;
}

const MEDIA_ORIGIN = 'https://openpak.org';

const FALLBACK_GAMES: Record<string, string> = {
  'mario-kart': 'Mario Kart',
  splatoon: 'Splatoon',
  minecraft: 'Minecraft',
  openmaker: 'Super Mario Maker',
};

const COVER_OVERRIDES: Record<string, string> = {
  astroneer: '/titles/icon/0100E63013E60000',
  "tmnt: shredder's revenge": '/titles/icon/0100FE701475A000',
};

const CAPACITY_CHOICES = [2, 4, 8, 12] as const;
const PICKER_ROW_HEIGHT = 54;
const PICKER_OVERSCAN = 6;

function normalizeTitle(s: string): string {
  return s.toLowerCase().replace(/’/g, "'").trim();
}

function platformSlug(consoleName: string): string {
  return consoleName.toLowerCase().replace(/ /g, '-');
}

function mediaUrl(path?: string | null): string | null {
  if (typeof path !== 'string') return null;
  const trimmed = path.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${MEDIA_ORIGIN}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin === MEDIA_ORIGIN) {
      return `${MEDIA_ORIGIN}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    return null;
  }
  return null;
}

function peerAvatarUrl(peer: string): string | null {
  if (!peer || peer === 'self') return null;
  return mediaUrl(`/media/avatars/${encodeURIComponent(peer)}/256`);
}

function lobbyCoverUrl(title: string, catalogue: CatalogItem[]): string | null {
  const name = normalizeTitle(title);
  const override = COVER_OVERRIDES[name];
  if (override) return mediaUrl(override);
  for (const game of catalogue) {
    if (game.kind === 'title' && normalizeTitle(game.name) === name) {
      const url = mediaUrl(game.artUrl);
      if (url) return url;
    }
  }
  return null;
}

function extractHandle(res: any): string {
  const raw =
    typeof res === 'string'
      ? res
      : typeof res?.handle === 'string'
        ? res.handle
        : '';
  return raw.trim().replace(/^@+/, '');
}

function formatClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatUntil(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < bytes; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

function parseCatalogue(raw: any): CatalogItem[] {
  const items = Array.isArray(raw?.items)
    ? raw.items
    : Array.isArray(raw)
      ? raw
      : [];
  const result: CatalogItem[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) continue;
    result.push({
      id: item.id != null ? String(item.id) : name,
      kind: typeof item.kind === 'string' ? item.kind : 'title',
      name,
      console: typeof item.console === 'string' ? item.console.trim() : '',
      artUrl:
        typeof item.art_url === 'string'
          ? item.art_url
          : typeof item.artUrl === 'string'
            ? item.artUrl
            : '',
    });
  }
  return result;
}

function parseServerGames(raw: any): {
  games: ServerGame[] | null;
  responding: number;
  total: number;
  occupied: number;
} {
  const live = Array.isArray(raw?.games) ? raw.games : Array.isArray(raw) ? raw : null;
  if (!live) {
    return { games: null, responding: 0, total: 0, occupied: 0 };
  }
  const available = live.filter((g: any) => g && g.available === true);
  const games: ServerGame[] = [];
  let occupied = 0;

  for (const g of available) {
    const rawRooms = Array.isArray(g.rooms) ? g.rooms : [];
    const rooms: ServerRoom[] = [];
    for (const r of rawRooms) {
      if (!r || typeof r !== 'object' || !Array.isArray(r.players) || r.players.length === 0) {
        continue;
      }
      rooms.push({
        players: r.players.map((p: any) => (typeof p === 'string' ? p : '')),
        capacity: typeof r.capacity === 'number' && r.capacity > 0 ? r.capacity : r.players.length,
        private: r.private === true,
      });
    }
    if (rooms.length === 0) continue;
    occupied += rooms.length;
    games.push({
      title: typeof g.title === 'string' ? g.title : 'Game',
      available: true,
      rooms,
    });
  }

  games.sort((a, b) => {
    const diff = b.rooms.length - a.rooms.length;
    return diff !== 0 ? diff : a.title.localeCompare(b.title);
  });

  return {
    games: available.length === 0 ? null : games,
    responding: available.length,
    total: live.length,
    occupied,
  };
}

function parseCommunityLobbies(raw: any): {
  rows: CommunityLobby[];
  writable: string[];
} {
  const rawLobbies = Array.isArray(raw?.lobbies) ? raw.lobbies : [];
  const rows: CommunityLobby[] = [];
  for (const r of rawLobbies) {
    if (!r || typeof r !== 'object') continue;
    const members = Array.isArray(r.members)
      ? r.members.filter((m: any): m is string => typeof m === 'string' && m.length > 0)
      : [];
    const capacity = typeof r.capacity === 'number' && r.capacity > 0 ? r.capacity : Math.max(members.length, 1);
    const count = typeof r.count === 'number' ? r.count : members.length;
    rows.push({
      id: r.id != null ? String(r.id) : '',
      channel: typeof r.channel === 'string' ? r.channel : '',
      body: typeof r.body === 'string' ? r.body : '',
      count,
      capacity,
      expires: typeof r.expires === 'string' ? r.expires : '',
      members,
      host: typeof r.host === 'string' ? r.host : '',
      joined: r.joined === true,
      own: r.own === true,
    });
  }

  const rawChannels = Array.isArray(raw?.channels) ? raw.channels : [];
  const writable: string[] = [];
  for (const c of rawChannels) {
    if (!c || typeof c !== 'object' || c.private === true) continue;
    const name = typeof c.name === 'string' ? c.name : '';
    if (!name) continue;
    const allowed =
      c.category === 'platforms'
        ? c.group_write === true
        : c.write === true && Object.prototype.hasOwnProperty.call(FALLBACK_GAMES, name);
    if (allowed) writable.push(name);
  }

  return { rows, writable };
}

function GameArt({ src, size = 'md' }: { src: string | null; size?: 'sm' | 'md' }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <span className={`lobbies-art is-${size}`} aria-hidden="true">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <Gamepad2 size={size === 'md' ? 22 : 18} />
      )}
    </span>
  );
}

function AvatarThumb({
  src,
  size = 'md',
  self = false,
}: {
  src: string | null;
  size?: 'xs' | 'md';
  self?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <span className={`lobbies-avatar is-${size}${self ? ' is-self' : ''}`} aria-hidden="true">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <User size={size === 'xs' ? 11 : 15} />
      )}
    </span>
  );
}

function OccupancyMeter({
  count,
  capacity,
  segmented = true,
  full = false,
}: {
  count: number;
  capacity: number;
  segmented?: boolean;
  full?: boolean;
}) {
  const safeCap = capacity > 0 ? capacity : Math.max(count, 1);
  const ratio = Math.max(0, Math.min(1, count / safeCap));
  const useSegments = segmented && safeCap > 0 && safeCap <= 16;

  return (
    <div
      className={`lobbies-occupancy${full ? ' is-full' : ''}`}
      aria-label={`${count} of ${safeCap} players`}
    >
      <div className="lobbies-occupancy-label">
        <Users size={14} aria-hidden="true" />
        <span>
          {count} / {safeCap}
        </span>
      </div>
      {useSegments ? (
        <div className="lobbies-segments" aria-hidden="true">
          {Array.from({ length: safeCap }, (_, i) => (
            <span
              key={i}
              className={`lobbies-segment${i < count ? ' is-filled' : ''}`}
            />
          ))}
        </div>
      ) : (
        <div className="lobbies-meter-track" aria-hidden="true">
          <div className="lobbies-meter-fill" style={{ width: `${ratio * 100}%` }} />
        </div>
      )}
    </div>
  );
}

interface HostModalProps {
  catalogue: CatalogItem[];
  writable: string[];
  submitting: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    channel: string;
    body: string;
    capacity: number;
    nonce: string;
  }) => Promise<void>;
}

function HostLobbyModal({
  catalogue,
  writable,
  submitting,
  onClose,
  onSubmit,
}: HostModalProps) {
  const [consoleFilter, setConsoleFilter] = useState<string>('');
  const [query, setQuery] = useState<string>('');
  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [description, setDescription] = useState<string>('');
  const [capacity, setCapacity] = useState<number>(4);
  const [scrollTop, setScrollTop] = useState<number>(0);
  const [viewportHeight, setViewportHeight] = useState<number>(340);

  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const allGames = useMemo(
    () =>
      catalogue
        .filter((g) => g.kind === 'title' && g.console.length > 0)
        .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())),
    [catalogue],
  );

  const consoles = useMemo(() => {
    const set = new Set<string>();
    for (const g of allGames) set.add(g.console);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allGames]);

  const visibleGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allGames.filter((g) => {
      if (consoleFilter && g.console !== consoleFilter) return false;
      if (!q) return true;
      return `${g.name} ${g.console}`.toLowerCase().includes(q);
    });
  }, [allGames, consoleFilter, query]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  useEffect(() => {
    if (!selected) {
      searchRef.current?.focus();
    }
  }, [selected]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [consoleFilter, query, selected]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || selected) return;
    const measure = () => setViewportHeight(el.clientHeight || 340);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [selected]);

  const selectedChannel = selected ? platformSlug(selected.console) : '';
  const allowed = selected !== null && writable.includes(selectedChannel);

  const totalHeight = visibleGames.length * PICKER_ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / PICKER_ROW_HEIGHT) - PICKER_OVERSCAN);
  const endIndex = Math.min(
    visibleGames.length,
    Math.ceil((scrollTop + viewportHeight) / PICKER_ROW_HEIGHT) + PICKER_OVERSCAN,
  );
  const windowedGames = visibleGames.slice(startIndex, endIndex);

  const handleHost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !allowed || submitting) return;
    const trimmedDesc = description.trim();
    const body = trimmedDesc ? `${selected.name} · ${trimmedDesc}` : selected.name;
    await onSubmit({
      channel: selectedChannel,
      body,
      capacity,
      nonce: randomHex(16),
    });
  };

  return (
    <div
      className="lobbies-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="lobbies-modal"
        role="dialog"
        aria-modal="true"
        aria-label={selected ? 'Host a lobby' : 'Choose a game'}
      >
        <div className="lobbies-modal-head">
          {selected && (
            <button
              type="button"
              className="lobbies-icon-btn"
              title="Change game"
              aria-label="Change game"
              disabled={submitting}
              onClick={() => {
                setSelected(null);
                setQuery('');
              }}
            >
              <ArrowLeft size={15} />
            </button>
          )}
          <h3 className="lobbies-modal-title">
            {selected ? 'Host a lobby' : 'Choose a game'}
          </h3>
          <button
            type="button"
            className="lobbies-icon-btn"
            title="Cancel"
            aria-label="Cancel"
            disabled={submitting}
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>

        {!selected ? (
          <>
            <div className="lobbies-modal-controls">
              <div className="lobbies-control-row">
                <select
                  className="lobbies-select"
                  aria-label="Console"
                  value={consoleFilter}
                  onChange={(e) => setConsoleFilter(e.target.value)}
                >
                  <option value="">All consoles ({consoles.length})</option>
                  {consoles.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <div className="lobbies-search-wrap" style={{ width: '100%' }}>
                  <span className="lobbies-search-icon" aria-hidden="true">
                    <Search size={14} />
                  </span>
                  <input
                    ref={searchRef}
                    type="text"
                    className="lobbies-search-input"
                    placeholder="Search games"
                    aria-label="Search games"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {query && (
                    <button
                      type="button"
                      className="lobbies-search-clear"
                      aria-label="Clear search"
                      onClick={() => setQuery('')}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
              <div className="lobbies-picker-meta">
                <span>
                  {visibleGames.length === allGames.length
                    ? `${allGames.length} games`
                    : `${visibleGames.length} of ${allGames.length} games`}
                </span>
                {consoleFilter && <span>{consoleFilter}</span>}
              </div>
            </div>

            <div
              ref={listRef}
              className="lobbies-picker-list"
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            >
              {visibleGames.length === 0 ? (
                <div className="lobbies-picker-empty">No matching games</div>
              ) : (
                <div className="lobbies-picker-spacer" style={{ height: totalHeight }}>
                  {windowedGames.map((game, idx) => {
                    const absoluteIndex = startIndex + idx;
                    return (
                      <button
                        key={`${game.id}-${game.console}-${absoluteIndex}`}
                        type="button"
                        className="lobbies-picker-row"
                        style={{ top: absoluteIndex * PICKER_ROW_HEIGHT }}
                        onClick={() => setSelected(game)}
                      >
                        <GameArt src={mediaUrl(game.artUrl)} size="sm" />
                        <span className="lobbies-picker-text">
                          <span className="lobbies-picker-name">{game.name}</span>
                          <span className="lobbies-picker-console">{game.console}</span>
                        </span>
                        <ChevronRight size={15} className="lobbies-chevron" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          <form className="lobbies-modal-form" onSubmit={handleHost}>
            <div className="lobbies-selected-game">
              <GameArt src={mediaUrl(selected.artUrl)} size="sm" />
              <div className="lobbies-picker-text">
                <span className="lobbies-picker-name">{selected.name}</span>
                <span className="lobbies-picker-console">{selected.console}</span>
              </div>
            </div>

            <div className="lobbies-field">
              <div className="lobbies-field-head">
                <label htmlFor="lobbies-host-desc">Mode or plan (optional)</label>
                <span className="lobbies-char-count">{description.length}/100</span>
              </div>
              <input
                id="lobbies-host-desc"
                type="text"
                className="lobbies-input"
                maxLength={100}
                placeholder="Casual races, beginners welcome"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="lobbies-field">
              <span className="lobbies-field-head">Players</span>
              <div className="lobbies-chips" role="radiogroup" aria-label="Players">
                {CAPACITY_CHOICES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={capacity === n}
                    className={`lobbies-chip${capacity === n ? ' is-selected' : ''}`}
                    onClick={() => setCapacity(n)}
                    disabled={submitting}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <p className={`lobbies-form-note${allowed ? '' : ' is-denied'}`}>
              {allowed
                ? 'Public for up to two hours. Players join the game separately. Keep invite codes private.'
                : 'You cannot host on this platform right now.'}
            </p>

            <button
              type="submit"
              className="lobbies-btn lobbies-btn-primary lobbies-modal-submit"
              disabled={!allowed || submitting}
            >
              <UserPlus size={15} />
              <span>{submitting ? 'Hosting…' : 'Host lobby'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function Lobbies({ api, me }: LobbiesProps) {
  const [tab, setTab] = useState<'servers' | 'groups'>('servers');
  const [filter, setFilter] = useState<string>('');
  const [servers, setServers] = useState<ServerGame[] | null>(null);
  const [pulse, setPulse] = useState<PulseMeta>({
    activeRooms: 0,
    responding: 0,
    total: 0,
    checked: null,
    lastOccupied: null,
  });
  const [rows, setRows] = useState<CommunityLobby[] | null>(null);
  const [writable, setWritable] = useState<string[]>([]);
  const [friendIds, setFriendIds] = useState<Set<string>>(() => new Set());
  const [catalogue, setCatalogue] = useState<CatalogItem[]>([]);
  const [handles, setHandles] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<boolean>(false);
  const [serversLoading, setServersLoading] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [hostModalOpen, setHostModalOpen] = useState<boolean>(false);
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});

  const mountedRef = useRef<boolean>(true);
  const serversPendingRef = useRef<Promise<void> | null>(null);
  const reloadPendingRef = useRef<Promise<void> | null>(null);
  const cataloguePendingRef = useRef<Promise<CatalogItem[]> | null>(null);
  const catalogueRef = useRef<CatalogItem[]>([]);
  const handleRequestedRef = useRef<Set<string>>(new Set());
  const tabRef = useRef<'servers' | 'groups'>(tab);
  const lastPollAtRef = useRef<number>(Date.now());
  const tickCountRef = useRef<number>(0);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const myId = useMemo(() => {
    const raw = me?.account_id ?? me?.id ?? '';
    return typeof raw === 'string' ? raw : '';
  }, [me]);

  const myAvatarUrl = useMemo(() => {
    const raw = me?.avatar_url ?? me?.avatarUrl ?? null;
    const url = mediaUrl(raw);
    if (url && url.startsWith(`${MEDIA_ORIGIN}/media/avatars/`)) {
      return url;
    }
    return null;
  }, [me]);

  const ensureCatalogue = useCallback((): Promise<CatalogItem[]> => {
    if (catalogueRef.current.length > 0) {
      return Promise.resolve(catalogueRef.current);
    }
    if (cataloguePendingRef.current) {
      return cataloguePendingRef.current;
    }
    const run = (async () => {
      try {
        const res = await api('catalogue');
        const items = parseCatalogue(res);
        if (items.length > 0) {
          catalogueRef.current = items;
          if (mountedRef.current) {
            setCatalogue(items);
          }
        }
        return items;
      } catch {
        return catalogueRef.current;
      } finally {
        cataloguePendingRef.current = null;
      }
    })();
    cataloguePendingRef.current = run;
    return run;
  }, [api]);

  useEffect(() => {
    void ensureCatalogue();
  }, [ensureCatalogue]);

  const requestHandles = useCallback(
    (peers: Iterable<string>) => {
      for (const peer of peers) {
        if (!peer || peer === 'self' || (myId && peer === myId)) continue;
        if (handleRequestedRef.current.has(peer)) continue;
        handleRequestedRef.current.add(peer);
        void api('player', { peer })
          .then((res) => {
            if (!mountedRef.current) return;
            const handle = extractHandle(res);
            setHandles((prev) => (prev[peer] === handle ? prev : { ...prev, [peer]: handle }));
          })
          .catch(() => {
            // Allow future retry if the peer stays present on a later refresh
            handleRequestedRef.current.delete(peer);
          });
      }
    },
    [api, myId],
  );

  const refreshServers = useCallback((): Promise<void> => {
    if (serversPendingRef.current) return serversPendingRef.current;
    const run = (async () => {
      if (mountedRef.current) setServersLoading(true);
      try {
        const raw = await api('lobbies');
        if (!mountedRef.current) return;
        const parsed = parseServerGames(raw);
        const now = new Date();
        setServers(parsed.games);
        if (parsed.games && parsed.games.length === 0) {
          setFilter('');
        }
        setPulse((prev) => ({
          activeRooms: parsed.occupied,
          responding: parsed.responding,
          total: parsed.total,
          checked: now,
          lastOccupied: parsed.occupied > 0 ? now : prev.lastOccupied,
        }));
      } catch {
        if (!mountedRef.current) return;
        setServers(null);
        setPulse((prev) => ({
          ...prev,
          activeRooms: 0,
          responding: 0,
        }));
      } finally {
        serversPendingRef.current = null;
        if (mountedRef.current) setServersLoading(false);
      }
    })();
    serversPendingRef.current = run;
    return run;
  }, [api]);

  const reload = useCallback(
    (command?: Record<string, any>): Promise<void> => {
      if (reloadPendingRef.current && !command) return reloadPendingRef.current;
      const run = (async () => {
        if (mountedRef.current) {
          setBusy(true);
          if (command) setNotice(null);
        }
        try {
          if (command) {
            await api('community', command);
          }
          const [, snapshot, friendsRes] = await Promise.all([
            refreshServers(),
            api('community', { action: 'lobbies' }),
            api('friends').catch(() => ({ friends: [] })),
          ]);
          if (!mountedRef.current) return;

          const parsed = parseCommunityLobbies(snapshot);
          setRows(parsed.rows);
          setWritable(parsed.writable);
          setFailed(false);

          const rawFriends = Array.isArray(friendsRes?.friends)
            ? friendsRes.friends
            : Array.isArray(friendsRes)
              ? friendsRes
              : [];
          const nextFriends = new Set<string>();
          const knownHandles: Record<string, string> = {};
          for (const f of rawFriends) {
            if (!f || typeof f !== 'object') continue;
            const fid = typeof f.account_id === 'string' ? f.account_id : typeof f.id === 'string' ? f.id : '';
            if (!fid) continue;
            nextFriends.add(fid);
            const h = extractHandle(f);
            if (h) knownHandles[fid] = h;
          }
          setFriendIds(nextFriends);
          if (Object.keys(knownHandles).length > 0) {
            setHandles((prev) => ({ ...knownHandles, ...prev }));
          }
        } catch (err: any) {
          if (!mountedRef.current) return;
          if (command) {
            const message =
              typeof err?.message === 'string' && err.message.trim().length > 0
                ? err.message.trim()
                : 'Could not update lobby. Try again.';
            setNotice(message);
          } else {
            setRows(null);
            setWritable([]);
            setFailed(true);
          }
        } finally {
          reloadPendingRef.current = null;
          if (mountedRef.current) setBusy(false);
        }
      })();
      if (!command) {
        reloadPendingRef.current = run;
      }
      return run;
    },
    [api, refreshServers],
  );

  // Initial load + visibility-aware polling (5s servers, 20s full reload)
  useEffect(() => {
    void reload();

    const pollTick = () => {
      if (document.visibilityState !== 'visible') return;
      lastPollAtRef.current = Date.now();
      tickCountRef.current += 1;
      if (tickCountRef.current % 4 === 0) {
        void reload();
      } else if (tabRef.current === 'servers') {
        void refreshServers();
      }
    };

    const intervalId = window.setInterval(pollTick, 5000);

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastPollAtRef.current >= 5000) {
        lastPollAtRef.current = Date.now();
        if (tabRef.current === 'servers') {
          void refreshServers();
        } else {
          void reload();
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [reload, refreshServers]);

  // Resolve handles only for visible, non-restricted peers and prune stale peers
  useEffect(() => {
    const activePeers = new Set<string>();
    if (servers) {
      for (const game of servers) {
        for (const room of game.rooms) {
          if (room.private) continue;
          for (const peer of room.players) {
            if (peer && peer !== 'self' && peer !== myId) {
              activePeers.add(peer);
            }
          }
        }
      }
    }
    if (rows) {
      for (const r of rows) {
        if (r.host && r.host !== 'self' && r.host !== myId) {
          activePeers.add(r.host);
        }
        for (const peer of r.members) {
          if (peer && peer !== 'self' && peer !== myId) {
            activePeers.add(peer);
          }
        }
      }
    }

    if (activePeers.size > 0) {
      requestHandles(activePeers);
    }

    // Prune peers no longer present in any active room or community group
    for (const cached of Array.from(handleRequestedRef.current)) {
      if (!activePeers.has(cached)) {
        handleRequestedRef.current.delete(cached);
      }
    }
    setHandles((prev) => {
      let changed = false;
      const next: Record<string, string> = {};
      for (const [peer, handle] of Object.entries(prev)) {
        if (activePeers.has(peer)) {
          next[peer] = handle;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [servers, rows, myId, requestHandles]);

  const unavailableCount = Math.max(0, pulse.total - pulse.responding);

  const filteredGames = useMemo(() => {
    const list = servers ?? [];
    const q = filter.trim().toLowerCase();
    if (!q) return list;
    return list.filter((g) => g.title.toLowerCase().includes(q));
  }, [servers, filter]);

  const groupedCommunity = useMemo(() => {
    const list = rows ?? [];
    const channels: string[] = [];
    const byChannel = new Map<string, CommunityLobby[]>();
    for (const r of list) {
      let bucket = byChannel.get(r.channel);
      if (!bucket) {
        bucket = [];
        byChannel.set(r.channel, bucket);
        channels.push(r.channel);
      }
      bucket.push(r);
    }
    return channels.map((channel) => ({ channel, rooms: byChannel.get(channel)! }));
  }, [rows]);

  const isExpanded = useCallback(
    (key: string, defaultOpen: boolean) =>
      Object.prototype.hasOwnProperty.call(expandedOverrides, key)
        ? expandedOverrides[key]
        : defaultOpen,
    [expandedOverrides],
  );

  const toggleExpanded = useCallback((key: string, currentOpen: boolean) => {
    setExpandedOverrides((prev) => ({ ...prev, [key]: !currentOpen }));
  }, []);

  const openHostModal = useCallback(async () => {
    setNotice(null);
    const items = await ensureCatalogue();
    const titles = items.filter((g) => g.kind === 'title' && g.console.length > 0);
    if (titles.length === 0) {
      setNotice('Game catalogue unavailable. Try again.');
      return;
    }
    setHostModalOpen(true);
  }, [ensureCatalogue]);

  const handleCreateLobby = useCallback(
    async (payload: { channel: string; body: string; capacity: number; nonce: string }) => {
      if (!writable.includes(payload.channel)) return;
      await reload({
        action: 'host_lobby',
        channel: payload.channel,
        body: payload.body,
        capacity: payload.capacity,
        nonce: payload.nonce,
      });
      if (mountedRef.current) {
        setHostModalOpen(false);
      }
    },
    [reload, writable],
  );

  const handleToggleMembership = useCallback(
    (lobby: CommunityLobby) => {
      if (busy) return;
      void reload({
        action: lobby.joined ? 'leave' : 'join',
        channel: lobby.channel,
        post: lobby.id,
      });
    },
    [busy, reload],
  );

  const catalogueTitles = useMemo(
    () => catalogue.filter((g) => g.kind === 'title'),
    [catalogue],
  );

  const showLoadingBar = busy || (tab === 'servers' && serversLoading && servers === null);
  const showServerSearch = tab === 'servers' && servers !== null && servers.length > 0;
  const communityCount = rows?.length ?? 0;

  return (
    <div className="lobbies">
      <div className="lobbies-toolbar">
        <div className="lobbies-tabs" role="tablist" aria-label="Lobby views">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'servers'}
            className={`lobbies-tab${tab === 'servers' ? ' is-active' : ''}`}
            onClick={() => {
              setTab('servers');
              void refreshServers();
            }}
          >
            <Server size={14} aria-hidden="true" />
            <span>Game servers</span>
            {pulse.activeRooms > 0 && (
              <span className="lobbies-tab-count">{pulse.activeRooms}</span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'groups'}
            className={`lobbies-tab${tab === 'groups' ? ' is-active' : ''}`}
            onClick={() => setTab('groups')}
          >
            <Users size={14} aria-hidden="true" />
            <span>Community groups</span>
            {communityCount > 0 && (
              <span className="lobbies-tab-count">{communityCount}</span>
            )}
          </button>
        </div>

        <div className="lobbies-actions">
          {showServerSearch && (
            <div className="lobbies-search-wrap">
              <span className="lobbies-search-icon" aria-hidden="true">
                <Search size={14} />
              </span>
              <input
                type="text"
                className="lobbies-search-input"
                placeholder="Search active games"
                aria-label="Search active games"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              {filter && (
                <button
                  type="button"
                  className="lobbies-search-clear"
                  aria-label="Clear search"
                  onClick={() => setFilter('')}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}

          {tab === 'groups' && writable.length > 0 && (
            <button
              type="button"
              className="lobbies-btn lobbies-btn-primary"
              disabled={busy}
              onClick={() => void openHostModal()}
            >
              <Plus size={14} aria-hidden="true" />
              <span>Host lobby</span>
            </button>
          )}

          <button
            type="button"
            className="lobbies-icon-btn"
            title="Refresh lobbies"
            aria-label="Refresh lobbies"
            disabled={tab === 'groups' ? busy : serversLoading}
            onClick={() => {
              if (tab === 'groups') {
                void reload();
              } else {
                void refreshServers();
              }
            }}
          >
            <RefreshCw
              size={14}
              className={(tab === 'groups' ? busy : serversLoading) ? 'lobbies-spin' : undefined}
            />
          </button>
        </div>
      </div>

      <div className="lobbies-progress" aria-hidden="true">
        {showLoadingBar && <div className="lobbies-progress-bar" />}
      </div>

      <div className="lobbies-scroll">
        <div className="lobbies-content">
          {notice && (
            <div className="lobbies-banner is-error" role="alert">
              <span className="lobbies-banner-main">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{notice}</span>
              </span>
              <button
                type="button"
                className="lobbies-icon-btn"
                aria-label="Dismiss notice"
                onClick={() => setNotice(null)}
              >
                <X size={13} />
              </button>
            </div>
          )}

          {tab === 'servers' ? (
            <>
              {!busy && !serversLoading && servers === null && (
                <div className="lobbies-banner is-warn" role="status">
                  <span className="lobbies-banner-main">
                    <AlertCircle size={15} aria-hidden="true" />
                    <span>Game servers unavailable. Refresh to retry.</span>
                  </span>
                  <button
                    type="button"
                    className="lobbies-btn"
                    onClick={() => void refreshServers()}
                  >
                    Retry
                  </button>
                </div>
              )}

              {servers !== null && pulse.checked !== null && (
                <div className="lobbies-status-bar" role="status">
                  <span
                    className={`lobbies-status-dot${unavailableCount > 0 ? ' is-warn' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="lobbies-status-strong">
                    {pulse.activeRooms} active {pulse.activeRooms === 1 ? 'room' : 'rooms'}
                  </span>
                  <span>
                    {pulse.responding}/{pulse.total} servers · Checked {formatClock(pulse.checked)}
                  </span>
                </div>
              )}

              {servers !== null && servers.length === 0 && (
                <div className="lobbies-empty">
                  <span className="lobbies-empty-icon" aria-hidden="true">
                    <Gamepad2 size={24} />
                  </span>
                  <h4 className="lobbies-empty-title">No active lobbies</h4>
                  {pulse.lastOccupied && (
                    <p className="lobbies-empty-copy">
                      Last occupied room seen at {formatClock(pulse.lastOccupied)}
                    </p>
                  )}
                  <p className="lobbies-empty-copy">
                    {unavailableCount === 0
                      ? 'Players can be in a game without joining a room. Checking every 5 seconds.'
                      : 'Some servers are unavailable. Checking again every 5 seconds.'}
                  </p>
                </div>
              )}

              {servers !== null && servers.length > 0 && filteredGames.length === 0 && (
                <div className="lobbies-empty">
                  <h4 className="lobbies-empty-title">No matching games</h4>
                  <p className="lobbies-empty-copy">
                    No active game server lobbies match your search.
                  </p>
                </div>
              )}

              {filteredGames.map((game) => {
                const single = game.rooms.length === 1;
                const cover = lobbyCoverUrl(game.title, catalogue);

                return (
                  <section key={game.title} className="lobbies-card">
                    {!single && (
                      <div className="lobbies-game-header">
                        <GameArt src={cover} size="md" />
                        <div className="lobbies-game-meta">
                          <h3 className="lobbies-game-title">{game.title}</h3>
                          <p className="lobbies-game-sub">{game.rooms.length} lobbies</p>
                        </div>
                      </div>
                    )}

                    {game.rooms.map((room, roomIdx) => {
                      const isRestricted = room.private;
                      const members = room.players;
                      const isFull = members.length >= room.capacity;
                      const friendsHere = isRestricted
                        ? 0
                        : new Set(
                            members.filter(
                              (id) => id.length > 0 && id !== 'self' && id !== myId,
                            ),
                          ).size;

                      const roomKey = `srv::${game.title}::${roomIdx}::${single ? 1 : 0}`;
                      const open = !isRestricted && isExpanded(roomKey, single);

                      const summary = (
                        <div className="lobbies-room-summary">
                          {single && <GameArt src={cover} size="md" />}
                          <div className="lobbies-room-main">
                            <h4 className={`lobbies-room-title${single ? ' is-single' : ''}`}>
                              {single ? game.title : `Lobby ${roomIdx + 1}`}
                            </h4>
                            <div className="lobbies-room-badges">
                              {isRestricted ? (
                                <span
                                  className="lobbies-badge lobbies-badge-restricted"
                                  title="Player identities and join codes are hidden."
                                >
                                  <Lock size={12} aria-hidden="true" />
                                  <span>Restricted</span>
                                </span>
                              ) : (
                                <span className="lobbies-badge lobbies-badge-public">
                                  <Globe size={12} aria-hidden="true" />
                                  <span>Public</span>
                                </span>
                              )}

                              {!isRestricted && isFull && (
                                <span className="lobbies-badge lobbies-badge-muted">Full</span>
                              )}

                              {!isRestricted && friendsHere > 0 && (
                                <span className="lobbies-badge lobbies-badge-friends">
                                  <Star size={11} aria-hidden="true" />
                                  <span>
                                    {friendsHere} {friendsHere === 1 ? 'friend' : 'friends'}
                                  </span>
                                </span>
                              )}
                            </div>
                          </div>

                          <OccupancyMeter
                            count={members.length}
                            capacity={room.capacity}
                            segmented
                            full={!isRestricted && isFull}
                          />
                        </div>
                      );

                      return (
                        <React.Fragment key={roomKey}>
                          {!single && <div className="lobbies-divider" />}
                          {isRestricted ? (
                            <div className="lobbies-room-static">{summary}</div>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="lobbies-card-trigger"
                                aria-expanded={open}
                                onClick={() => toggleExpanded(roomKey, open)}
                              >
                                {summary}
                                <span
                                  className={`lobbies-chevron${open ? ' is-open' : ''}`}
                                  aria-hidden="true"
                                >
                                  <ChevronDown size={16} />
                                </span>
                              </button>

                              {open && (
                                <div className="lobbies-expanded">
                                  <div className="lobbies-roster">
                                    {members.map((peer, memberIdx) => {
                                      const isSelf =
                                        peer === 'self' || (myId !== '' && peer === myId);
                                      const isFriend = peer !== '' && !isSelf;
                                      const handle = isFriend ? handles[peer] : '';
                                      const label = isSelf
                                        ? 'You'
                                        : isFriend
                                          ? handle
                                            ? `@${handle}`
                                            : 'Friend'
                                          : `Player ${memberIdx + 1}`;
                                      const avatar = isSelf
                                        ? myAvatarUrl
                                        : isFriend
                                          ? peerAvatarUrl(peer)
                                          : null;

                                      return (
                                        <div
                                          key={`${roomKey}-p-${memberIdx}`}
                                          className="lobbies-player-tile"
                                        >
                                          <AvatarThumb src={avatar} size="md" self={isSelf} />
                                          <div className="lobbies-player-info">
                                            <div className="lobbies-player-name-row">
                                              <span
                                                className={`lobbies-player-name${!isSelf && !isFriend ? ' is-anon' : ''}`}
                                              >
                                                {label}
                                              </span>
                                              {isFriend && (
                                                <span
                                                  className="lobbies-friend-star"
                                                  title="Friend"
                                                  aria-label="Friend"
                                                >
                                                  <Star size={13} fill="currentColor" />
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </section>
                );
              })}
            </>
          ) : (
            <>
              <p className="lobbies-subtitle-note">
                Public Community groups · Join the match separately in your game.
              </p>

              {failed && (
                <div className="lobbies-banner is-warn" role="status">
                  <span className="lobbies-banner-main">
                    <AlertCircle size={15} aria-hidden="true" />
                    <span>Could not confirm lobby status. Refresh to check.</span>
                  </span>
                  <button
                    type="button"
                    className="lobbies-btn"
                    disabled={busy}
                    onClick={() => void reload()}
                  >
                    Refresh
                  </button>
                </div>
              )}

              {rows !== null && rows.length === 0 && (
                <div className="lobbies-empty">
                  <span className="lobbies-empty-icon" aria-hidden="true">
                    <Users size={24} />
                  </span>
                  <h4 className="lobbies-empty-title">No active Community groups</h4>
                  <p className="lobbies-empty-copy">
                    Start a public group for any game in the catalogue and coordinate your match.
                  </p>
                  {writable.length > 0 && (
                    <button
                      type="button"
                      className="lobbies-btn lobbies-btn-primary"
                      disabled={busy}
                      onClick={() => void openHostModal()}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Host a lobby</span>
                    </button>
                  )}
                </div>
              )}

              {groupedCommunity.map(({ channel, rooms }) =>
                rooms.map((r) => {
                  const isFull = r.count >= r.capacity;
                  const matchedGame = catalogueTitles.find(
                    (g) =>
                      platformSlug(g.console) === channel &&
                      (r.body === g.name || r.body.startsWith(`${g.name} · `)),
                  );
                  const title = matchedGame?.name ?? r.body;
                  const subtitle = matchedGame?.console ?? FALLBACK_GAMES[channel] ?? channel;
                  const description =
                    matchedGame && r.body !== title ? r.body.slice(title.length + 3) : '';
                  const cover = matchedGame
                    ? mediaUrl(matchedGame.artUrl)
                    : lobbyCoverUrl(title, catalogue);

                  const hostIsSelf = r.own || (myId !== '' && r.host === myId);
                  const hostHandle = !hostIsSelf && r.host ? handles[r.host] : '';
                  const hostLabel = hostIsSelf
                    ? 'You'
                    : hostHandle
                      ? `@${hostHandle}`
                      : 'Host';
                  const hostAvatar = hostIsSelf ? myAvatarUrl : peerAvatarUrl(r.host);

                  const cardKey = `grp::${r.id || `${channel}-${r.body}`}`;
                  const open = isExpanded(cardKey, r.joined);
                  const until = formatUntil(r.expires);
                  const canAct = r.joined || (!isFull && writable.includes(channel));

                  return (
                    <section key={cardKey} className="lobbies-card">
                      <button
                        type="button"
                        className="lobbies-card-trigger"
                        aria-expanded={open}
                        onClick={() => toggleExpanded(cardKey, open)}
                      >
                        <div className="lobbies-room-summary">
                          <GameArt src={cover} size="sm" />
                          <div className="lobbies-room-main">
                            <h4 className="lobbies-room-title">{title}</h4>
                            <div className="lobbies-group-subrow">
                              <span className="lobbies-console-tag">{subtitle}</span>
                              {r.host && (
                                <span className="lobbies-host-chip" title="Lobby host">
                                  <AvatarThumb src={hostAvatar} size="xs" self={hostIsSelf} />
                                  <span className="lobbies-host-handle">{hostLabel}</span>
                                </span>
                              )}
                            </div>
                            {description && <p className="lobbies-group-desc">{description}</p>}
                          </div>

                          <OccupancyMeter
                            count={r.count}
                            capacity={r.capacity}
                            segmented={false}
                            full={isFull}
                          />
                        </div>

                        <span
                          className={`lobbies-chevron${open ? ' is-open' : ''}`}
                          aria-hidden="true"
                        >
                          <ChevronDown size={16} />
                        </span>
                      </button>

                      {open && (
                        <div className="lobbies-expanded">
                          <div className="lobbies-divider" style={{ margin: '0 0 11px' }} />

                          <div className="lobbies-roster">
                            {r.members.map((peer, memberIdx) => {
                              const isHost = peer === r.host;
                              const isSelf =
                                (myId !== '' && peer === myId) || (isHost && r.own);
                              const isFriend = !isSelf && friendIds.has(peer);
                              const handle = !isSelf ? handles[peer] : '';
                              const label = isSelf
                                ? 'You'
                                : handle
                                  ? `@${handle}`
                                  : `Player ${memberIdx + 1}`;
                              const avatar = isSelf ? myAvatarUrl : peerAvatarUrl(peer);

                              return (
                                <div
                                  key={`${cardKey}-m-${memberIdx}`}
                                  className="lobbies-player-tile"
                                >
                                  <AvatarThumb src={avatar} size="md" self={isSelf} />
                                  <div className="lobbies-player-info">
                                    <div className="lobbies-player-name-row">
                                      <span className="lobbies-player-name">{label}</span>
                                      {isFriend && (
                                        <span
                                          className="lobbies-friend-star"
                                          title="Friend"
                                          aria-label="Friend"
                                        >
                                          <Star size={12} fill="currentColor" />
                                        </span>
                                      )}
                                    </div>
                                    {(isHost || isFriend) && (
                                      <span
                                        className={`lobbies-player-role${!isHost && isFriend ? ' is-friend' : ''}`}
                                      >
                                        {isHost ? 'Host' : 'Friend'}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="lobbies-group-footer">
                            <div className="lobbies-group-status">
                              <span
                                className={`lobbies-status-pill${isFull ? ' is-full' : ''}`}
                              >
                                {isFull ? 'Full' : 'Open'}
                              </span>
                              {until && (
                                <span className="lobbies-until">
                                  <Clock size={12} aria-hidden="true" />
                                  <span>Until {until}</span>
                                </span>
                              )}
                            </div>

                            {canAct && (
                              <button
                                type="button"
                                className={`lobbies-btn ${r.joined ? 'lobbies-btn-danger' : 'lobbies-btn-tonal'}`}
                                disabled={busy}
                                onClick={() => handleToggleMembership(r)}
                              >
                                {r.joined ? (
                                  <LogOut size={14} aria-hidden="true" />
                                ) : (
                                  <UserPlus size={14} aria-hidden="true" />
                                )}
                                <span>
                                  {r.own
                                    ? 'Close lobby'
                                    : r.joined
                                      ? 'Leave lobby'
                                      : 'Join lobby'}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </section>
                  );
                }),
              )}
            </>
          )}
        </div>
      </div>

      {hostModalOpen && (
        <HostLobbyModal
          catalogue={catalogue}
          writable={writable}
          submitting={busy}
          onClose={() => setHostModalOpen(false)}
          onSubmit={handleCreateLobby}
        />
      )}
    </div>
  );
}
