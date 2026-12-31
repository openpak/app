import { useInterfaceText } from '../i18n/interfaceText';
import { mobileCompanion } from '../state/mobileCompanion';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Bell,
  BellOff,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Gamepad2,
  Hash,
  Map as MapIcon,
  PartyPopper,
  RefreshCw,
  Share2,
  Trophy,
  Users,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { GameArt } from '../components/BrandIcons';
import { SectionTabs } from '../components/IonUI';
import { platformBridge } from '../platform/bridge';
import type { CalendarEvent, CatalogueGame } from '../api/types';
import {
  SPLATOON_STAGES,
  fetchSplatfests,
  festPhase,
  teamColor,
  type FestPhase,
  type S1TeamStats,
  type SplatfestBundle,
} from '../api/splatfest';
import './events.css';

/* Events hub (every calendar event, live / upcoming / recent), a page per event,
 * and a live Splatfest page for Splatoon, Splatoon 2 and Splatoon 3. */

const FALLBACK_TEAM_COLORS = ['var(--teal)', 'var(--warn)', 'var(--danger)'];

function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function span(ms: number): string {
  const abs = Math.max(0, ms);
  const m = Math.floor(abs / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const min = m % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${min}m`;
  return `${Math.max(1, min)}m`;
}

const fmtDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

function when(iso: string) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? fmtDate.format(t) : '';
}

function eventPhase(ev: CalendarEvent, now: number): FestPhase {
  return festPhase(ev.start, ev.end, undefined, now);
}

function phaseLabel(phase: FestPhase, start: string, end: string, result: string | undefined, now: number) {
  switch (phase) {
    case 'upcoming':
      return `Starts in ${span(Date.parse(start) - now)}`;
    case 'live':
      return `Ends in ${span(Date.parse(end) - now)}`;
    case 'tallying':
      return result ? `Results in ${span(Date.parse(result) - now)}` : 'Counting results';
    default:
      return 'Ended';
  }
}

function PhasePill({ phase }: { phase: FestPhase }) {
  const text = { upcoming: 'Upcoming', live: 'Live now', tallying: 'Counting results', ended: 'Ended' }[phase];
  return <span className={`ev-pill is-${phase}`}>{phase === 'live' && <span className="ev-pill-dot" />}{text}</span>;
}

function isSplatfestEvent(ev: CalendarEvent) {
  return /splatfest/i.test(`${ev.title} ${ev.detail || ''}`) || (/splatoon/i.test(ev.game) && /fest/i.test(ev.title));
}

function findGame(catalogue: CatalogueGame[], name: string) {
  // Event games may carry a console suffix ("Mario Kart 8 Deluxe · Switch").
  const lower = name.split(/\s+[·|–-]\s+/)[0].trim().toLowerCase();
  return catalogue.find((g) => g.name.toLowerCase() === lower) || catalogue.find((g) => g.name.toLowerCase().startsWith(lower));
}

function useCalendarEvents() {
  const { client } = useApp();
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const snap = await client.community({ action: 'list' });
      const rows = Array.isArray(snap.events) ? snap.events : [];
      setEvents(
        rows
          .filter((e) => e.id && e.game && e.title && Date.parse(e.start) < Date.parse(e.end))
          .sort((a, b) => Date.parse(a.start) - Date.parse(b.start)),
      );
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [client]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    return () => window.clearInterval(id);
  }, [load]);

  return { events, setEvents, failed, reload: load };
}

function useSplatfests() {
  const { isDemo } = useApp();
  const [bundle, setBundle] = useState<SplatfestBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        setBundle(await fetchSplatfests({ demo: isDemo, force }));
      } finally {
        setLoading(false);
      }
    },
    [isDemo],
  );
  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (!document.hidden) void load(true);
    }, 60000);
    return () => window.clearInterval(id);
  }, [load]);
  return { bundle, loading, reload: () => load(true) };
}

/** Team names, colours and window for the headline Splatfest (prefers Splatoon 2, which has colours). */
function headlineFest(bundle: SplatfestBundle | null) {
  if (!bundle) return null;
  const s2 = bundle.s2?.schedule;
  const s1 = bundle.s1?.schedule;
  if (s2) {
    return {
      teams: s2.teams.map((t, i) => ({ name: t.name, color: teamColor(t.color) || FALLBACK_TEAM_COLORS[i] })),
      start: s2.start,
      end: s2.end,
      result: s2.result,
    };
  }
  if (s1) {
    return {
      teams: s1.teams.map((name, i) => ({ name, color: FALLBACK_TEAM_COLORS[i] })),
      start: s1.start,
      end: s1.end,
      result: s1.result,
    };
  }
  const s3 = bundle.s3?.fests?.[0];
  if (s3) {
    return {
      teams: s3.teams.map((name, i) => ({ name: `Team ${name.charAt(0).toUpperCase()}${name.slice(1)}`, color: FALLBACK_TEAM_COLORS[i] })),
      start: s3.times.start,
      end: s3.times.end,
      result: s3.times.close,
    };
  }
  return null;
}

export function EventsView({ id }: { id?: string }) {
  if (id === 'splatfest') return <SplatfestPage />;
  if (id) return <EventPage id={id} />;
  return <EventsHub />;
}

/* ── Hub ─────────────────────────────────────────────────────────────────── */

function EventsHub() {
  const ui = useInterfaceText();
  const { setRoute, catalogue } = useApp();
  const { events, failed, reload } = useCalendarEvents();
  const { bundle } = useSplatfests();
  const now = useNow();
  const fest = headlineFest(bundle);

  const groups = useMemo(() => {
    const live: CalendarEvent[] = [];
    const upcoming: CalendarEvent[] = [];
    const recent: CalendarEvent[] = [];
    for (const ev of events || []) {
      const phase = eventPhase(ev, now);
      if (phase === 'live') live.push(ev);
      else if (phase === 'upcoming') upcoming.push(ev);
      else if (now - Date.parse(ev.end) < 14 * 86400000) recent.push(ev);
    }
    recent.reverse();
    return { live, upcoming, recent };
  }, [events, now]);

  return (
    <div className="view-page ev-page">
      <div className="gm-toolbar">
        <span className="ev-sub">{ui("ui.Splatfests, tournaments and community nights across OpenPak.")}</span>
        <div className="gm-toolbar-spacer" />
        <button type="button" className="icon-btn" title={ui("ui.Refresh events")} aria-label={ui("ui.Refresh events")} onClick={() => void reload()}>
          <RefreshCw size={14} />
        </button>
      </div>
      <div className="ev-scroll">

        {fest && (
          <button
            type="button"
            className="ev-feature"
            onClick={() => setRoute({ kind: 'events', id: 'splatfest' })}
            style={{ '--team-a': fest.teams[0]?.color, '--team-b': fest.teams[1]?.color } as CSSProperties}
          >
            <span className="ev-feature-split" aria-hidden="true" />
            <span className="ev-feature-body">
              <span className="ev-feature-kicker">
                <PartyPopper size={14} /> {ui("ui.Splatfest")}
              </span>
              <span className="ev-feature-teams">
                {fest.teams.map((t, i) => (
                  <span key={t.name} className="ev-feature-team">
                    {i > 0 && <span className="ev-vs">{ui("ui.vs")}</span>}
                    <span className="ev-swatch" style={{ background: t.color }} />
                    {t.name}
                  </span>
                ))}
              </span>
              <span className="ev-feature-meta">
                <PhasePill phase={festPhase(fest.start, fest.end, fest.result, now)} />
                <span>{phaseLabel(festPhase(fest.start, fest.end, fest.result, now), fest.start, fest.end, fest.result, now)}</span>
              </span>
              <span className="ev-feature-meta">
                <span>
                  {fmtDay.format(Date.parse(fest.start))} – {fmtDay.format(Date.parse(fest.end))}
                </span>
              </span>
              <span className="ev-feature-games">{ui("ui.Splatoon · Splatoon 2 · Splatoon 3")}</span>
            </span>
            <ChevronRight size={20} className="ev-feature-chevron" />
          </button>
        )}

        {failed && !events && <div className="ev-empty">{ui("ui.Could not load events. Check your connection and try again.")}</div>}
        {events && events.length === 0 && !fest && (
          <div className="ev-empty">
            <CalendarDays size={22} />
            {ui("ui.No events scheduled right now. Check back soon.")}
          </div>
        )}

        <EventGroup title={ui("ui.Happening now")} events={groups.live} now={now} catalogue={catalogue} />
        <EventGroup title={ui("ui.Upcoming")} events={groups.upcoming} now={now} catalogue={catalogue} />
        <EventGroup title={ui("ui.Recently ended")} events={groups.recent} now={now} catalogue={catalogue} muted />
      </div>
    </div>
  );
}

function EventGroup({
  title,
  events,
  now,
  catalogue,
  muted,
}: {
  title: string;
  events: CalendarEvent[];
  now: number;
  catalogue: CatalogueGame[];
  muted?: boolean;
}) {
  const ui = useInterfaceText();
  const { setRoute } = useApp();
  if (events.length === 0) return null;
  return (
    <section className="ev-group">
      <h3 className="ev-group-title">
        {title} <span>{events.length}</span>
      </h3>
      <div className="ev-list">
        {events.map((ev) => {
          const game = findGame(catalogue, ev.game);
          const phase = eventPhase(ev, now);
          return (
            <button
              key={ev.id}
              type="button"
              className={`ev-row${muted ? ' is-muted' : ''}`}
              onClick={() => setRoute({ kind: 'events', id: ev.id })}
            >
              <span className="ev-row-art">
                {game ? <GameArt src={game.art_url} size={52} radius={12} /> : <Gamepad2 size={22} />}
              </span>
              <span className="ev-row-body">
                <span className="ev-row-title">{ev.title}</span>
                <span className="ev-row-game">{ev.game}</span>
                <span className="ev-row-meta">
                  <PhasePill phase={phase} />
                  <span>{phaseLabel(phase, ev.start, ev.end, undefined, now)}</span>
                  {ev.remind && <Bell size={12} className="ev-row-bell" aria-label={ui("ui.Reminder on")} />}
                </span>
              </span>
              <ChevronRight size={18} className="ev-row-chevron" />
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ── Single event ────────────────────────────────────────────────────────── */

function EventPage({ id }: { id: string }) {
  const ui = useInterfaceText();
  const { client, setRoute, catalogue, refreshCommunity } = useApp();
  const { events, setEvents, failed } = useCalendarEvents();
  const now = useNow();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shared, setShared] = useState(false);

  const ev = events?.find((e) => e.id === id);
  if (!events) {
    return <div className="view-page ev-page"><div className="ev-empty">{failed ? ui("ui.Could not load this event.") : ui("ui.Loading event…")}</div></div>;
  }
  if (!ev) {
    return (
      <div className="view-page ev-page">
        <div className="ev-empty">
          {ui("ui.This event is no longer listed.")}
          <button type="button" className="btn btn-sm" onClick={() => setRoute({ kind: 'events' })}>
            {ui("ui.All events")}
          </button>
        </div>
      </div>
    );
  }

  const game = findGame(catalogue, ev.game);
  const phase = eventPhase(ev, now);
  const total = Date.parse(ev.end) - Date.parse(ev.start);
  const progress = phase === 'live' ? Math.min(100, ((now - Date.parse(ev.start)) / total) * 100) : phase === 'upcoming' ? 0 : 100;

  const toggleRemind = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const snap = await client.community({ action: ev.remind ? 'forget' : 'remind', event: ev.id });
      if (Array.isArray(snap.events)) {
        setEvents(snap.events.filter((e) => e.id && e.game && e.title).sort((a, b) => Date.parse(a.start) - Date.parse(b.start)));
      } else {
        setEvents((prev) => (prev ? prev.map((e) => (e.id === ev.id ? { ...e, remind: !ev.remind } : e)) : prev));
      }
      void refreshCommunity();
    } catch {
      setError(ui("ui.Could not update the reminder. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async () => {
    if (!ev.code) return;
    try {
      await navigator.clipboard.writeText(ev.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(ui("ui.Copy failed. Select the code instead."));
    }
  };

  const share = async () => {
    const text = `${ev.title} · ${ev.game} · ${when(ev.start)}${ev.code ? ` · Code ${ev.code}` : ''}`;
    try {
      if (platformBridge.isMobile() || typeof navigator.share === 'function') {
        await navigator.share?.({ title: ev.title, text });
      } else {
        await navigator.clipboard.writeText(text);
        setShared(true);
        window.setTimeout(() => setShared(false), 1800);
      }
    } catch {
      /* share sheet dismissed */
    }
  };

  return (
    <div className="view-page ev-page">
      <div className="ev-scroll">
        <div className="ev-hero">
          <div className="ev-hero-art">{game ? <GameArt src={game.art_url} size={88} radius={18} /> : <Gamepad2 size={36} />}</div>
          <div className="ev-hero-body">
            <PhasePill phase={phase} />
            <h2 className="ev-title">{ev.title}</h2>
            <button
              type="button"
              className="ev-hero-game"
              onClick={() => (game ? setRoute({ kind: 'game', gameId: game.id }) : undefined)}
              disabled={!game}
            >
              {ev.game}
              {game && <ChevronRight size={14} />}
            </button>
          </div>
        </div>

        <div className="ev-card">
          <div className="ev-countdown">
            <Clock size={16} />
            <strong>{phaseLabel(phase, ev.start, ev.end, undefined, now)}</strong>
          </div>
          <div className="ev-progress" aria-hidden="true">
            <span style={{ width: `${progress}%` }} />
          </div>
          <dl className="ev-times">
            <div>
              <dt>{ui("ui.Starts")}</dt>
              <dd>{when(ev.start)}</dd>
            </div>
            <div>
              <dt>{ui("ui.Ends")}</dt>
              <dd>{when(ev.end)}</dd>
            </div>
          </dl>
        </div>

        {ev.code && (
          <button type="button" className={`ev-code${copied ? ' is-copied' : ''}`} onClick={() => void copyCode()}>
            <span>
              <small>{ui("ui.Room code")}</small>
              <strong>{ev.code}</strong>
            </span>
            {copied ? <Check size={18} /> : <Copy size={18} />}
          </button>
        )}

        <div className="ev-actions">
          <button
            type="button"
            className={`btn ${ev.remind ? '' : 'btn-primary'}`}
            disabled={busy || phase === 'ended'}
            onClick={() => void toggleRemind()}
          >
            {ev.remind ? <BellOff size={15} /> : <Bell size={15} />}
            {ev.remind ? ui("ui.Reminder on") : ui("ui.Remind me")}
          </button>
          {!mobileCompanion() && ev.channel && (
            <button type="button" className="btn" onClick={() => setRoute({ kind: 'channel', channel: ev.channel as string })}>
              <Hash size={15} />
              {ui("ui.Open channel")}
            </button>
          )}
          <button type="button" className="btn" onClick={() => void share()}>
            {shared ? <Check size={15} /> : <Share2 size={15} />}
            {shared ? ui("ui.Copied") : ui("ui.Share")}
          </button>
        </div>
        {error && <div className="ev-error">{error}</div>}

        {isSplatfestEvent(ev) && (
          <button type="button" className="ev-link-card" onClick={() => setRoute({ kind: 'events', id: 'splatfest' })}>
            <PartyPopper size={18} />
            <span>
              <strong>{ui("ui.Live Splatfest results")}</strong>
              <small>{ui("ui.Teams, votes, wins and top players")}</small>
            </span>
            <ChevronRight size={18} />
          </button>
        )}

        {ev.detail && (
          <section className="ev-card">
            <h3 className="ev-card-title">{ui("ui.About this event")}</h3>
            <p className="ev-detail">{ev.detail}</p>
          </section>
        )}
      </div>
    </div>
  );
}

/* ── Splatfest ───────────────────────────────────────────────────────────── */

type FestGame = 's1' | 's2' | 's3';

function SplatfestPage() {
  const ui = useInterfaceText();
  const { bundle, loading, reload } = useSplatfests();
  const now = useNow(15000);
  const available: FestGame[] = useMemo(() => {
    if (!bundle) return ['s1', 's2', 's3'];
    const list: FestGame[] = [];
    if (bundle.s1?.schedule || bundle.s1?.nex) list.push('s1');
    if (bundle.s2?.schedule) list.push('s2');
    if (bundle.s3?.fests?.length) list.push('s3');
    return list.length ? list : ['s1', 's2', 's3'];
  }, [bundle]);
  const [tab, setTab] = useState<FestGame>('s1');
  useEffect(() => {
    if (!available.includes(tab)) setTab(available[0]);
  }, [available, tab]);

  const names: Record<FestGame, string> = { s1: 'Splatoon', s2: 'Splatoon 2', s3: 'Splatoon 3' };
  const consoles: Record<FestGame, string> = { s1: 'Wii U', s2: 'Switch', s3: 'Switch' };
  const fest = headlineFest(bundle);

  return (
    <div className="view-page ev-page">
      <div className="view-toolbar ev-fest-toolbar">
        <SectionTabs
          ariaLabel="Splatfest game"
          value={tab}
          onChange={setTab}
          items={available.map((g) => ({
            value: g,
            label: names[g],
            icon: <Gamepad2 size={14} />,
          }))}
        />
        <span className="sv-spacer" />
        <button type="button" className="icon-btn" aria-label={ui("ui.Refresh Splatfest")} onClick={() => void reload()}>
          <RefreshCw size={15} className={loading ? 'ev-spin' : undefined} />
        </button>
      </div>
      <div className="ev-scroll">
        {!bundle && <div className="ev-empty">{ui("ui.Loading Splatfest…")}</div>}
        {bundle && !bundle.s1 && !bundle.s2 && !bundle.s3 && (
          <div className="ev-empty">{ui("ui.Live Splatfest data is unavailable right now. Try again in a moment.")}</div>
        )}
        {bundle && (
          <>
            <div className="ev-fest-console">
              {names[tab]} {ui("ui.on")} {consoles[tab]}
            </div>
            {tab === 's1' && <S1Panel bundle={bundle} now={now} />}
            {tab === 's2' && <S2Panel bundle={bundle} now={now} fallbackTeams={fest?.teams} />}
            {tab === 's3' && <S3Panel bundle={bundle} now={now} />}
            <section className="ev-card">
              <h3 className="ev-card-title">{ui("ui.How to take part")}</h3>
              <ol className="ev-steps">
                <li>{ui("ui.Pick your team in")} {names[tab]} {ui("ui.before the Splatfest starts.")}</li>
                <li>{ui("ui.Play Splatfest battles while it is live. Every win counts for your team.")}</li>
                <li>{ui("ui.Results arrive shortly after it ends. Check back here to see who won.")}</li>
              </ol>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function FestHero({
  teams,
  start,
  end,
  result,
  now,
}: {
  teams: Array<{ name: string; color?: string }>;
  start: string;
  end: string;
  result?: string;
  now: number;
}) {
  const ui = useInterfaceText();
  const phase = festPhase(start, end, result, now);
  return (
    <div
      className="ev-fest-hero"
      style={{ '--team-a': teams[0]?.color || FALLBACK_TEAM_COLORS[0], '--team-b': teams[1]?.color || FALLBACK_TEAM_COLORS[1] } as CSSProperties}
    >
      <div className="ev-fest-teams">
        {teams.map((t, i) => (
          <div key={`${t.name}-${i}`} className="ev-fest-team">
            <span className="ev-fest-team-swatch" style={{ background: t.color || FALLBACK_TEAM_COLORS[i] }} />
            <span className="ev-fest-team-name">{ui("ui.Team")} {t.name}</span>
          </div>
        ))}
      </div>
      <div className="ev-fest-phase">
        <PhasePill phase={phase} />
        <strong>{phaseLabel(phase, start, end, result, now)}</strong>
      </div>
      <dl className="ev-times">
        <div>
          <dt>{ui("ui.Starts")}</dt>
          <dd>{when(start)}</dd>
        </div>
        <div>
          <dt>{ui("ui.Ends")}</dt>
          <dd>{when(end)}</dd>
        </div>
        {result && (
          <div>
            <dt>{ui("ui.Results")}</dt>
            <dd>{when(result)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function SplitBar({ label, values, colors, icon }: { label: string; values: number[]; colors: string[]; icon: ReactNode }) {
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <div className="ev-split">
      <div className="ev-split-head">
        {icon}
        <span>{label}</span>
        <span className="ev-split-total">{total.toLocaleString()}</span>
      </div>
      <div className="ev-split-bar">
        {values.map((v, i) => (
          <span
            key={i}
            style={{ flexGrow: total ? v : 1, background: colors[i] || FALLBACK_TEAM_COLORS[i] }}
            title={`${v.toLocaleString()}`}
          />
        ))}
      </div>
      <div className="ev-split-legend">
        {values.map((v, i) => (
          <span key={i}>
            <i style={{ background: colors[i] || FALLBACK_TEAM_COLORS[i] }} />
            {total ? `${Math.round((v / total) * 100)}%` : '—'} <small>({v.toLocaleString()})</small>
          </span>
        ))}
      </div>
    </div>
  );
}

function S1Panel({ bundle, now }: { bundle: SplatfestBundle; now: number }) {
  const ui = useInterfaceText();
  const s1 = bundle.s1;
  if (!s1?.schedule && !s1?.nex) return <div className="ev-empty">{ui("ui.No Splatfest scheduled for Splatoon right now.")}</div>;
  const colors = [FALLBACK_TEAM_COLORS[0], FALLBACK_TEAM_COLORS[1]];
  const s2Teams = bundle.s2?.schedule?.teams;
  const teams = (s1.schedule?.teams || ['Alpha', 'Bravo']).map((name, i) => {
    const match = s2Teams?.find((t) => t.name === name);
    const color = teamColor(match?.color) || colors[i];
    colors[i] = color;
    return { name, color };
  });
  const judd = s1.judd;
  const nex = s1.nex;
  return (
    <>
      {s1.schedule && <FestHero teams={teams} start={s1.schedule.start} end={s1.schedule.end} result={s1.schedule.result} now={now} />}
      {s1.schedule && s1.schedule.stages.length > 0 && (
        <section className="ev-card">
          <h3 className="ev-card-title">
            <MapIcon size={15} /> {ui("ui.Splatfest stages")}
          </h3>
          <div className="ev-chips">
            {s1.schedule.stages.map((id) => (
              <span key={id} className="ev-chip">
                {SPLATOON_STAGES[id] || `Stage ${id}`}
              </span>
            ))}
          </div>
        </section>
      )}
      {nex && (
        <section className="ev-card">
          <SplitBar label={ui("ui.Team votes")} values={nex.votes} colors={colors} icon={<Users size={15} />} />
          <SplitBar label={ui("ui.Wins")} values={nex.wins} colors={colors} icon={<Trophy size={15} />} />
        </section>
      )}
      {judd && judd.teams.length > 0 && (
        <section className="ev-card">
          <h3 className="ev-card-title">{ui("ui.Team stats")}</h3>
          <div className="ev-table" role="table">
            <div className="ev-tr ev-th" role="row">
              <span role="columnheader" />
              {judd.teams.map((t) => (
                <span key={t.team} role="columnheader">
                  <i style={{ background: colors[t.team] }} /> {teams[t.team]?.name || `Team ${t.team + 1}`}
                </span>
              ))}
            </div>
            {(
              [
                ['Players', (t) => t.players],
                ['Battles', (t) => t.matches],
                ['Win rate', (t) => `${Math.round(t.winPercent)}%`],
                ['Turf inked', (t) => `${t.paint.toLocaleString()}p`],
                ['Splats', (t) => t.kills],
                ['Best power', (t) => (t.bestPower ? Math.round(t.bestPower) : '—')],
              ] as Array<[string, (t: S1TeamStats) => ReactNode]>
            ).map(([label, get]) => (
              <div key={label} className="ev-tr" role="row">
                <span role="rowheader">{label}</span>
                {judd.teams.map((t) => (
                  <span key={t.team} role="cell">
                    {get(t)}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
      {nex && (
        <section className="ev-card">
          <h3 className="ev-card-title">
            <Trophy size={15} /> {ui("ui.Top players")}
          </h3>
          {nex.leaders.length === 0 ? (
            <p className="ev-muted">{ui("ui.No scores yet. The leaderboard fills in once battles start.")}</p>
          ) : (
            <ol className="ev-leaders">
              {nex.leaders.slice(0, 10).map((l, i) => (
                <li key={`${l.name}-${i}`}>
                  <span className="ev-rank">{i + 1}</span>
                  <i style={{ background: colors[l.team] }} />
                  <span className="ev-leader-name">{l.name || ui("ui.Player")}</span>
                  <strong>{l.score.toLocaleString()}</strong>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </>
  );
}

function S2Panel({
  bundle,
  now,
  fallbackTeams,
}: {
  bundle: SplatfestBundle;
  now: number;
  fallbackTeams?: Array<{ name: string; color?: string }>;
}) {
  const ui = useInterfaceText();
  const sched = bundle.s2?.schedule;
  if (!sched) return <div className="ev-empty">{ui("ui.No Splatfest scheduled for Splatoon 2 right now.")}</div>;
  const teams = sched.teams.length
    ? sched.teams.map((t, i) => ({ name: t.name, color: teamColor(t.color) || FALLBACK_TEAM_COLORS[i] }))
    : fallbackTeams || [];
  const stats = bundle.s2?.fests.find((f) => f.id === sched.id);
  const colors = teams.map((t) => t.color as string);
  // The game reports team slots 0..2; only the first slots that have a team matter.
  const participants = (stats?.team_participants || []).slice(0, teams.length);
  const scores = (stats?.team_scores || []).slice(0, teams.length);
  return (
    <>
      <FestHero teams={teams} start={sched.start} end={sched.end} result={sched.result} now={now} />
      {stats && (
        <section className="ev-card">
          <SplitBar label={ui("ui.Players per team")} values={participants} colors={colors} icon={<Users size={15} />} />
          {scores.some((s) => s > 0) && <SplitBar label={ui("ui.Team score")} values={scores} colors={colors} icon={<Trophy size={15} />} />}
          <p className="ev-muted">{stats.participants.toLocaleString()} {ui("ui.players have joined so far.")}</p>
        </section>
      )}
      {sched.announce && <p className="ev-muted ev-center">{ui("ui.Announced")} {when(sched.announce)}</p>}
    </>
  );
}

function S3Panel({ bundle, now }: { bundle: SplatfestBundle; now: number }) {
  const ui = useInterfaceText();
  const fest = bundle.s3?.fests?.[0];
  if (!fest) return <div className="ev-empty">{ui("ui.No Splatfest scheduled for Splatoon 3 right now.")}</div>;
  // Splatoon 3 Splatfests have three teams; the feed names them by slot.
  const teams = fest.teams.map((id, i) => ({
    name: `${id.charAt(0).toUpperCase()}${id.slice(1)}`,
    color: FALLBACK_TEAM_COLORS[i],
  }));
  const entries = fest.teams.map((id) => fest.entries_per_team?.[id] || 0);
  const rows: Array<[string, string | undefined]> = [
    ['Team voting opens', fest.times.open],
    ['Splatfest begins', fest.times.start],
    ['Halftime', fest.times.mid],
    ['Splatfest ends', fest.times.end],
    ['Results', fest.times.close],
  ];
  return (
    <>
      <FestHero teams={teams} start={fest.times.start} end={fest.times.end} result={fest.times.close} now={now} />
      <section className="ev-card">
        <h3 className="ev-card-title">
          <CalendarDays size={15} /> {ui("ui.Timeline")}
        </h3>
        <ol className="ev-timeline">
          {rows
            .filter(([, at]) => Boolean(at))
            .map(([label, at]) => (
              <li key={label} className={Date.parse(at as string) <= now ? 'is-done' : ''}>
                <span className="ev-timeline-dot" />
                <span className="ev-timeline-label">{label}</span>
                <span className="ev-timeline-at">{when(at as string)}</span>
              </li>
            ))}
        </ol>
      </section>
      {entries.some((n) => n > 0) && (
        <section className="ev-card">
          <SplitBar label={ui("ui.Players per team")} values={entries} colors={teams.map((t) => t.color)} icon={<Users size={15} />} />
        </section>
      )}
      {typeof fest.matches === 'number' && fest.matches > 0 && (
        <p className="ev-muted ev-center">{fest.matches.toLocaleString()} {ui("ui.battles played")}</p>
      )}
    </>
  );
}
