import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import type { AchievementGame, CatalogueGame } from '../api/types';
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
  if (!network || network !== consoleNetwork(title.console)) return false;
  const ids = [title.title_id, ...(title.title_ids ?? [])].filter(Boolean).map((id) => id!.toUpperCase());
  if (ids.length && game.title_ids.length && network !== 'ps3')
    return game.title_ids.some((id) => ids.includes(id.toUpperCase()));
  return !!game.name && normalizeGame(game.name) === normalizeGame(title.name);
}

export function GameAchievements({ gameId }: { gameId?: number }) {
  const { client, catalogue, setRoute } = useApp();
  const [games, setGames] = useState<AchievementGame[]>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const [query, setQuery] = useState('');
  const title = catalogue.find((g) => g.id === gameId);
  useEffect(() => {
    let current = true;
    setError(false);
    setGames(undefined);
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
  }, [client, attempt]);
  const entries = (games ?? [])
    .filter((game) => !gameId || (title && matchesGame(game, title)))
    .map((game) => {
      const matched = title || catalogue.find((t) => matchesGame(game, t));
      const label = matched?.name || game.name || 'Game name unavailable';
      const platform = networks[consoleNetwork(game.network) ?? ''] || 'Other console';
      return { game, label, platform };
    })
    .filter(({ label, platform }) =>
      (label + ' ' + platform).toLowerCase().includes(query.trim().toLowerCase()),
    );
  return (
    <div className="cp-page cp-achievements">
      <div className="cp-row">
        <h1>Achievements</h1>
        <button className="btn" onClick={() => setRoute({ kind: 'rewards', tab: 'trophies' })}>
          PS3 trophies
        </button>
      </div>
      {title && <h2>{title.name}</h2>}
      {!gameId && !!games?.length && (
        <input
          className="input"
          type="search"
          aria-label="Search achievements by game or console"
          placeholder="Search games or consoles"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {error ? (
        <div className="cp-card" role="alert">
          Couldn’t load achievements.
          <button className="btn" onClick={() => retry((n) => n + 1)}>
            Try again
          </button>
        </div>
      ) : !games ? (
        <p role="status">Loading achievements…</p>
      ) : !entries.length ? (
        <div className="cp-card">
          <Trophy aria-hidden="true" />
          <strong>{query ? 'No matching games' : 'No achievements recorded yet'}</strong>
          <p>
            {query
              ? 'Try another game or console.'
              : 'Unlocks and progress appear when a supported game syncs with OpenPak.'}
          </p>
          {gameId && (
            <button className="btn" onClick={() => setRoute({ kind: 'companion', page: 'achievements' })}>
              All achievements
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
                  {earned} unlocked · {game.items.length - earned} in progress
                </small>
              </summary>
              {game.items.map((item, index) => (
                <div className="cp-achievement" key={index}>
                  <Trophy size={18} aria-hidden="true" />
                  <div>
                    <strong>
                      {item.name || (item.unlocked_at ? 'Achievement unlocked' : 'Achievement in progress')}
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
                        aria-label={item.name || 'Achievement progress'}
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
