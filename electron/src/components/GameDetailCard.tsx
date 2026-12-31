import { useInterfaceText } from '../i18n/interfaceText';
import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronUp, Circle, Star } from 'lucide-react';
import type { CatalogueGame, TitleFeature } from '../api/types';
import { GameArt } from './BrandIcons';

export function fullOpenPakUrl(src?: string | null): string | null {
  if (!src) return null;
  if (/^\/(titles|static|media)\//.test(src)) {
    return `https://openpak.org${src}`;
  }
  if (src.startsWith('https://openpak.org/')) {
    return src;
  }
  return null;
}

export function formatTitleStatus(status?: string): string {
  switch ((status || '').toLowerCase()) {
    case 'live':
      return 'Live';
    case 'beta':
      return 'Beta';
    case 'alpha':
      return 'Alpha';
    case 'planned':
      return 'Planned';
    case 'requestable':
      return 'Requestable';
    case 'in-development':
      return 'In development';
    case 'no-multiplayer':
      return 'No multiplayer';
    case 'not-feasible':
      return 'Not feasible';
    default:
      return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Listed';
  }
}

export function statusBadgeClass(status?: string): string {
  switch ((status || '').toLowerCase()) {
    case 'live':
      return 'badge gm-status-live';
    case 'beta':
      return 'badge badge-teal';
    case 'alpha':
    case 'in-development':
      return 'badge badge-warn';
    case 'not-feasible':
      return 'badge badge-danger';
    default:
      return 'badge';
  }
}

export function formatRelativeUpdated(iso?: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Updated just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `Updated ${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 14) return `Updated ${diffDay}d ago`;
  return `Updated ${new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

export function summarizeGameFeatures(game: Pick<CatalogueGame, 'features' | 'features_done' | 'features_total' | 'progress'>): {
  features: TitleFeature[];
  done: number;
  total: number;
  progress: number;
} {
  const features = game.features ?? [];
  const total = game.features_total ?? features.length;
  const done = game.features_done ?? features.filter((f) => f.supported).length;
  const progress =
    game.progress !== undefined
      ? Math.max(0, Math.min(100, Math.round(game.progress)))
      : total > 0
        ? Math.round((100 * done) / total)
        : 0;
  return { features, done, total, progress };
}

export function progressTone(pct: number): 'is-ok' | 'is-warn' | 'is-idle' {
  if (pct >= 100) return 'is-ok';
  if (pct > 0) return 'is-warn';
  return 'is-idle';
}

export function ProgressRing({
  pct,
  size = 44,
}: {
  pct: number;
  size?: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const r = 19;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);
  const tone = progressTone(clamped);

  return (
    <svg
      className={`gm-ring ${tone}`}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-label={`${clamped}% complete`}
    >
      <circle className="gm-ring-bg" cx="24" cy="24" r={r} />
      <circle
        className="gm-ring-fg"
        cx="24"
        cy="24"
        r={r}
        strokeDasharray={circ.toFixed(2)}
        strokeDashoffset={offset.toFixed(2)}
      />
      <text className="gm-ring-txt" x="24" y="24">
        {clamped}%
      </text>
    </svg>
  );
}

export function GameFeatureList({
  features,
  columns = 1,
  limit,
}: {
  features: TitleFeature[];
  columns?: 1 | 2;
  limit?: number;
}) {
  const ui = useInterfaceText();
  if (!features.length) return null;
  const shown = limit && features.length > limit ? features.slice(0, limit) : features;
  const extra = limit && features.length > limit ? features.length - limit : 0;

  return (
    <>
      <ul className={`gm-feat-list ${columns === 2 ? 'is-two-col' : ''}`}>
        {shown.map((f) => (
          <li key={f.label} className={`gm-feat-item ${f.supported ? 'is-done' : 'is-todo'}`}>
            {f.supported ? (
              <Check size={13} className="gm-feat-ic" aria-hidden="true" />
            ) : (
              <Circle size={12} className="gm-feat-ic" aria-hidden="true" />
            )}
            <span>{f.label}</span>
          </li>
        ))}
      </ul>
      {extra > 0 && <div className="gm-feat-extra">+{extra} {ui("ui.more features")}</div>}
    </>
  );
}

export function GameHeroCard({
  game,
  onlineCount = 0,
  featured = false,
  compact = false,
  collapsible = false,
  expanded,
  defaultExpanded = false,
  onToggleExpanded,
  actions,
}: {
  game: CatalogueGame;
  onlineCount?: number;
  featured?: boolean;
  compact?: boolean;
  collapsible?: boolean;
  expanded?: boolean;
  defaultExpanded?: boolean;
  onToggleExpanded?: () => void;
  actions?: ReactNode;
}) {
  const ui = useInterfaceText();
  const { features, done, total, progress } = summarizeGameFeatures(game);
  const bg = fullOpenPakUrl(game.art_url);
  const updatedText = formatRelativeUpdated(game.last_updated);
  const tone = progressTone(progress);
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);

  if (collapsible) {
    const isExpanded = expanded ?? internalExpanded;
    const toggle = () => {
      if (onToggleExpanded) onToggleExpanded();
      else setInternalExpanded((v) => !v);
    };

    return (
      <article
        className={`gm-hero-card is-collapsible${isExpanded ? ' is-expanded' : ''}`}
        aria-label={featured ? ui("ui.Featured game") : `${game.name} details`}
      >
        <button
          type="button"
          className="gm-hero-compact-trigger"
          onClick={toggle}
          aria-expanded={isExpanded}
        >
          <span className="gm-hero-compact-logo">
            {bg && <img className="gm-art-backdrop" src={bg} alt="" loading="lazy" aria-hidden="true" />}
            <span className="gm-hero-compact-art">
              <GameArt src={game.art_url} size={48} radius={10} />
            </span>
          </span>

          <span className="gm-hero-compact-main">
            <span className="gm-hero-compact-top">
              <h3 className="gm-hero-title">{game.name}</h3>
              <span className="gm-hero-badges">
                <span className={statusBadgeClass(game.status)}>{formatTitleStatus(game.status)}</span>
                <span className="badge">{game.console}</span>
                {featured && (
                  <span className="badge badge-warn">
                    <Star size={11} /> {ui("ui.Featured")}
                  </span>
                )}
                {onlineCount > 0 && (
                  <span className="badge gm-status-live">
                    <span className="gm-live-dot" aria-hidden="true" />
                    {onlineCount} {onlineCount === 1 ? 'player' : 'players'} {ui("ui.online")}
                  </span>
                )}
              </span>
            </span>
            <span className="gm-hero-sub">
              {total > 0 ? `${done} of ${total} features` : formatTitleStatus(game.status)}
              {game.backend ? ` · ${game.backend}` : ''}
              {game.category ? ` · ${game.category}` : ''}
            </span>
          </span>

          <span className="gm-hero-compact-right">
            {total > 0 && <ProgressRing pct={progress} size={38} />}
            <span className="gm-hero-chevron" aria-hidden="true">
              {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </span>
          </span>
        </button>

        {isExpanded && (
          <div className="gm-hero-expand-body">
            {game.title_id && (
              <code className="gm-tid">
                {game.title_ids && game.title_ids.length > 1
                  ? game.title_ids.join(' · ')
                  : game.title_id}
              </code>
            )}

            {total > 0 && (
              <div className="gm-prog-track" aria-hidden="true">
                <div className={`gm-prog-fill ${tone}`} style={{ width: `${progress}%` }} />
              </div>
            )}

            {features.length > 0 ? (
              <GameFeatureList features={features} columns={2} />
            ) : game.notes ? (
              <p className="gm-hero-notes">{game.notes}</p>
            ) : null}

            {(updatedText || actions) && (
              <div className="gm-hero-foot">
                <span className="gm-updated">{updatedText}</span>
                {actions && <div className="gm-hero-actions">{actions}</div>}
              </div>
            )}
          </div>
        )}
      </article>
    );
  }

  return (
    <article className={`gm-hero-card ${compact ? 'is-compact' : ''}`} aria-label={featured ? ui("ui.Featured game") : `${game.name} details`}>
      <div className="gm-hero-media">
        {bg && <img className="gm-art-backdrop" src={bg} alt="" loading="lazy" aria-hidden="true" />}
        <div className="gm-hero-art-fg">
          <GameArt src={game.art_url} size={compact ? 84 : 112} radius={16} />
        </div>
      </div>

      <div className="gm-hero-content">
        <div className="gm-hero-badges">
          <span className={statusBadgeClass(game.status)}>{formatTitleStatus(game.status)}</span>
          <span className="badge">{game.console}</span>
          {featured && (
            <span className="badge badge-warn">
              <Star size={11} /> {ui("ui.Featured")}
            </span>
          )}
          {onlineCount > 0 && (
            <span className="badge gm-status-live">
              <span className="gm-live-dot" aria-hidden="true" />
              {onlineCount} {onlineCount === 1 ? 'player' : 'players'} {ui("ui.online")}
            </span>
          )}
        </div>

        <div className="gm-hero-head">
          <div style={{ minWidth: 0 }}>
            <h3 className="gm-hero-title">{game.name}</h3>
            <div className="gm-hero-sub">
              {total > 0 ? `${done} of ${total} features` : formatTitleStatus(game.status)}
              {game.backend ? ` · ${game.backend}` : ''}
              {game.category ? ` · ${game.category}` : ''}
            </div>
            {game.title_id && (
              <code className="gm-tid">
                {game.title_ids && game.title_ids.length > 1
                  ? game.title_ids.join(' · ')
                  : game.title_id}
              </code>
            )}
          </div>
          {total > 0 && <ProgressRing pct={progress} size={46} />}
        </div>

        {total > 0 && (
          <div className="gm-prog-track" aria-hidden="true">
            <div className={`gm-prog-fill ${tone}`} style={{ width: `${progress}%` }} />
          </div>
        )}

        {features.length > 0 ? (
          <GameFeatureList features={features} columns={2} />
        ) : game.notes ? (
          <p className="gm-hero-notes">{game.notes}</p>
        ) : null}

        {(updatedText || actions) && (
          <div className="gm-hero-foot">
            <span className="gm-updated">{updatedText}</span>
            {actions && <div className="gm-hero-actions">{actions}</div>}
          </div>
        )}
      </div>
    </article>
  );
}
