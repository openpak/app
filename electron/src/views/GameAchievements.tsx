import { useInterfaceText } from '../i18n/interfaceText';
import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import type { AchievementGame, CatalogueGame, CompanionCard } from '../api/types';
import { useApp } from '../state/AppContext';
import { normalizeConsoleKey } from '../utils/gameEvents';
import { normalizeGame } from '../utils/gameActivity';

const networks: Record<string, string> = {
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
};
export function consoleNetwork(consoleName: string) {
  const name = normalizeConsoleKey(consoleName);
  if (name === 'np') return 'ps3';
  return Object.prototype.hasOwnProperty.call(networks, name) ? name : undefined;
}

export function matchesGame(game: AchievementGame, title: CatalogueGame) {
  const network = consoleNetwork(game.network);
  const ids = [title.title_id, ...(title.title_ids ?? [])].filter(Boolean).map((id) => id!.toUpperCase());
  if (ids.length && game.title_ids.length) {
    if (game.title_ids.some((id) => ids.includes(id.toUpperCase()))) return true;
    if (network !== 'ps3') return false;
  }
  if (!network || network !== consoleNetwork(title.console)) return false;
  return !!game.name && normalizeGame(game.name) === normalizeGame(title.name);
}

export function GameAchievements({ gameId }: { gameId?: number }) {
  const ui = useInterfaceText();
  const { client, catalogue, setRoute, openPreferences } = useApp();
  const [card, setCard] = useState<CompanionCard | null>();
  const [games, setGames] = useState<AchievementGame[]>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const [query, setQuery] = useState('');
  const title = catalogue.find((g) => g.id === gameId);
  useEffect(() => {
    let current = true;
    setError(false);
    setGames(undefined);
    setCard(undefined);
    if (!gameId || consoleNetwork(title?.console ?? '') === 'ps3') {
      void client
        .getTrophies()
        .then((data) => {
          if (current) setCard(data);
        })
        .catch(() => {
          if (current) setCard(null);
        });
    }
    void client
      .getAchievements()
      .then((data) => {
        if (current) setGames(data.games);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [client, attempt, gameId, title?.console]);
  const entries = (games ?? [])
    .filter((game) => !gameId || (title && matchesGame(game, title)))
    .map((game) => {
      const matched = title || catalogue.find((t) => matchesGame(game, t));
      const label = matched?.name || game.name || 'Game name unavailable';
      const platform = networks[consoleNetwork(game.network) ?? ''] || 'Other console';
      return { game, label, platform };
    })
    .filter(({ label, platform }) =>
      (label + ' ' + platform + (platform === 'PS3' ? ' PlayStation trophies' : ''))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    );
  const ps3 = (games ?? []).filter((g) => consoleNetwork(g.network) === 'ps3');
  const trophyRows = (card?.rows ?? []).flatMap((row) => {
    const id = row.title.toLowerCase();
    const matches = (name: string, ids: (string | undefined)[]) =>
      ids.some((x) => x?.toLowerCase() === id) || normalizeGame(name) === normalizeGame(row.title);
    const game = catalogue.find(
      (g) => consoleNetwork(g.console) === 'ps3' && matches(g.name, [g.title_id, ...(g.title_ids ?? [])]),
    );
    if (gameId && game?.id !== gameId) return [];
    if (ps3.some((g) => matches(g.name || '', g.title_ids) || (game && matchesGame(g, game)))) return [];
    const label = game?.name || row.title;
    if (!(label + ' PS3 PlayStation trophies').toLowerCase().includes(query.trim().toLowerCase())) return [];
    return [{ ...row, label }];
  });
  const total = card?.stats.find((s) => s.key === 'trophies.total')?.value;
  return (
    <div className="cp-page cp-achievements">
      <h1>{ui("ui.Achievements")}</h1>
      {title && <h2>{title.name}</h2>}
      {!gameId && (!!games?.length || !!card?.rows.length) && (
        <input
          className="input"
          type="search"
          aria-label={ui("ui.Search achievements by game or console")}
          placeholder={ui("ui.Search games or consoles")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {!gameId && card && !card.linked && !query && (
        <button className="btn" onClick={() => openPreferences('account')}>
          {ui("ui.Link PS3 for trophies")}
        </button>
      )}
      {card === null && (
        <button className="btn" onClick={() => retry((n) => n + 1)}>
          {ui("ui.Retry PS3 trophy sync")}
        </button>
      )}
      {card?.linked && (trophyRows.length > 0 || (!gameId && !query && !!total)) && (
        <details className="cp-game-progress" open={!!gameId || !entries.length}>
          <summary>{ui("ui.PS3 trophies")}{!gameId && !query && total ? ' · ' + total + ' earned' : ''}</summary>
          {!gameId && !query && (
            <div className="cp-trophy-stats">
              {card.stats
                .filter((s) => /^trophies\.(points|gold|silver|platinum|bronze)$/.test(s.key))
                .map((s) => (
                  <span key={s.key}>
                    {s.key.split('.')[1]} · {s.value}
                  </span>
                ))}
            </div>
          )}
          {trophyRows.map((row) => (
            <div className="cp-achievement" key={row.title}>
              <Trophy size={18} />
              <div>
                <strong>{row.label}</strong>
                <small>
                  {row.value}
                  {row.value && !row.value.endsWith('%') ? ' earned' : ''} {row.sub && ' · ' + row.sub}
                </small>
              </div>
            </div>
          ))}
        </details>
      )}
      {error ? (
        <div className="cp-card" role="alert">
          {ui("ui.Couldn’t load achievements.")}
          <button className="btn" onClick={() => retry((n) => n + 1)}>
            {ui("ui.Try again")}
          </button>
        </div>
      ) : !games ? (
        <p role="status">{ui("ui.Loading achievements…")}</p>
      ) : !entries.length && trophyRows.length ? null : !entries.length ? (
        <div className="cp-card">
          <Trophy aria-hidden="true" />
          <strong>{query ? ui("ui.No matching games") : ui("ui.No achievements recorded yet")}</strong>
          <p>
            {query
              ? ui("ui.Try another game or console.")
              : ui("ui.Unlocks and progress appear when a supported game syncs with OpenPak.")}
          </p>
          {gameId && (
            <button className="btn" onClick={() => setRoute({ kind: 'companion', page: 'achievements' })}>
              {ui("ui.All achievements")}
            </button>
          )}
        </div>
      ) : (
        entries.map(({ game, label, platform }, i) => {
          const earned = game.items.filter((item) => item.unlocked_at).length;
          return (
            <details
              className="cp-game-progress"
              key={game.network + game.title_ids.join(',') + i}
              open={!!gameId || entries.length === 1}
            >
              <summary>
                {label} · {platform}
                <small>
                  {earned} {ui("ui.unlocked ·")} {game.items.length - earned} {ui("ui.in progress")}
                </small>
              </summary>
              {game.items.map((item, index) => (
                <div className="cp-achievement" key={index}>
                  <Trophy size={18} aria-hidden="true" />
                  <div>
                    <strong>
                      {item.name || (item.unlocked_at ? ui("ui.Achievement unlocked") : ui("ui.Achievement in progress"))}
                    </strong>
                    {item.description && <p>{item.description}</p>}
                    <small>
                      {item.grade && item.grade + ' · '}
                      {item.unlocked_at
                        ? 'Unlocked ' + new Date(item.unlocked_at).toLocaleDateString()
                        : item.progress + '% complete'}
                    </small>
                    {!item.unlocked_at && (
                      <progress
                        aria-label={item.name || ui("ui.Achievement progress")}
                        max={100}
                        value={item.progress}
                      />
                    )}
                  </div>
                </div>
              ))}
            </details>
          );
        })
      )}
    </div>
  );
}
