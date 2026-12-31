import { useInterfaceText } from '../i18n/interfaceText';
import { mobileCompanion } from '../state/mobileCompanion';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BellOff,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Hash,
  PartyPopper,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { CalendarEvent } from '../api/types';
import { GameArt } from '../components/BrandIcons';
import { IonFilterSelect } from '../components/IonUI';
import { useApp } from '../state/AppContext';
import './gaming.css';

const COVER_ARTWORK: Record<string, string> = {
  Splatoon: '/static/art/titles/wii-u-splatoon.jpg',
  'Splatoon 2': '/titles/icon/01003BC0000A0000',
  'Splatoon 3': '/titles/icon/0100C2500FC20000',
  ARMS: '/titles/icon/01009B500007C000',
  'Tetris 99': '/titles/icon/010040600C5CE000',
  'Pokémon Scarlet & Violet': '/titles/icon/0100A3D008C5C000',
  'Mario Kart 8 · Wii U': '/static/art/titles/wii-u-mario-kart-8.jpg',
  'Mario Kart 8 Deluxe · Switch': '/titles/icon/0100152000022000',
};

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function dayLabel(d: Date): string {
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function fullStamp(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function parseDetailPairs(detail: string): Array<{ key: string; value: string }> | null {
  if (!detail.includes('|')) return null;
  const parts = detail
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;
  const pairs: Array<{ key: string; value: string }> = [];
  for (const part of parts) {
    const idx = part.indexOf(':');
    if (idx <= 0) return null;
    pairs.push({
      key: part.slice(0, idx).trim(),
      value: part.slice(idx + 1).trim(),
    });
  }
  return pairs;
}

export function CalendarView() {
  const ui = useInterfaceText();
  const { client, catalogue, setRoute, refreshCommunity } = useApp();

  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [offline, setOffline] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [focus, setFocus] = useState(() => new Date());
  const [gameFilter, setGameFilter] = useState('');
  const [dayOpen, setDayOpen] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadSchedule = useCallback(
    async (background = false) => {
      if (background) setRefreshing(true);
      else setLoading(true);
      try {
        const snap = await client.community({ action: 'list' });
        const rows = Array.isArray(snap.events) ? snap.events : [];
        const valid = rows
          .filter((e) => e.id && e.game && e.title && Date.parse(e.start) < Date.parse(e.end))
          .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
        setEvents(valid);
        setOffline(Array.isArray(snap.offline) ? snap.offline : []);
        setFailed(false);
      } catch {
        if (!background) {
          setFailed(true);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client],
  );

  useEffect(() => {
    let alive = true;
    let pending = false;

    const poll = async (background: boolean) => {
      if (!alive || pending) return;
      if (background && document.hidden) return;
      pending = true;
      try {
        await loadSchedule(background);
      } finally {
        pending = false;
      }
    };

    void poll(false);
    const timer = window.setInterval(() => {
      void poll(true);
    }, 60000);
    const onVis = () => {
      if (!document.hidden) void poll(true);
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [loadSchedule]);

  const resolveArt = useCallback(
    (gameName: string): string | null => {
      if (COVER_ARTWORK[gameName]) return COVER_ARTWORK[gameName];
      const baseName = gameName.split('·')[0].trim();
      const hit = catalogue.find(
        (c) => norm(c.name) === norm(gameName) || norm(c.name) === norm(baseName),
      );
      return hit?.art_url || null;
    },
    [catalogue],
  );

  const year = focus.getFullYear();
  const month = focus.getMonth();
  const dayDate = useCallback((n: number) => new Date(year, month, n), [year, month]);
  // Monday-first offset (Mon=0 ... Sun=6)
  const offset = (dayDate(1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;

  const gameNames = useMemo(
    () => Array.from(new Set((events ?? []).map((e) => e.game))).sort(),
    [events],
  );
  const activeFilter = gameNames.includes(gameFilter) ? gameFilter : '';

  const visibleEvents = useMemo(
    () => (events ?? []).filter((e) => !activeFilter || e.game === activeFilter),
    [activeFilter, events],
  );

  // Exclusive [start, end) day overlap
  const eventsOnDay = useCallback(
    (dayNum: number) => {
      const startMs = +dayDate(dayNum);
      const endMs = +dayDate(dayNum + 1);
      return visibleEvents.filter(
        (e) => Date.parse(e.start) < endMs && Date.parse(e.end) > startMs,
      );
    },
    [dayDate, visibleEvents],
  );

  const dayRows = useMemo(
    () => (dayOpen ? eventsOnDay(focus.getDate()) : []),
    [dayOpen, eventsOnDay, focus],
  );

  const selectedEvent = useMemo(
    () => (selectedEventId ? dayRows.find((e) => e.id === selectedEventId) ?? null : null),
    [dayRows, selectedEventId],
  );

  const moveFocus = (delta: number) => {
    setFocus(dayOpen ? dayDate(focus.getDate() + delta) : new Date(year, month + delta, 1));
    setSelectedEventId('');
  };

  const handleToggleRemind = async (ev: CalendarEvent) => {
    if (remindingId) return;
    setRemindingId(ev.id);
    setActionError(null);
    try {
      const snap = await client.community({
        action: ev.remind ? 'forget' : 'remind',
        event: ev.id,
      });
      if (Array.isArray(snap.events)) {
        const valid = snap.events
          .filter((e) => e.id && e.game && e.title && Date.parse(e.start) < Date.parse(e.end))
          .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
        setEvents(valid);
      } else {
        setEvents((prev) =>
          prev
            ? prev.map((item) =>
                item.id === ev.id ? { ...item, remind: !ev.remind } : item,
              )
            : prev,
        );
      }
      void refreshCommunity();
    } catch {
      setActionError('Could not update reminder. Try again.');
    } finally {
      setRemindingId(null);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setActionError('Clipboard unavailable.');
    }
  };

  const todayStr = new Date().toDateString();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const nowMs = Date.now();

  return (
    <section className="gm-view" aria-label={ui("ui.Events calendar")}>
      <div className="gm-toolbar">
        {dayOpen && (
          <button
            type="button"
            className="btn btn-sm"
            aria-label={selectedEvent ? ui("ui.Back to day agenda") : ui("ui.Back to month")}
            onClick={() => {
              if (selectedEvent) setSelectedEventId('');
              else setDayOpen(false);
              setActionError(null);
            }}
          >
            <ArrowLeft size={14} />
            {selectedEvent ? ui("ui.Day") : ui("ui.Month")}
          </button>
        )}

        <h2 className="gm-cal-title">
          {selectedEvent
            ? selectedEvent.title
            : dayOpen
              ? dayLabel(focus)
              : focus.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </h2>

        <div className="gm-cal-nav">
          <button
            type="button"
            className="icon-btn"
            aria-label={dayOpen ? ui("ui.Previous day") : ui("ui.Previous month")}
            onClick={() => moveFocus(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setFocus(new Date());
              setSelectedEventId('');
              setDayOpen(false);
            }}
          >
            {ui("ui.Today")}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={dayOpen ? ui("ui.Next day") : ui("ui.Next month")}
            onClick={() => moveFocus(1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="gm-toolbar-spacer" />

        <IonFilterSelect
          ariaLabel="Filter by game"
          value={activeFilter}
          onChange={(next) => {
            setGameFilter(next);
            setSelectedEventId('');
          }}
          options={[{ value: '', label: 'All games' }, ...gameNames.map((g) => ({ value: g, label: g }))]}
        />

        <button
          type="button"
          className="icon-btn"
          aria-label={ui("ui.Refresh events")}
          title={ui("ui.Refresh events")}
          disabled={loading || refreshing}
          onClick={() => void loadSchedule(true)}
        >
          <RefreshCw size={14} className={refreshing ? 'gm-spin' : ''} />
        </button>
      </div>

      <div className="gm-scroll">
        <div className="gm-inner">
          {loading && !events ? (
            <div className="empty-state" role="status">
              <RefreshCw size={22} className="gm-spin" />
              <strong>{ui("ui.Loading events…")}</strong>
            </div>
          ) : failed && !events ? (
            <div className="empty-state" role="alert">
              <AlertCircle size={24} />
              <strong>{ui("ui.Couldn’t load the schedule")}</strong>
              <p>{ui("ui.Check your connection and refresh.")}</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void loadSchedule(false)}
              >
                {ui("ui.Retry")}
              </button>
            </div>
          ) : (
            <>
              {offline.length > 0 && (
                <div className="gm-banner is-warn" role="status">
                  <AlertCircle size={14} />
                  <span className="gm-banner-text">
                    {ui("ui.Unavailable feeds:")} {offline.join(', ')}
                  </span>
                </div>
              )}

              {actionError && (
                <div className="gm-banner is-error" role="alert">
                  <AlertCircle size={14} />
                  <span className="gm-banner-text">{actionError}</span>
                </div>
              )}

              {/* Drill-down level 3: Event Detail */}
              {selectedEvent ? (
                (() => {
                  const startMs = Date.parse(selectedEvent.start);
                  const endMs = Date.parse(selectedEvent.end);
                  const isLive = startMs <= nowMs && nowMs < endMs;
                  const isEnded = nowMs >= endMs;
                  const detailPairs = selectedEvent.detail
                    ? parseDetailPairs(selectedEvent.detail)
                    : null;

                  return (
                    <article className="gm-cal-detail">
                      <div className="gm-cal-detail-top">
                        <GameArt src={resolveArt(selectedEvent.game)} size={56} radius={10} />
                        <div className="gm-cal-detail-info">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className="badge">{selectedEvent.game}</span>
                            {isLive ? (
                              <span className="badge badge-teal">{ui("ui.Live now")}</span>
                            ) : isEnded ? (
                              <span className="badge">{ui("ui.Ended")}</span>
                            ) : (
                              <span className="badge">{ui("ui.Upcoming")}</span>
                            )}
                            {selectedEvent.remind && (
                              <span className="badge badge-teal">
                                <Bell size={10} /> {ui("ui.Reminder set")}
                              </span>
                            )}
                          </div>
                          <h2>{selectedEvent.title}</h2>
                          <div className="gm-game-sub">
                            <Clock size={13} />
                            <span>
                              {fullStamp(selectedEvent.start)} – {fullStamp(selectedEvent.end)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {detailPairs ? (
                        <div className="gm-cal-kv-grid">
                          {detailPairs.map((pair) => (
                            <div className="gm-cal-kv" key={pair.key}>
                              <span>{pair.key}</span>
                              <strong>{pair.value}</strong>
                            </div>
                          ))}
                        </div>
                      ) : selectedEvent.detail ? (
                        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                          {selectedEvent.detail}
                        </p>
                      ) : null}

                      {selectedEvent.code && (
                        <div className="gm-code-box">
                          <div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>
                              {ui("ui.Tournament / room code")}
                            </div>
                            <span className="gm-code-val">{selectedEvent.code}</span>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void handleCopyCode(selectedEvent.code!)}
                          >
                            {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                            {copiedCode ? ui("ui.Copied") : ui("ui.Copy code")}
                          </button>
                        </div>
                      )}

                      <div className="gm-cal-actions">
                        <button
                          type="button"
                          className={`btn btn-sm ${selectedEvent.remind ? 'btn-primary' : ''}`}
                          disabled={remindingId === selectedEvent.id}
                          onClick={() => void handleToggleRemind(selectedEvent)}
                        >
                          {selectedEvent.remind ? <BellOff size={13} /> : <Bell size={13} />}
                          {selectedEvent.remind ? ui("ui.Remove reminder") : ui("ui.Remind me")}
                        </button>

                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setRoute({ kind: 'events', id: selectedEvent.id })}
                        >
                          <PartyPopper size={13} />
                          {ui("ui.Event page")}
                        </button>

                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setRoute({ kind: 'find-players' })}
                        >
                          <Users size={13} />
                          {ui("ui.Find players")}
                        </button>

                        {!mobileCompanion() && selectedEvent.channel && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              setRoute({ kind: 'channel', channel: selectedEvent.channel! })
                            }
                          >
                            <Hash size={13} />
                            {selectedEvent.channel}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })()
              ) : dayOpen ? (
                /* Drill-down level 2: Day Agenda */
                <div className="gm-cal-agenda">
                  {dayRows.length === 0 ? (
                    <div className="empty-state">
                      <CalendarDays size={24} />
                      <strong>{ui("ui.No events scheduled")}</strong>
                      <p>{ui("ui.Nothing scheduled for")} {dayLabel(focus)}.</p>
                    </div>
                  ) : (
                    dayRows.map((ev) => {
                      const isLive = Date.parse(ev.start) <= nowMs && nowMs < Date.parse(ev.end);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          className="gm-cal-agenda-item"
                          onClick={() => {
                            setSelectedEventId(ev.id);
                            setCopiedCode(false);
                          }}
                        >
                          <GameArt src={resolveArt(ev.game)} size={40} radius={8} />
                          <div className="gm-cal-agenda-body">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <small>{ev.game}</small>
                              {isLive && <span className="badge badge-teal">{ui("ui.Live")}</span>}
                              {ev.remind && (
                                <span className="badge badge-teal">
                                  <Bell size={10} /> {ui("ui.Reminded")}
                                </span>
                              )}
                            </div>
                            <strong>{ev.title}</strong>
                            <small>
                              {fullStamp(ev.start)} – {fullStamp(ev.end)}
                            </small>
                          </div>
                          <ChevronRight size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                        </button>
                      );
                    })
                  )}
                </div>
              ) : (
                /* Drill-down level 1: Monday-first Monthly Grid */
                <div className="gm-cal-grid" role="grid" aria-label={ui("ui.Monthly calendar")}>
                  {Array.from({ length: 7 }, (_, i) => (
                    <div className="gm-cal-weekday" key={`wd-${i}`}>
                      {dayDate(i + 1 - offset).toLocaleDateString(undefined, { weekday: 'short' })}
                    </div>
                  ))}
                  {Array.from({ length: totalCells }, (_, i) => {
                    const dayNum = i + 1 - offset;
                    if (dayNum < 1 || dayNum > daysInMonth) {
                      return <div key={`empty-${i}`} className="gm-cal-cell is-empty" />;
                    }
                    const d = dayDate(dayNum);
                    const items = eventsOnDay(dayNum);
                    const isToday = d.toDateString() === todayStr;

                    return (
                      <button
                        key={`day-${dayNum}`}
                        type="button"
                        className={`gm-cal-cell ${isToday ? 'is-today' : ''}`}
                        aria-label={`${dayLabel(d)}, ${items.length} ${items.length === 1 ? 'event' : 'events'}`}
                        aria-current={isToday ? 'date' : undefined}
                        onClick={() => {
                          setFocus(d);
                          setDayOpen(true);
                          setSelectedEventId('');
                        }}
                      >
                        <span className="gm-cal-daynum">{dayNum}</span>
                        {items.slice(0, 2).map((ev) => (
                          <span
                            key={ev.id}
                            className="gm-cal-pill"
                            title={`${ev.game} · ${ev.title}`}
                          >
                            {Date.parse(ev.start) >= +d ? clockTime(ev.start) : '↳'} {ev.title}
                          </span>
                        ))}
                        {items.length > 2 && (
                          <span className="gm-cal-more">+{items.length - 2} {ui("ui.more")}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <footer className="gm-cal-foot">
                <span>
                  {visibleEvents.length} {visibleEvents.length === 1 ? 'event' : 'events'}
                </span>
                <span>{timeZone}</span>
              </footer>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
