import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, ExternalLink, Gamepad2, Search } from 'lucide-react';
import Lobbies, { Friends } from './Lobbies';
import Calendar from './Calendar';
import Conversation from './Conversation';
import './theme.css';
import './plugin.css';

type Game = {
  id: number;
  name: string;
  console: string;
  kind: 'title';
  verse_url: string;
  art_url: string;
};
declare const OPENPAK_GAMES: Game[];
declare const OPENPAK_APPROVAL_URL: string;
const games = OPENPAK_GAMES;
const communities = games.filter((g) => g.verse_url);
const consoles = [...new Set(communities.map((g) => g.console))].sort();
type Bridge = {
  actions: { executePluginAction(id: string, name: string, args: unknown): Promise<any> };
};
function api(command: string, data?: unknown) {
  if (command === 'catalogue') return Promise.resolve({ items: games });
  const host = window as Window & { __SHARKORD_STORE__?: Bridge };
  const store = host.__SHARKORD_STORE__;
  if (!store) return Promise.reject(Error('Sharkord unavailable'));
  return store.actions.executePluginAction('openpak', 'community', { command, data });
}

function GameCover({ game }: { game: Game }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="opk-cover">
      {failed || !game.art_url ? (
        <Gamepad2 size={20} />
      ) : (
        <img
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          src={'https://openpak.org' + game.art_url}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

function Directory({ account }: { account: string | null }) {
  const [query, search] = useState('');
  const [system, filter] = useState('');
  const [game, open] = useState<Game | null>(null);
  const [limit, show] = useState(40);
  const scroll = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const rows = communities.filter(
    (g) =>
      (!system || g.console === system) &&
      g.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  useEffect(() => {
    if (!game && list.current) list.current.scrollTop = scroll.current;
  }, [game]);
  function reset() {
    scroll.current = 0;
    show(40);
    if (list.current) list.current.scrollTop = 0;
  }
  if (game && account)
    return (
      <>
        <div className="opk-directory-bar">
          <button type="button" aria-label="All communities" onClick={() => open(null)}>
            <ArrowLeft size={17} />
          </button>
          <strong>{game.name}</strong>
          <span>{game.console}</span>
        </div>
        <div className="opk-directory-body">
          <Conversation me={{ account_id: account }} api={api} game={game} />
        </div>
      </>
    );
  return (
    <>
      <div className="opk-directory-bar">
        <label>
          <Search size={16} />
          <input
            aria-label="Search games"
            type="search"
            value={query}
            placeholder="Search games"
            onChange={(e) => {
              search(e.target.value);
              reset();
            }}
          />
        </label>
        <select
          aria-label="Console"
          value={system}
          onChange={(e) => {
            filter(e.target.value);
            reset();
          }}
        >
          <option value="">All consoles</option>
          {consoles.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <div ref={list} className="opk-directory-list">
        <p role="status">
          {rows.length === 1 ? '1 community' : rows.length + ' communities'}
          {!account && ' · Opens on OpenVerse'}
        </p>
        {rows.slice(0, limit).map((g) => {
          const info = (
            <>
              <GameCover game={g} />
              <span>
                <strong>{g.name}</strong>
                <small>{g.console}</small>
              </span>
            </>
          );
          return account ? (
            <button
              className="opk-game"
              key={g.id}
              onClick={() => {
                scroll.current = list.current?.scrollTop || 0;
                open(g);
              }}
            >
              {info}
              <ChevronRight size={16} />
            </button>
          ) : (
            <a
              className="opk-game"
              key={g.id}
              href={g.verse_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {info}
              <ExternalLink size={15} />
            </a>
          );
        })}
        {!rows.length && (
          <button
            onClick={() => {
              search('');
              filter('');
              reset();
            }}
          >
            Clear filters
          </button>
        )}
        {rows.length > limit && (
          <button onClick={() => show((n) => n + 40)}>Show more games</button>
        )}
      </div>
    </>
  );
}

type Viewer = { account_id?: string; enabled?: boolean; code?: string };
function Panel({ section = 'verse' }: { section?: 'friends' | 'calendar' | 'lobbies' | 'verse' }) {
  const [viewer, setViewer] = useState<Viewer>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  async function update(command = 'viewer') {
    const n = ++sequence.current;
    if (command !== 'viewer') setBusy(true);
    try {
      const data = await api(command);
      if (n === sequence.current) {
        setViewer(data);
        setFailed(false);
      }
    } catch {
      if (n === sequence.current) {
        setFailed(true);
        setViewer(undefined);
      }
    } finally {
      if (n === sequence.current) setBusy(false);
    }
  }
  useEffect(() => {
    void update();
    return () => {
      ++sequence.current;
    };
  }, []);
  useEffect(() => {
    if (busy) return;
    const refresh = () => {
      if (!document.hidden) void update();
    };
    const timer = setInterval(refresh, viewer?.code ? 4000 : 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [busy, viewer?.code]);
  const account = viewer?.account_id;
  return (
    <div className="opk-directory">
      {failed ? (
        <div className="opk-unlinked">
          <p>Couldn’t check your OpenPak connection.</p>
          <button className="opk-link-btn" onClick={() => void update()}>
            Try again
          </button>
        </div>
      ) : !viewer ? (
        <p role="status">Loading…</p>
      ) : (
        <>
          {viewer.enabled && (
            <div className="opk-link-bar">
              {account ? (
                <>
                  <span>OpenPak connected</span>
                  <button disabled={busy} onClick={() => void update('disconnect')}>
                    Disconnect
                  </button>
                </>
              ) : viewer.code ? (
                <>
                  <span>
                    Enter{' '}
                    <strong>
                      {viewer.code.slice(0, 4)}-{viewer.code.slice(4)}
                    </strong>{' '}
                    on{' '}
                    <a href={OPENPAK_APPROVAL_URL} target="_blank" rel="noopener noreferrer">
                      OpenPak
                    </a>{' '}
                    within 5 minutes. Keep this code private.
                  </span>
                  <button disabled={busy} onClick={() => void update('disconnect')}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <span>Use your OpenPak account</span>
                  <button
                    disabled={busy}
                    className="opk-link-btn"
                    onClick={() => void update('connect')}
                  >
                    Connect
                  </button>
                </>
              )}
            </div>
          )}
          {section === 'verse' ? (
            <Directory key={account ?? 'public'} account={account ?? null} />
          ) : account && section === 'friends' ? (
            <Friends key={account} api={api} />
          ) : account ? (
            <div className="opk-directory-body">
              {section === 'calendar' ? (
                <Calendar key={account} api={api} />
              ) : (
                <Lobbies key={account} api={api} me={{ account_id: account }} />
              )}
            </div>
          ) : (
            <div className="opk-unlinked">
              <Gamepad2 size={32} />
              <strong>OpenPak connection required</strong>
              <p>
                {section === 'calendar'
                  ? 'Connect to see your event schedule.'
                  : 'Sign in to see players.'}{' '}
                You can still browse game communities in OpenVerse.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export const pages = [
  { id: 'friends', label: 'OpenPak Friends', component: () => <Panel section="friends" /> },
  { id: 'calendar', label: 'Calendar', component: () => <Panel section="calendar" /> },
  { id: 'lobbies', label: 'Find players', component: () => <Panel section="lobbies" /> },
  { id: 'verse', label: 'OpenVerse', component: () => <Panel /> },
];
