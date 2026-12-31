import { useInterfaceText } from './i18n/interfaceText';
import { useEffect, useState } from 'react';
import { ChevronDown, Gamepad2, Lock, RefreshCw, Search, UserRound, Users } from 'lucide-react';
import Conversation from './Conversation';
import './theme.css';
import './lobbies.css';

type API = (command: string, data?: unknown) => Promise<any>;
type Room = { private?: boolean; players: string[]; capacity: number };
type Game = { title: string; console: string; network: string; players?: number; rooms: Room[] };
type Friend = {
  account_id: string;
  handle: string;
  online: boolean;
  namespace?: string;
  status?: string;
  title_name?: string;
  avatar_url?: string;
};
type Snapshot = {
  games: { title: string; available: boolean; rooms: Room[] }[];
  playing?: Game[];
  networks?: Record<string, number>;
  online?: number;
};
const systems: Record<string, string> = {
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
const label = (net: string) => systems[net] || net.toUpperCase();
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
function activeGames(s: Snapshot) {
  const rows = new Map<string, Game>();
  for (const g of s.playing ?? [])
    if (g.players && g.players > 0) rows.set(g.network + ':' + norm(g.title), { ...g, rooms: [] });
  // The current room feeds all come from Switch. Other platforms have separate counts.
  for (const g of s.games) {
    if (!g.available) continue;
    const rooms = (g.rooms ?? []).filter((r) => r.players?.length);
    if (!rooms.length) continue;
    const key = 'switch:' + norm(g.title);
    const row = rows.get(key) ?? {
      title: g.title,
      network: 'switch',
      console: 'Switch',
      rooms: [],
    };
    rows.set(key, { ...row, rooms });
  }
  return [...rows.values()].sort(
    (a, b) =>
      (b.players ?? 0) - (a.players ?? 0) ||
      b.rooms.length - a.rooms.length ||
      a.title.localeCompare(b.title),
  );
}

function useLive<T>(api: API, command: string, delay: number) {
  const [value, set] = useState<T>();
  const [failed, fail] = useState(false);
  const [stamp, time] = useState<Date>();
  const [tick, refresh] = useState(0);
  useEffect(() => {
    let done = false,
      pending = false;
    async function read() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const data = await api(command);
        if (!done) {
          set(data);
          fail(false);
          time(new Date());
        }
      } catch {
        if (!done) {
          fail(true);
          set(undefined);
        }
      } finally {
        pending = false;
      }
    }
    void read();
    const timer = setInterval(read, delay);
    document.addEventListener('visibilitychange', read);
    return () => {
      done = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [api, command, delay, tick]);
  return { value, failed, stamp, refresh: () => refresh((n) => n + 1) };
}

function Picture({ src, game = false }: { src?: string; game?: boolean }) {
  const [broken, set] = useState('');
  const path = src?.replace(/^https:\/\/openpak\.org\//, '/');
  return (
    <span className={game ? 'opk-cover' : 'opk-face'}>
      {path && /^\/(media|titles|static)\//.test(path) && broken !== path ? (
        <img
          src={'https://openpak.org' + path}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => set(path)}
        />
      ) : game ? (
        <Gamepad2 size={21} />
      ) : (
        <UserRound size={15} />
      )}
    </span>
  );
}
function Toolbar({
  title,
  query,
  search,
  refresh,
}: {
  title: string;
  query: string;
  search: (q: string) => void;
  refresh: () => void;
}) {
  const ui = useInterfaceText();
  return (
    <div className="opk-directory-bar">
      <label>
        <Search size={16} />
        <input
          aria-label={title}
          type="search"
          value={query}
          placeholder={title}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <button aria-label={ui("ui.Refresh")} onClick={refresh}>
        <RefreshCw size={16} />
      </button>
    </div>
  );
}
type Roster = { friends: Friend[] };
export function Friends({ api }: { api: API }) {
  const ui = useInterfaceText();
  const { value, failed, refresh } = useLive<Roster>(api, 'friends', 20000);
  const [q, search] = useState('');
  const rows = (value?.friends ?? [])
    .filter((f) => ('@' + f.handle).toLowerCase().includes(q.trim().toLowerCase()))
    .sort(
      (a, b) =>
        Number(b.online) - Number(a.online) || (a.handle || '').localeCompare(b.handle || ''),
    );
  return (
    <>
      <Toolbar title={ui("ui.Search friends")} query={q} search={search} refresh={refresh} />
      <div className="opk-directory-list">
        <p role="status">
          {failed
            ? 'Couldn’t load your friends.'
            : !value
              ? ui("ui.Loading friends…")
              : !rows.length
                ? q
                  ? ui("ui.No matching friends")
                  : ui("ui.No OpenPak friends yet")
                : rows.filter((f) => f.online).length + ' online · ' + rows.length + ' friends'}
        </p>
        {rows.map((f) => (
          <div key={f.account_id} className="opk-game">
            <Picture src={f.avatar_url} />
            <span>
              <strong>{f.handle ? '@' + f.handle : ui("ui.Friend")}</strong>
              <small>
                {f.title_name ||
                  ({ dnd: 'Do not disturb', away: 'Away' } as Record<string, string>)[
                    f.status ?? ''
                  ] ||
                  (f.online ? ui("ui.Online") : ui("ui.Offline"))}
              </small>
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

export default function Lobbies({ api, me }: { api: API; me: { account_id: string } }) {
  const ui = useInterfaceText();
  const { value: s, failed, stamp, refresh } = useLive<Snapshot>(api, 'lobbies', 10000);
  const { value: roster } = useLive<Roster>(api, 'friends', 30000);
  const [catalogue, setGames] = useState<
    { name: string; id: number; console: string; art_url: string; verse_url: string }[]
  >([]);
  const [discussion, open] = useState<(typeof catalogue)[number]>();
  const [filter, select] = useState('all');
  useEffect(() => {
    void api('catalogue')
      .then((data) => setGames(data.items))
      .catch(() => setGames([]));
  }, [api]);
  const [network, choose] = useState('');
  const [q, search] = useState('');
  const all = s ? activeGames(s) : [];
  const networks = new Set([
    ...Object.keys(s?.networks ?? {}).filter((n) => s?.networks?.[n]),
    ...all.map((g) => g.network),
    ...(network ? [network] : []),
  ]);
  const rows = all
    .map((g) => {
      const system = g.console || label(g.network);
      const game = catalogue.find(
        (c) => norm(c.name) === norm(g.title) && norm(c.console) === norm(system),
      );
      const friends = (roster?.friends ?? []).filter(
        (f) =>
          f.handle &&
          ((f.title_name && norm(f.title_name) === norm(g.title) && f.namespace === g.network) ||
            g.rooms.some((r) => r.players.includes(f.account_id))),
      );
      const spots = g.rooms.reduce(
        (n, r) => n + (r.private ? 0 : Math.max(0, r.capacity - r.players.length)),
        0,
      );
      return { ...g, game, system, friends, spots };
    })
    .filter(
      (g) =>
        (!network || g.network === network) &&
        g.title.toLowerCase().includes(q.trim().toLowerCase()) &&
        (filter === 'all' || (filter === 'friends' ? g.friends.length : g.spots)),
    )
    .sort(
      (a, b) => b.friends.length - a.friends.length || Number(b.spots > 0) - Number(a.spots > 0),
    );
  if (discussion)
    return (
      <div className="opk-live">
        <div className="opk-directory-bar">
          <button onClick={() => open(undefined)}>{ui("ui.← Find players")}</button>
          <strong>{discussion.name}</strong>
        </div>
        <div className="opk-directory-body">
          <Conversation key={discussion.id} api={api} me={me} game={discussion} />
        </div>
      </div>
    );
  const missing = s?.games.filter((g) => !g.available).length;
  return (
    <div className="opk-live">
      <Toolbar title={ui("ui.Search active games")} query={q} search={search} refresh={refresh} />
      <div className="opk-live-scroll">
        {!s ? (
          <p role="status">
            {failed
              ? 'Couldn’t load network activity. Try refreshing.'
              : ui("ui.Checking network activity…")}
          </p>
        ) : (
          <>
            <div className="opk-live-heading">
              <strong>{ui("ui.Connected players")}</strong>
              <small>{ui("ui.Updated")} {stamp?.toLocaleTimeString()}</small>
            </div>
            <div className="opk-networks">
              {[
                '',
                ...[...networks].sort((a, b) => (s.networks?.[b] ?? 0) - (s.networks?.[a] ?? 0)),
              ].map((n) => (
                <button
                  key={n}
                  aria-pressed={n === network}
                  onClick={() => choose(n === network ? '' : n)}
                >
                  <span>{n ? label(n) : ui("ui.All networks")}</span>
                  <b>{(n ? s.networks?.[n] : s.online) ?? '–'}</b>
                </button>
              ))}
            </div>
            <div className="opk-live-heading">
              <strong>{ui("ui.Now playing")}</strong>
              <small>
                {rows.length} {rows.length === 1 ? 'game' : 'games'} ·{' '}
                {rows.reduce((n, g) => n + g.rooms.length, 0)} {ui("ui.rooms")}
              </small>
            </div>
            <div className="opk-filters">
              {[
                ['all', 'All games'],
                ['friends', 'With friends'],
                ['spots', 'Public spots'],
              ].map(([id, name]) => (
                <button key={id} aria-pressed={filter === id} onClick={() => select(id)}>
                  {name}
                </button>
              ))}
            </div>
            {(!s.playing || !!missing || !s.games.length) && (
              <p role="status">
                {!s.playing ? ui("ui.Player totals unavailable. ") : ''}
                {missing || !s.games.length ? ui("ui.Some room feeds are unavailable.") : ''}
              </p>
            )}
            {!rows.length && (
              <p>
                {q
                  ? ui("ui.No games match your search.")
                  : filter === 'friends'
                    ? ui("ui.No friends sharing a game here.")
                    : filter === 'spots'
                      ? ui("ui.No public spots reported.")
                      : ui("ui.No active titles reported.")}
              </p>
            )}
            {rows.map((g) => {
              const { system, game, friends, spots } = g;
              const key = g.network + ':' + g.title;
              const heading = (
                <>
                  <Picture game src={game?.art_url} />
                  <span className="opk-live-title">
                    <strong>{g.title}</strong>
                    <small>
                      {system} ·{' '}
                      {g.rooms.length
                        ? g.rooms.length + (g.rooms.length === 1 ? ' room' : ' rooms')
                        : ui("ui.No rooms reported")}
                      {spots > 0 && ' · ' + spots + ' public ' + (spots === 1 ? 'spot' : 'spots')}
                    </small>
                    {friends.length > 0 && (
                      <small className="opk-with">
                        {friends.map((f) => '@' + f.handle).join(', ')}
                      </small>
                    )}
                  </span>
                  {g.players !== undefined && (
                    <span className="opk-live-count">
                      <Users size={15} />
                      {g.players} {ui("ui.playing")}
                    </span>
                  )}
                </>
              );
              const discuss = game?.verse_url ? (
                <button className="opk-discuss" onClick={() => open(game)}>
                  {ui("ui.Discuss on OpenVerse")}
                </button>
              ) : null;
              if (!g.rooms.length)
                return (
                  <section className="opk-match" key={key}>
                    <div className="opk-live-game">{heading}</div>
                    {discuss}
                  </section>
                );
              return (
                <section className="opk-match" key={key}>
                  <details>
                    <summary className="opk-live-game">
                      {heading}
                      <ChevronDown size={16} />
                    </summary>
                    {g.rooms.map((r, i) => (
                      <div className="opk-room" key={i}>
                        <div className="opk-live-heading">
                          <span>
                            {r.private ? <Lock size={14} /> : <Users size={14} />}{' '}
                            {r.private ? ui("ui.Private") : ui("ui.Public")} {ui("ui.room")} {i + 1}
                          </span>
                          <b>
                            {r.players.length}/{r.capacity}
                          </b>
                        </div>
                        {(!r.private || r.players.some(Boolean)) && (
                          <div className="opk-roster">
                            {r.players.map((id, j) => {
                              const self = id === 'self' || id === me.account_id;
                              const friend = id
                                ? roster?.friends.find((f) => f.account_id === id)
                                : undefined;
                              if (r.private && !friend?.handle) return null;
                              return (
                                <span key={j}>
                                  <Picture src={friend?.avatar_url} />
                                  {self
                                    ? ui("ui.You")
                                    : friend?.handle
                                      ? '@' + friend.handle
                                      : 'Player ' + (j + 1)}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </details>
                  {discuss}
                </section>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
