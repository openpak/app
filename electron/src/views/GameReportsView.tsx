import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  ClipboardCheck,
  Gamepad2,
  RefreshCw,
  Search,
  ThumbsDown,
  ThumbsUp,
  Trophy,
} from 'lucide-react';
import type { CatalogueGame, GameReportOption, RankedGame, RankingPageData } from '../api/types';
import { GameArt } from '../components/BrandIcons';
import { useApp } from '../state/AppContext';
import './gaming.css';

type GamesTab = 'compatibility' | 'catalogue' | 'rankings';

function setupLabel(opt: GameReportOption): string {
  if (opt.client === 'Original hardware') {
    return 'Original hardware';
  }
  return opt.os ? `${opt.client} · ${opt.os}` : opt.client;
}

function rowKey(opt: GameReportOption): string {
  return `${opt.game}::${opt.client}::${opt.os}`;
}

export function GameReportsView() {
  const { client, catalogue, setRoute, refreshAll } = useApp();

  const [tab, setTab] = useState<GamesTab>('compatibility');
  const [options, setOptions] = useState<GameReportOption[] | null>(null);
  const [localCatalogue, setLocalCatalogue] = useState<CatalogueGame[]>(catalogue);
  const [rankedGames, setRankedGames] = useState<RankedGame[]>([]);
  const [selectedRankSlug, setSelectedRankSlug] = useState<string>('');
  const [rankingPage, setRankingPage] = useState<RankingPageData | null>(null);
  const [loadingRankings, setLoadingRankings] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [votingKey, setVotingKey] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [consoleFilter, setConsoleFilter] = useState('');
  const [setupFilter, setSetupFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    setLocalCatalogue(catalogue);
  }, [catalogue]);

  const loadReports = useCallback(
    async (background = false) => {
      if (background) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await client.getGameReports();
        setOptions(res.options ?? []);
        setError(null);
      } catch {
        setError('Could not load game compatibility reports.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client],
  );

  const loadRankingsList = useCallback(async () => {
    setLoadingRankings(true);
    try {
      const res = await client.getRankedGames();
      const games = res.games ?? [];
      setRankedGames(games);
      setSelectedRankSlug((prev) => (prev && games.some((g) => g.slug === prev) ? prev : games[0]?.slug ?? ''));
    } catch {
      setRankedGames([]);
    } finally {
      setLoadingRankings(false);
    }
  }, [client]);

  const loadRankingBoard = useCallback(
    async (slug: string, board?: string) => {
      if (!slug) {
        setRankingPage(null);
        return;
      }
      setLoadingRankings(true);
      try {
        const data = await client.getRankings(slug, board);
        setRankingPage(data);
      } catch {
        setRankingPage(null);
      } finally {
        setLoadingRankings(false);
      }
    },
    [client],
  );

  useEffect(() => {
    void loadReports(false);
  }, [loadReports]);

  useEffect(() => {
    if (tab === 'rankings' && rankedGames.length === 0) {
      void loadRankingsList();
    }
  }, [loadRankingsList, rankedGames.length, tab]);

  useEffect(() => {
    if (tab === 'rankings' && selectedRankSlug) {
      void loadRankingBoard(selectedRankSlug);
    }
  }, [loadRankingBoard, selectedRankSlug, tab]);

  const consoles = useMemo(() => {
    const set = new Set<string>();
    const source = tab === 'catalogue' ? localCatalogue : options ?? [];
    for (const o of source) {
      if (o.console) set.add(o.console);
    }
    return Array.from(set).sort();
  }, [localCatalogue, options, tab]);

  const setups = useMemo(() => {
    const set = new Set<string>();
    for (const o of options ?? []) {
      set.add(setupLabel(o));
    }
    return Array.from(set).sort((a, b) => {
      if (a === 'Original hardware') return -1;
      if (b === 'Original hardware') return 1;
      return a.localeCompare(b);
    });
  }, [options]);

  const artByGameId = useMemo(() => {
    const map = new Map<number, string>();
    for (const g of localCatalogue) {
      if (g.art_url) map.set(g.id, g.art_url);
    }
    return map;
  }, [localCatalogue]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (options ?? [])
      .filter((o) => {
        if (consoleFilter && o.console !== consoleFilter) return false;
        if (setupFilter && setupLabel(o) !== setupFilter) return false;
        if (q) {
          const hay = `${o.name} ${o.console} ${o.client} ${o.os}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.works + b.broken - (a.works + a.broken) ||
          a.name.localeCompare(b.name) ||
          setupLabel(a).localeCompare(setupLabel(b)),
      );
  }, [consoleFilter, options, query, setupFilter]);

  const filteredCatalogue = useMemo(() => {
    const q = query.trim().toLowerCase();
    return localCatalogue
      .filter((g) => {
        if (consoleFilter && g.console !== consoleFilter) return false;
        if (statusFilter && (g.status || '') !== statusFilter) return false;
        if (q && !`${g.name} ${g.console} ${g.status || ''}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const order: Record<string, number> = { live: 0, beta: 1, planned: 2, requestable: 3 };
        const oa = order[a.status || ''] ?? 4;
        const ob = order[b.status || ''] ?? 4;
        if (oa !== ob) return oa - ob;
        if ((b.votes ?? 0) !== (a.votes ?? 0)) return (b.votes ?? 0) - (a.votes ?? 0);
        return a.name.localeCompare(b.name);
      });
  }, [consoleFilter, localCatalogue, query, statusFilter]);

  const handleVote = async (opt: GameReportOption, works: boolean) => {
    const key = rowKey(opt);
    if (votingKey) return;
    setVotingKey(key);
    setError(null);
    try {
      const res = await client.getGameReports({
        game: opt.game,
        client: opt.client,
        os: opt.os,
        works,
      });
      setOptions(res.options ?? []);
    } catch {
      setError('Could not submit compatibility vote. Try again.');
    } finally {
      setVotingKey(null);
    }
  };

  const handleCatalogueVote = async (game: CatalogueGame) => {
    const key = `cat-${game.id}`;
    if (votingKey) return;
    setVotingKey(key);
    setError(null);
    try {
      const res = await client.voteRequest(game.id);
      setLocalCatalogue((prev) =>
        prev.map((g) => (g.id === game.id ? { ...g, votes: res.votes, voted: res.voted } : g)),
      );
    } catch (err: any) {
      setError(err?.message || 'Could not toggle vote for this title.');
    } finally {
      setVotingKey(null);
    }
  };

  const totalVotes = useMemo(
    () => filtered.reduce((sum, o) => sum + o.works + o.broken, 0),
    [filtered],
  );

  return (
    <section className="gm-view" aria-label="Games directory">
      <div className="gm-toolbar">
        <div className="view-tabs" role="tablist" aria-label="Games sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'compatibility'}
            className={`view-tab ${tab === 'compatibility' ? 'is-active' : ''}`}
            onClick={() => setTab('compatibility')}
          >
            <ClipboardCheck size={13} /> Compatibility
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'catalogue'}
            className={`view-tab ${tab === 'catalogue' ? 'is-active' : ''}`}
            onClick={() => setTab('catalogue')}
          >
            <Gamepad2 size={13} /> Catalogue
            {localCatalogue.length > 0 && <span className="view-tab-count">{localCatalogue.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'rankings'}
            className={`view-tab ${tab === 'rankings' ? 'is-active' : ''}`}
            onClick={() => setTab('rankings')}
          >
            <Trophy size={13} /> Rankings
          </button>
        </div>

        {tab !== 'rankings' && (
          <>
            <label className="gm-search-box">
              <Search size={14} />
              <input
                type="search"
                aria-label="Search games or setups"
                placeholder="Search games…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>

            <select
              className="gm-select"
              aria-label="Filter by console"
              value={consoleFilter}
              onChange={(e) => setConsoleFilter(e.target.value)}
            >
              <option value="">All consoles</option>
              {consoles.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {tab === 'compatibility' ? (
              <select
                className="gm-select"
                aria-label="Filter by tested setup"
                value={setupFilter}
                onChange={(e) => setSetupFilter(e.target.value)}
              >
                <option value="">All setups</option>
                {setups.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : (
              <select
                className="gm-select"
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="live">Live</option>
                <option value="beta">Beta</option>
                <option value="planned">Planned</option>
                <option value="requestable">Requestable</option>
              </select>
            )}
          </>
        )}

        <div className="gm-toolbar-spacer" />

        <button
          type="button"
          className="icon-btn"
          title="Refresh"
          aria-label="Refresh games"
          disabled={loading || refreshing}
          onClick={() => {
            if (tab === 'compatibility') void loadReports(true);
            else if (tab === 'catalogue') void refreshAll();
            else void loadRankingsList();
          }}
        >
          <RefreshCw size={14} className={refreshing || loadingRankings ? 'gm-spin' : ''} />
        </button>
      </div>

      <div className="gm-scroll">
        <div className="gm-inner">
          {error && (
            <div className="gm-banner is-error" role="alert">
              <AlertCircle size={14} />
              <span className="gm-banner-text">{error}</span>
            </div>
          )}

          {tab === 'compatibility' ? (
            loading && !options ? (
              <div className="empty-state" role="status">
                <RefreshCw size={22} className="gm-spin" />
                <strong>Loading game reports…</strong>
              </div>
            ) : (
              <>
                <div className="gm-section-head">
                  <h3>Compatibility directory</h3>
                  <small>
                    {filtered.length} {filtered.length === 1 ? 'setup' : 'setups'} · {totalVotes}{' '}
                    {totalVotes === 1 ? 'vote' : 'votes'}
                  </small>
                </div>

                {filtered.length === 0 ? (
                  <div className="empty-state">
                    <ClipboardCheck size={24} />
                    <strong>No matching game reports</strong>
                    <p>Adjust your search, console, or setup filters to see tested titles.</p>
                  </div>
                ) : (
                  <div className="gm-rep-grid">
                    {filtered.map((opt) => {
                      const key = rowKey(opt);
                      const art = opt.art_url || artByGameId.get(opt.game) || null;
                      const busy = votingKey === key;
                      const label = setupLabel(opt);

                      return (
                        <article className="gm-rep-tile" key={key}>
                          <button
                            type="button"
                            className="gm-rep-tile-head"
                            onClick={() => setRoute({ kind: 'game', gameId: opt.game })}
                          >
                            <GameArt src={art} size={52} radius={9} />
                            <strong className="gm-rep-tile-name">{opt.name}</strong>
                            <span className="gm-rep-tile-sub">
                              {opt.console} · {label}
                            </span>
                          </button>

                          <div className="gm-rep-tile-votes">
                            <button
                              type="button"
                              className={`gm-vote-btn ${opt.mine === 'works' ? 'is-works-active' : ''}`}
                              aria-pressed={opt.mine === 'works'}
                              aria-label={`Worked (${opt.works})`}
                              disabled={busy}
                              onClick={() => void handleVote(opt, true)}
                            >
                              <ThumbsUp size={12} />
                              <span>{opt.works}</span>
                            </button>
                            <button
                              type="button"
                              className={`gm-vote-btn ${opt.mine === 'broken' ? 'is-broken-active' : ''}`}
                              aria-pressed={opt.mine === 'broken'}
                              aria-label={`Didn’t work (${opt.broken})`}
                              disabled={busy}
                              onClick={() => void handleVote(opt, false)}
                            >
                              <ThumbsDown size={12} />
                              <span>{opt.broken}</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )
          ) : tab === 'catalogue' ? (
            filteredCatalogue.length === 0 ? (
              <div className="empty-state">
                <Gamepad2 size={24} />
                <strong>No matching titles</strong>
              </div>
            ) : (
              <div className="gm-rep-grid">
                {filteredCatalogue.map((g) => {
                  const hasVerse = Boolean(g.verse_url);
                  const votable = g.status === 'requestable' || g.status === 'planned';
                  const busy = votingKey === `cat-${g.id}`;
                  return (
                    <article className="gm-rep-tile" key={g.id}>
                      <button
                        type="button"
                        className="gm-rep-tile-head"
                        disabled={!hasVerse}
                        style={{ cursor: hasVerse ? 'pointer' : 'default' }}
                        onClick={() => hasVerse && setRoute({ kind: 'game', gameId: g.id })}
                      >
                        <GameArt src={g.art_url} size={52} radius={9} />
                        <strong className="gm-rep-tile-name">{g.name}</strong>
                        <span className="gm-rep-tile-sub">
                          {g.console}
                          {g.status ? ` · ${g.status}` : ''}
                        </span>
                      </button>

                      <div className="gm-rep-tile-votes">
                        {hasVerse ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ flex: 1 }}
                            onClick={() => setRoute({ kind: 'game', gameId: g.id })}
                          >
                            OpenVerse
                          </button>
                        ) : votable ? (
                          <button
                            type="button"
                            className={`gm-vote-btn ${g.voted ? 'is-works-active' : ''}`}
                            disabled={busy}
                            onClick={() => void handleCatalogueVote(g)}
                          >
                            <ArrowUp size={12} />
                            <span>{g.voted ? 'Voted' : 'Vote'} · {g.votes ?? 0}</span>
                          </button>
                        ) : (
                          <span className="badge">{g.status || 'Listed'}</span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : loadingRankings && rankedGames.length === 0 ? (
            <div className="empty-state">
              <RefreshCw size={20} className="gm-spin" />
              <strong>Loading leaderboards…</strong>
            </div>
          ) : rankedGames.length === 0 ? (
            <div className="empty-state">
              <Trophy size={24} />
              <strong>No leaderboards available yet</strong>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {rankedGames.map((rg) => (
                  <button
                    key={rg.slug}
                    type="button"
                    className={`chip ${selectedRankSlug === rg.slug ? 'is-active' : ''}`}
                    onClick={() => setSelectedRankSlug(rg.slug)}
                  >
                    {rg.name} ({rg.console})
                  </button>
                ))}
              </div>

              {rankingPage && rankingPage.boards.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {rankingPage.boards.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`btn btn-sm ${rankingPage.board === b.id ? 'btn-primary' : ''}`}
                      onClick={() => void loadRankingBoard(selectedRankSlug, b.id)}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              )}

              {rankingPage && rankingPage.entries.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {rankingPage.entries.map((entry) => (
                    <div
                      key={`${entry.rank}-${entry.name}`}
                      className="surface-card"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '9px 12px',
                        borderColor: entry.me ? 'var(--teal-border)' : undefined,
                        background: entry.me ? 'var(--teal-soft)' : undefined,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <span
                          className="badge"
                          style={{ minWidth: 32, justifyContent: 'center', fontVariantNumeric: 'tabular-nums' }}
                        >
                          #{entry.rank}
                        </span>
                        <strong className="truncate" style={{ fontSize: 13 }}>
                          {entry.name}
                        </strong>
                        {entry.region && <span className="badge">{entry.region}</span>}
                      </div>
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--teal)', fontVariantNumeric: 'tabular-nums' }}>
                        {entry.display || entry.value}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-state" style={{ minHeight: 180 }}>
                  <Trophy size={22} />
                  <strong>No scores recorded on this board yet</strong>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
