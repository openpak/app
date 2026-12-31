import { useInterfaceText } from '../i18n/interfaceText';
import { mobileCompanion } from '../state/mobileCompanion';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  LayoutGrid,
  LifeBuoy,
  Play,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { IonFilterSelect, IonSearchField, SectionTabs } from '../components/IonUI';
import {
  GUIDE_LANGUAGES,
  GUIDES_CATALOG as allGuides,
  resolveGuideLang,
  type GuideCategory,
  type GuideEntry,
  type GuideLang,
} from '../data/guidesCatalog';
import './guides.css';

const GUIDES_CATALOG = mobileCompanion()
  ? allGuides.filter((guide) => guide.slug !== '13-openpak-rewards')
  : allGuides;

const CATEGORY_LABELS: Record<'all' | GuideCategory, string> = {
  all: 'All',
  setup: 'Setup & Updates',
  errors: 'Error Fixes',
  advanced: 'Advanced',
  community: mobileCompanion() ? 'Support' : 'Rewards & Support',
};

const CATEGORY_SHORT: Record<'all' | GuideCategory, string> = {
  all: 'All',
  setup: 'Setup',
  errors: 'Errors',
  advanced: 'Advanced',
  community: 'Support',
};

const CATEGORY_ICONS: Record<'all' | GuideCategory, ReactNode> = {
  all: <LayoutGrid size={13} />,
  setup: <Download size={13} />,
  errors: <AlertTriangle size={13} />,
  advanced: <Wrench size={13} />,
  community: <LifeBuoy size={13} />,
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
  const ui = useInterfaceText();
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
      <div className="gm-toolbar guides-ion-toolbar">
        <SectionTabs
          ariaLabel="Guide categories"
          value={category}
          onChange={setCategory}
          items={(['all', 'setup', 'errors', 'advanced', 'community'] as const).map((cat) => ({
            value: cat,
            label: CATEGORY_LABELS[cat],
            shortLabel: CATEGORY_SHORT[cat],
            icon: CATEGORY_ICONS[cat],
            badge: cat === 'all' ? GUIDES_CATALOG.length : GUIDES_CATALOG.filter((g) => g.category === cat).length,
            badgeTone: 'neutral' as const,
          }))}
        />

        <IonSearchField
          value={query}
          onChange={setQuery}
          placeholder={ui("ui.Search topic or error code")}
          ariaLabel="Search video guides"
        />

        <IonFilterSelect
          ariaLabel="Video language"
          value={guideLang}
          onChange={(next) => setGuideLang(next as GuideLang)}
          options={GUIDE_LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
        />
      </div>

      <p className="guides-subtitle guides-intro">
        {ui("ui.Short voiced walkthroughs with burned-in captions for installing Switch Patcher, fixing common errors, and using OpenPak, in 10 languages.")}
      </p>

      {filtered.length === 0 ? (
        <div className="guides-empty">
          {ui("ui.No video guides match “")}{query}{ui("ui.”. Try an error code like 2123-0011, 2321-4992, 2618-0201, or clear the filter.")}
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
        <span>{ui("ui.Still stuck after watching? Include your error code, console firmware, and diagnostics.txt.")}</span>
        <button
          type="button"
          className="guide-btn is-primary"
          onClick={() => setRoute({ kind: 'support' })}
        >
          <LifeBuoy size={14} />
          {ui("ui.Open support tickets")}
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
                aria-label={ui("ui.Close video")}
              >
                <X size={16} />
              </button>
            </div>

            <div className="guide-player-box">
              {videoError ? (
                <div className="guide-player-error" role="alert">
                  <AlertCircle size={26} />
                  <strong>{ui("ui.Video unavailable")}</strong>
                  <span>
                    {ui("ui.This clip could not be loaded yet. Make sure the guide media bundle is mounted on the server or try again shortly.")}
                  </span>
                  <code>{activeVideoUrl}</code>
                  <button
                    type="button"
                    className="guide-btn"
                    onClick={() => setVideoError(false)}
                  >
                    {ui("ui.Retry")}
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
              <div className="guides-lang-select" role="group" aria-label={ui("ui.Switch video language")}>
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
                  {copied ? ui("ui.Copied") : ui("ui.Copy link")}
                </button>
                <button
                  type="button"
                  className="guide-btn"
                  disabled={!prevGuide}
                  onClick={() => prevGuide && setActiveSlug(prevGuide.slug)}
                >
                  <ChevronLeft size={14} />
                  {ui("ui.Previous")}
                </button>
                <button
                  type="button"
                  className="guide-btn is-primary"
                  disabled={!nextGuide}
                  onClick={() => nextGuide && setActiveSlug(nextGuide.slug)}
                >
                  {ui("ui.Next")}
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
