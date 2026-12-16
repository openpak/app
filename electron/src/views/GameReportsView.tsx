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
  Users,
} from 'lucide-react';
import type { CatalogueGame, FindPlayersSnapshot, GameReportOption, RankedGame, RankingPageData } from '../api/types';
import { GameArt } from '../components/BrandIcons';
import {
  GameFeatureList,
  GameHeroCard,
  ProgressRing,
  formatRelativeUpdated,
  formatTitleStatus,
  fullOpenPakUrl,
  progressTone,
  statusBadgeClass,
  summarizeGameFeatures,
} from '../components/GameDetailCard';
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
  const [liveSnapshot, setLiveSnapshot] = useState<FindPlayersSnapshot | null>(null);

  const loadLiveSnapshot = useCallback(async () => {
    try {
      const snap = await client.getLobbies();
      setLiveSnapshot(snap);
    } catch {
      // Live counts are optional; keep catalogue responsive if lobbies/status fails.
    }
  }, [client]);

  useEffect(() => {
    if (tab !== 'catalogue') return;
    void loadLiveSnapshot();
  }, [loadLiveSnapshot, tab]);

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

  const { onlineByGameId, onlineTotal, onlineTitles } = useMemo(() => {
    const counts = new Map<number, number>();
    if (!liveSnapshot || localCatalogue.length === 0) {
      return {
        onlineByGameId: counts,
        onlineTotal: liveSnapshot?.online ?? 0,
        onlineTitles: [] as Array<{ game: CatalogueGame; count: number }>,
      };
    }

    const normText = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const byTitleId = new Map<string, CatalogueGame>();
    const byConsoleName = new Map<string, CatalogueGame>();
    const byName = new Map<string, CatalogueGame>();

    for (const g of localCatalogue) {
      if (g.title_id) byTitleId.set(g.title_id.toLowerCase(), g);
      for (const tid of g.title_ids ?? []) {
        byTitleId.set(tid.toLowerCase(), g);
      }
      const nName = normText(g.name);
      if (nName) {
        if (!byName.has(nName)) byName.set(nName, g);
        const cKey = `${normText(g.console)}:${nName}`;
        if (!byConsoleName.has(cKey)) byConsoleName.set(cKey, g);
      }
    }

    const matchGame = (tid?: string, consoleHint?: string, titleHint?: string): CatalogueGame | undefined => {
      if (tid) {
        const hit = byTitleId.get(tid.trim().toLowerCase());
        if (hit) return hit;
      }
      const nTitle = titleHint ? normText(titleHint) : '';
      if (!nTitle) return undefined;
      if (consoleHint) {
        const hit = byConsoleName.get(`${normText(consoleHint)}:${nTitle}`);
        if (hit) return hit;
      }
      return byName.get(nTitle);
    };

    const statusSums = new Map<number, number>();
    for (const st of liveSnapshot.status_titles ?? []) {
      if (!st.players || st.players <= 0) continue;
      const g = matchGame(st.title_id, st.namespace, st.name);
      if (!g) continue;
      statusSums.set(g.id, (statusSums.get(g.id) ?? 0) + st.players);
    }

    const playingSums = new Map<number, number>();
    for (const p of liveSnapshot.playing ?? []) {
      if (!p.players || p.players <= 0) continue;
      const g = matchGame(undefined, p.console || p.network, p.title);
      if (!g) continue;
      playingSums.set(g.id, (playingSums.get(g.id) ?? 0) + p.players);
    }

    const roomSums = new Map<number, number>();
    for (const entry of liveSnapshot.games ?? []) {
      if (!entry.available || !entry.rooms?.length) continue;
      const g = matchGame(undefined, 'switch', entry.title);
      if (!g) continue;
      let totalInRooms = 0;
      for (const room of entry.rooms) {
        totalInRooms += room.members?.length ?? room.players?.length ?? 0;
      }
      if (totalInRooms > 0) {
        roomSums.set(g.id, (roomSums.get(g.id) ?? 0) + totalInRooms);
      }
    }

    const activePlayersByGame = new Map<number, Set<string>>();
    for (const ap of liveSnapshot.active_players ?? []) {
      const g = matchGame(ap.title_id, ap.namespace, ap.title);
      if (!g) continue;
      let seen = activePlayersByGame.get(g.id);
      if (!seen) {
        seen = new Set();
        activePlayersByGame.set(g.id, seen);
      }
      seen.add(ap.account_id);
    }

    const byId = new Map(localCatalogue.map((g) => [g.id, g]));
    for (const g of localCatalogue) {
      const n = Math.max(
        statusSums.get(g.id) ?? 0,
        playingSums.get(g.id) ?? 0,
        roomSums.get(g.id) ?? 0,
        activePlayersByGame.get(g.id)?.size ?? 0,
      );
      if (n > 0) counts.set(g.id, n);
    }

    const activeList = Array.from(counts.entries())
      .map(([id, count]) => ({ game: byId.get(id)!, count }))
      .filter((entry) => Boolean(entry.game))
      .sort((a, b) => b.count - a.count || a.game.name.localeCompare(b.game.name));

    const matchedSum = activeList.reduce((acc, item) => acc + item.count, 0);
    return {
      onlineByGameId: counts,
      onlineTotal: Math.max(liveSnapshot.online ?? 0, matchedSum),
      onlineTitles: activeList,
    };
  }, [liveSnapshot, localCatalogue]);

  const filteredCatalogue = useMemo(() => {
    const q = query.trim().toLowerCase();
    const order: Record<string, number> = {
      live: 0,
      beta: 1,
      alpha: 2,
      planned: 3,
      requestable: 4,
      'no-multiplayer': 5,
      'not-feasible': 6,
    };
    return localCatalogue
      .filter((g) => {
        if (consoleFilter && g.console !== consoleFilter) return false;
        if (statusFilter && (g.status || '') !== statusFilter) return false;
        if (
          q &&
          !`${g.name} ${g.console} ${g.status || ''} ${g.title_id || ''} ${(g.title_ids ?? []).join(' ')} ${g.backend || ''}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const oa = order[a.status || ''] ?? 7;
        const ob = order[b.status || ''] ?? 7;
        if (oa !== ob) return oa - ob;
        const pa = summarizeGameFeatures(a).progress;
        const pb = summarizeGameFeatures(b).progress;
        if (pb !== pa) return pb - pa;
        if ((b.votes ?? 0) !== (a.votes ?? 0)) return (b.votes ?? 0) - (a.votes ?? 0);
        return a.name.localeCompare(b.name);
      });
  }, [consoleFilter, localCatalogue, query, statusFilter]);

  const featuredGame = useMemo(() => {
    if (onlineTitles.length > 0) return onlineTitles[0].game;
    const liveGames = localCatalogue.filter((g) => g.status === 'live');
    const pool = liveGames.length > 0 ? liveGames : localCatalogue;
    if (pool.length === 0) return null;
    return [...pool].sort((a, b) => {
      const pb = summarizeGameFeatures(b).progress;
      const pa = summarizeGameFeatures(a).progress;
      if (pb !== pa) return pb - pa;
      return (b.votes ?? 0) - (a.votes ?? 0) || a.name.localeCompare(b.name);
    })[0];
  }, [localCatalogue, onlineTitles]);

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
                <option value="alpha">Alpha</option>
                <option value="planned">Planned</option>
                <option value="requestable">Requestable</option>
                <option value="no-multiplayer">No multiplayer</option>
                <option value="not-feasible">Not feasible</option>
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
            else if (tab === 'catalogue') {
              void refreshAll();
              void loadLiveSnapshot();
            } else void loadRankingsList();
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
            <>
              {!query.trim() && !consoleFilter && !statusFilter && (
                <>
                  <div className="gm-cat-summary">
                    <div>
                      <h2 className="gm-section-title" style={{ marginBottom: 4 }}>Supported games</h2>
                      <p className="gm-hero-notes">
                        What works on OpenPak today, who is playing right now, and what is being built next.
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <div className="gm-cat-kpi">
                        <span className="gm-cat-kpi-label">
                          <span className="gm-live-dot" aria-hidden="true" />
                          Online now
                        </span>
                        <span className="gm-cat-kpi-val">{onlineTotal}</span>
                        <span className="gm-cat-kpi-sub">
                          {onlineTitles.length > 0
                            ? `across ${onlineTitles.length} ${onlineTitles.length === 1 ? 'game' : 'games'}`
                            : 'no active sessions'}
                        </span>
                      </div>
                      <div className="gm-cat-kpi">
                        <span className="gm-cat-kpi-label">
                          <Gamepad2 size={12} aria-hidden="true" />
                          Library
                        </span>
                        <span className="gm-cat-kpi-val">{localCatalogue.length}</span>
                        <span className="gm-cat-kpi-sub">
                          {localCatalogue.filter((g) => g.status === 'live' || g.status === 'beta').length} playable
                        </span>
                      </div>
                    </div>
                  </div>

                  {featuredGame && (
                    <GameHeroCard
                      game={featuredGame}
                      onlineCount={onlineByGameId.get(featuredGame.id) ?? 0}
                      featured
                      actions={(
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => setRoute({ kind: 'game', gameId: featuredGame.id })}
                        >
                          {featuredGame.verse_url ? 'OpenVerse' : 'Open details'}
                        </button>
                      )}
                    />
                  )}

                  {onlineTitles.length > 0 && (
                    <section aria-label="Players online" style={{ marginBottom: 16 }}>
                      <div className="gm-cat-kpi-label" style={{ marginBottom: 8 }}>
                        <Users size={13} aria-hidden="true" />
                        <span>Players online</span>
                      </div>
                      <div className="gm-online-strip">
                        {onlineTitles.slice(0, 8).map(({ game: og, count }) => {
                          const bg = fullOpenPakUrl(og.art_url);
                          return (
                            <button
                              type="button"
                              key={og.id}
                              className="gm-online-strip-card"
                              onClick={() => setRoute({ kind: 'game', gameId: og.id })}
                            >
                              {bg && <img className="gm-art-backdrop" src={bg} alt="" loading="lazy" aria-hidden="true" />}
                              <div className="gm-cat-banner-fg">
                                <GameArt src={og.art_url} size={40} radius={9} />
                              </div>
                              <div className="gm-online-strip-info">
                                <strong>{og.name}</strong>
                                <div>
                                  <span className={statusBadgeClass(og.status)}>{formatTitleStatus(og.status)}</span>
                                </div>
                              </div>
                              <span className="gm-online-strip-count">{count}</span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}
                </>
              )}

              {filteredCatalogue.length === 0 ? (
                <div className="empty-state">
                  <Gamepad2 size={24} />
                  <strong>No matching titles</strong>
                </div>
              ) : (
                <div className="gm-cat-grid">
                  {filteredCatalogue.map((g) => {
                    const hasVerse = Boolean(g.verse_url);
                    const votable =
                      g.votable !== undefined
                        ? g.votable && (g.status === 'requestable' || g.status === 'planned')
                        : g.status === 'requestable' || g.status === 'planned';
                    const busy = votingKey === `cat-${g.id}`;
                    const online = onlineByGameId.get(g.id) ?? 0;
                    const bg = fullOpenPakUrl(g.art_url);
                    const { features, done, total, progress } = summarizeGameFeatures(g);
                    const tone = progressTone(progress);
                    const updatedText = formatRelativeUpdated(g.last_updated);

                    return (
                      <article
                        className={`gm-cat-card ${g.status === 'not-feasible' ? 'is-dimmed' : ''}`}
                        key={g.id}
                      >
                        <button
                          type="button"
                          className="gm-cat-banner"
                          onClick={() => setRoute({ kind: 'game', gameId: g.id })}
                        >
                          {bg && <img className="gm-art-backdrop" src={bg} alt="" loading="lazy" aria-hidden="true" />}
                          <div className="gm-cat-banner-fg">
                            <GameArt src={g.art_url} size={76} radius={14} />
                          </div>
                          <span className="gm-cat-tag-console">{g.console}</span>
                          {online > 0 && (
                            <span className="gm-cat-tag-live">
                              <span className="gm-live-dot" aria-hidden="true" />
                              {online} online
                            </span>
                          )}
                        </button>

                        <div className="gm-cat-body">
                          <div className="gm-cat-top">
                            <span className={statusBadgeClass(g.status)}>{formatTitleStatus(g.status)}</span>
                            {total > 0 && <ProgressRing pct={progress} size={40} />}
                          </div>

                          <button
                            type="button"
                            className="gm-cat-title-btn"
                            onClick={() => setRoute({ kind: 'game', gameId: g.id })}
                          >
                            {g.name}
                          </button>

                          {g.title_id && (
                            <code className="gm-tid">
                              {g.title_ids && g.title_ids.length > 1 ? g.title_ids.join(' · ') : g.title_id}
                            </code>
                          )}

                          {total > 0 ? (
                            <>
                              <div className="gm-prog-row">
                                <span>{done} of {total} features</span>
                                {g.backend && <strong>{g.backend}</strong>}
                              </div>
                              <div className="gm-prog-track" aria-hidden="true">
                                <div className={`gm-prog-fill ${tone}`} style={{ width: `${progress}%` }} />
                              </div>
                              <GameFeatureList features={features} limit={5} />
                            </>
                          ) : g.notes ? (
                            <p className="gm-hero-notes">{g.notes}</p>
                          ) : null}

                          {updatedText && <div className="gm-updated">{updatedText}</div>}
                        </div>

                        <div className="gm-cat-foot">
                          <button
                            type="button"
                            className={`btn btn-sm ${hasVerse ? 'btn-primary' : 'btn-ghost'}`}
                            onClick={() => setRoute({ kind: 'game', gameId: g.id })}
                          >
                            {hasVerse ? 'OpenVerse' : 'Details'}
                          </button>
                          {votable ? (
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
                            <span className={statusBadgeClass(g.status)}>{formatTitleStatus(g.status)}</span>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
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
