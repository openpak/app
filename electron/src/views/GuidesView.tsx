import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  LifeBuoy,
  Play,
  Search,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  GUIDE_LANGUAGES,
  GUIDES_CATALOG,
  resolveGuideLang,
  type GuideCategory,
  type GuideEntry,
  type GuideLang,
} from '../data/guidesCatalog';
import './guides.css';

const CATEGORY_LABELS: Record<'all' | GuideCategory, string> = {
  all: 'All',
  setup: 'Setup & Updates',
  errors: 'Error Fixes',
  advanced: 'Advanced',
  community: 'Rewards & Support',
};

const ERROR_CODE_RE = /^\d{4}-\d{4}$/;

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function guideMediaBase(clientBaseUrl?: string): string {
  const base = (clientBaseUrl || 'https://openpak.org').replace(/\/+$/, '');
  return `${base}/media/guides`;
}

function GuideThumb({
  guide,
  lang,
  mediaBase,
}: {
  guide: GuideEntry;
  lang: GuideLang;
  mediaBase: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = `${mediaBase}/thumbs/${lang}/${guide.slug}.png`;

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <div className="guide-thumb">
      {failed ? (
        <div className="guide-thumb-fallback" aria-hidden="true">
          {guide.number}
        </div>
      ) : (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
      <span className="guide-num">#{guide.number}</span>
      <span className="guide-play-badge" aria-hidden="true">
        <span className="guide-play-circle">
          <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
        </span>
      </span>
      <span className="guide-duration">{formatDuration(guide.durations[lang] ?? 45)}</span>
    </div>
  );
}

export function GuidesView({ initialSlug }: { initialSlug?: string }) {
  const { client, lang, setRoute } = useApp();
  const mediaBase = useMemo(() => guideMediaBase(client?.baseUrl), [client?.baseUrl]);

  const [guideLang, setGuideLang] = useState<GuideLang>(() => resolveGuideLang(lang));
  const [category, setCategory] = useState<'all' | GuideCategory>('all');
  const [query, setQuery] = useState('');
  const [activeSlug, setActiveSlug] = useState<string | null>(() => {
    if (!initialSlug) return null;
    return GUIDES_CATALOG.some((g) => g.slug === initialSlug) ? initialSlug : null;
  });
  const [videoError, setVideoError] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialSlug && GUIDES_CATALOG.some((g) => g.slug === initialSlug)) {
      setActiveSlug(initialSlug);
    }
  }, [initialSlug]);

  useEffect(() => {
    setVideoError(false);
    setCopied(false);
  }, [activeSlug, guideLang]);

  useEffect(() => {
    if (!activeSlug) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveSlug(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSlug]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GUIDES_CATALOG.filter((g) => {
      if (category !== 'all' && g.category !== category) return false;
      if (!q) return true;
      const inTitle = Object.values(g.titles).some((t) => t.toLowerCase().includes(q));
      const inTags = g.tags.some((t) => t.toLowerCase().includes(q));
      return inTitle || inTags || g.slug.includes(q) || g.number.includes(q);
    });
  }, [category, query]);

  const activeGuide = useMemo(
    () => GUIDES_CATALOG.find((g) => g.slug === activeSlug) ?? null,
    [activeSlug],
  );
  const activeIdx = activeGuide ? GUIDES_CATALOG.findIndex((g) => g.slug === activeGuide.slug) : -1;
  const prevGuide = activeIdx > 0 ? GUIDES_CATALOG[activeIdx - 1] : null;
  const nextGuide = activeIdx >= 0 && activeIdx < GUIDES_CATALOG.length - 1 ? GUIDES_CATALOG[activeIdx + 1] : null;

  const activeVideoUrl = activeGuide ? `${mediaBase}/videos/${guideLang}/${activeGuide.slug}.mp4` : '';
  const activePosterUrl = activeGuide ? `${mediaBase}/thumbs/${guideLang}/${activeGuide.slug}.png` : '';

  const copyLink = async () => {
    if (!activeVideoUrl) return;
    try {
      await navigator.clipboard.writeText(activeVideoUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div className="guides-view" data-testid="guides-view">
      <div className="guides-header">
        <div className="guides-header-top">
          <div>
            <h1 className="guides-title">Video guides</h1>
            <p className="guides-subtitle">
              Short voiced walkthroughs with burned-in captions for installing Switch Patcher, fixing common errors, and using OpenPak — available in all 10 Community languages.
            </p>
          </div>
          <div className="guides-search-wrap">
            <span className="guides-search-icon" aria-hidden="true">
              <Search size={14} />
            </span>
            <input
              type="search"
              className="guides-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search topic or error code (e.g. 2123-0011)"
              aria-label="Search video guides"
            />
            {query && (
              <button
                type="button"
                className="guides-search-clear"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="guides-toolbar">
          <div className="guides-pills" role="tablist" aria-label="Guide categories">
            {(['all', 'setup', 'errors', 'advanced', 'community'] as const).map((cat) => {
              const count = cat === 'all'
                ? GUIDES_CATALOG.length
                : GUIDES_CATALOG.filter((g) => g.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={category === cat}
                  className={`guides-pill${category === cat ? ' is-active' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {CATEGORY_LABELS[cat]} ({count})
                </button>
              );
            })}
          </div>

          <div className="guides-lang-select" role="group" aria-label="Video language">
            {GUIDE_LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                className={`guides-lang-btn${guideLang === l.code ? ' is-active' : ''}`}
                onClick={() => setGuideLang(l.code)}
                title={l.label}
                aria-pressed={guideLang === l.code}
              >
                {l.short}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="guides-empty">
          No video guides match “{query}”. Try an error code like 2123-0011, 2321-4992, 2618-0201, or clear the filter.
        </div>
      ) : (
        <div className="guides-grid">
          {filtered.map((g) => {
            const code = g.tags.find((tag) => ERROR_CODE_RE.test(tag));
            return (
              <button
                key={g.slug}
                type="button"
                className="guide-card"
                onClick={() => setActiveSlug(g.slug)}
                data-testid={`guide-card-${g.slug}`}
              >
                <GuideThumb guide={g} lang={guideLang} mediaBase={mediaBase} />
                <div className="guide-card-body">
                  <div className="guide-card-title">{g.titles[guideLang]}</div>
                  <div className="guide-card-meta">
                    <span className={`guide-cat-tag is-${g.category}`}>
                      {CATEGORY_LABELS[g.category]}
                    </span>
                    {code && <span className="guide-code-tag">{code}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="guides-footer-help">
        <span>Still stuck after watching? Include your error code, console firmware, and diagnostics.txt.</span>
        <button
          type="button"
          className="guide-btn is-primary"
          onClick={() => setRoute({ kind: 'support' })}
        >
          <LifeBuoy size={14} />
          Open support tickets
        </button>
      </div>

      {activeGuide && (
        <div
          className="guide-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guide-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveSlug(null);
          }}
        >
          <div className="guide-modal">
            <div className="guide-modal-head">
              <h2 id="guide-modal-title" className="guide-modal-title">
                #{activeGuide.number} · {activeGuide.titles[guideLang]}
              </h2>
              <button
                type="button"
                className="guide-modal-close"
                onClick={() => setActiveSlug(null)}
                aria-label="Close video"
              >
                <X size={16} />
              </button>
            </div>

            <div className="guide-player-box">
              {videoError ? (
                <div className="guide-player-error" role="alert">
                  <AlertCircle size={26} />
                  <strong>Video unavailable</strong>
                  <span>
                    This clip could not be loaded yet. Make sure the guide media bundle is mounted on the server or try again shortly.
                  </span>
                  <code>{activeVideoUrl}</code>
                  <button
                    type="button"
                    className="guide-btn"
                    onClick={() => setVideoError(false)}
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <video
                  key={activeVideoUrl}
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  poster={activePosterUrl}
                  onError={() => setVideoError(true)}
                >
                  <source src={activeVideoUrl} type="video/mp4" />
                </video>
              )}
            </div>

            <div className="guide-modal-foot">
              <div className="guides-lang-select" role="group" aria-label="Switch video language">
                {GUIDE_LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    className={`guides-lang-btn${guideLang === l.code ? ' is-active' : ''}`}
                    onClick={() => setGuideLang(l.code)}
                    title={l.label}
                    aria-pressed={guideLang === l.code}
                  >
                    {l.short}
                  </button>
                ))}
              </div>

              <div className="guide-modal-actions">
                <button type="button" className="guide-btn" onClick={copyLink}>
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? 'Copied' : 'Copy link'}
                </button>
                <button
                  type="button"
                  className="guide-btn"
                  disabled={!prevGuide}
                  onClick={() => prevGuide && setActiveSlug(prevGuide.slug)}
                >
                  <ChevronLeft size={14} />
                  Previous
                </button>
                <button
                  type="button"
                  className="guide-btn is-primary"
                  disabled={!nextGuide}
                  onClick={() => nextGuide && setActiveSlug(nextGuide.slug)}
                >
                  Next
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
