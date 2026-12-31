import { useInterfaceText } from './i18n/interfaceText';
import { useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import './calendar.css';

type Entry = {
  id: string;
  game: string;
  title: string;
  start: string;
  end: string;
  detail?: string;
  code?: string;
};
const artwork: Record<string, string> = {
  Splatoon: '/static/art/titles/wii-u-splatoon.jpg',
  'Splatoon 2': '/titles/icon/01003BC0000A0000',
  'Splatoon 3': '/titles/icon/0100C2500FC20000',
  ARMS: '/titles/icon/01009B500007C000',
  'Tetris 99': '/titles/icon/010040600C5CE000',
  'Pokémon Scarlet & Violet': '/titles/icon/0100A3D008C5C000',
  'Mario Kart 8 · Wii U': '/static/art/titles/wii-u-mario-kart-8.jpg',
  'Mario Kart 8 Deluxe · Switch': '/titles/icon/0100152000022000',
};
const dayLabel = (d: Date) =>
  d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const clock = (s: string) =>
  new Date(s).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const stamp = (s: string) =>
  new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
function Cover({ game }: { game: string }) {
  const [failed, setFailed] = useState(false);
  return !failed && artwork[game] ? (
    <img
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      src={'https://openpak.org' + artwork[game]}
    />
  ) : (
    <CalendarDays size={26} />
  );
}

export default function Calendar({ api }: { api: (command: string) => Promise<any> }) {
  const ui = useInterfaceText();
  const [events, setEvents] = useState<Entry[]>();
  const [offline, setOffline] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [focus, setFocus] = useState(new Date());
  const [game, setGame] = useState('');
  const [day, setDay] = useState(false);
  const [event, setEvent] = useState('');
  useEffect(() => {
    let alive = true,
      pending = false;
    async function read() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const data = await api('calendar');
        if (!alive) return;
        const rows: Entry[] = data.events ?? [];
        setEvents(
          rows
            .filter((e) => e.id && e.game && e.title && Date.parse(e.start) < Date.parse(e.end))
            .sort((a, b) => Date.parse(a.start) - Date.parse(b.start)),
        );
        setOffline(data.offline ?? []);
        setFailed(false);
      } catch {
        if (alive) {
          setEvents(undefined);
          setFailed(true);
        }
      } finally {
        pending = false;
      }
    }
    void read();
    const timer = setInterval(read, 60000);
    document.addEventListener('visibilitychange', read);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [api, refresh]);

  const year = focus.getFullYear(),
    month = focus.getMonth();
  const date = (n: number) => new Date(year, month, n);
  const offset = (date(1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const games = [...new Set(events?.map((e) => e.game))].sort();
  const filter = games.includes(game) ? game : '';
  const visible = (events ?? []).filter((e) => !filter || e.game === filter);
  const onDay = (n: number) =>
    visible.filter((e) => Date.parse(e.start) < +date(n + 1) && Date.parse(e.end) > +date(n));
  const rows = onDay(focus.getDate());
  const selected = rows.find((e) => e.id === event);
  function move(n: number) {
    setFocus(day ? date(focus.getDate() + n) : new Date(year, month + n, 1));
    setEvent('');
  }
  return (
    <section className="opk-calendar">
      <header>
        {day && (
          <button
            aria-label={selected ? ui("ui.Back to day") : ui("ui.Back to month")}
            onClick={() => (selected ? setEvent('') : setDay(false))}
          >
            <ArrowLeft size={17} />
          </button>
        )}
        <h2>
          {day
            ? dayLabel(focus)
            : focus.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </h2>
        <button aria-label={day ? ui("ui.Previous day") : ui("ui.Previous month")} onClick={() => move(-1)}>
          <ChevronLeft size={17} />
        </button>
        <button aria-label={day ? ui("ui.Next day") : ui("ui.Next month")} onClick={() => move(1)}>
          <ChevronRight size={17} />
        </button>
        <button
          onClick={() => {
            setFocus(new Date());
            setEvent('');
            setDay(false);
          }}
        >
          {ui("ui.Today")}
        </button>
        <select
          aria-label={ui("ui.Filter by game")}
          value={filter}
          onChange={(e) => {
            setGame(e.target.value);
            setEvent('');
          }}
        >
          <option value="">{ui("ui.All games")}</option>
          {games.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <button aria-label={ui("ui.Refresh events")} onClick={() => setRefresh((n) => n + 1)}>
          <RefreshCw size={15} />
        </button>
      </header>
      {failed ? (
        <p role="alert">{ui("ui.Couldn’t load the schedule. Check your connection and refresh.")}</p>
      ) : !events ? (
        <p role="status">{ui("ui.Loading events…")}</p>
      ) : (
        <>
          {offline.length > 0 && <p role="status">{ui("ui.Unavailable feeds ·")} {offline.join(', ')}</p>}
          {selected ? (
            <article key={selected.id}>
              <Cover game={selected.game} />
              <div>
                <small>{selected.game}</small>
                <h2>{selected.title}</h2>
                <p>
                  {stamp(selected.start)} – {stamp(selected.end)}
                </p>
                {selected.detail && <p>{selected.detail}</p>}
                {selected.code && (
                  <p>
                    {ui("ui.Tournament code")} <strong>{selected.code}</strong>
                  </p>
                )}
              </div>
            </article>
          ) : day ? (
            <div className="opk-agenda">
              {!rows.length && <p>{ui("ui.No events scheduled for this day.")}</p>}
              {rows.map((e) => (
                <button key={e.id} onClick={() => setEvent(e.id)}>
                  <Cover game={e.game} />
                  <span>
                    <small>{e.game}</small>
                    <strong>{e.title}</strong>
                    {stamp(e.start)} – {stamp(e.end)}
                  </span>
                  <ChevronRight size={17} />
                </button>
              ))}
            </div>
          ) : (
            <div className="opk-month">
              {Array.from({ length: 7 }, (_, i) => (
                <small key={i}>
                  {date(i + 1 - offset).toLocaleDateString(undefined, { weekday: 'short' })}
                </small>
              ))}
              {Array.from({ length: Math.ceil((offset + count) / 7) * 7 }, (_, i) => {
                const n = i + 1 - offset,
                  d = date(n),
                  items = onDay(n);
                if (n < 1 || n > count) return <div key={i} />;
                return (
                  <button
                    key={i}
                    aria-label={dayLabel(d) + ', ' + items.length + ' events'}
                    aria-current={
                      d.toDateString() === new Date().toDateString() ? 'date' : undefined
                    }
                    onClick={() => {
                      setFocus(d);
                      setDay(true);
                      setEvent('');
                    }}
                  >
                    <b>{n}</b>
                    {items.slice(0, 2).map((e) => (
                      <span key={e.id} title={e.game + ' · ' + e.title}>
                        {Date.parse(e.start) >= +d ? clock(e.start) : '↳'} {e.title}
                      </span>
                    ))}
                    {items.length > 2 && <small>+{items.length - 2} {ui("ui.more")}</small>}
                  </button>
                );
              })}
            </div>
          )}
          <footer>
            {visible.length} {ui("ui.events ·")} {Intl.DateTimeFormat().resolvedOptions().timeZone}
          </footer>
        </>
      )}
    </section>
  );
}
