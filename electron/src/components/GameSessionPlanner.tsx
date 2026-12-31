import { useInterfaceText } from '../i18n/interfaceText';
import { useState } from 'react';
import { Bell, CalendarPlus, Users } from 'lucide-react';
import type { CatalogueGame } from '../api/types';
import { useApp } from '../state/AppContext';

export function sessionText(game: CatalogueGame, start?: Date) {
  return `Looking for players for ${game.name} on ${game.console}${start ? ' · ' + start.toUTCString() : ' now'}. Reply to join!`;
}

export function calendarFile(game: CatalogueGame, start: Date) {
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const summary = (game.name + ' · ' + game.console).replace(/[\r\n]+/g, ' ').replace(/[\\,;]/g, '\\$&');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OpenPak//Community//EN', 'BEGIN:VEVENT',
    'UID:' + game.id + '-' + stamp(start) + '@openpak.org', 'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + stamp(start), 'DURATION:PT1H', 'SUMMARY:' + summary,
    'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

export function GameSessionPlanner({ game, canWrite, onDraft }: {
  game: CatalogueGame;
  canWrite: boolean;
  onDraft: (text: string) => void;
}) {
  const ui = useInterfaceText();
  const { prefs, updatePrefs } = useApp();
  const [planning, setPlanning] = useState(false);
  const [time, setTime] = useState('');
  const alerts = prefs.gameAlerts ?? [];
  const watching = alerts.includes(game.id);
  const date = new Date(time);
  const future = date.getTime() > Date.now();
  return (
    <div className="game-session-tools">
      <button type="button" className="btn btn-sm" aria-pressed={watching}
        onClick={() => updatePrefs({ gameAlerts: watching ? alerts.filter((id) => id !== game.id) : [...alerts, game.id] })}>
        <Bell size={14} /> {watching ? ui("ui.Friend alerts on") : ui("ui.Alert when friends play")}
      </button>
      {canWrite && <button type="button" className="btn btn-sm" onClick={() => onDraft(sessionText(game))}>
        <Users size={14} /> {ui("ui.Looking for players")}
      </button>}
      <button type="button" className="btn btn-sm" aria-expanded={planning} onClick={() => setPlanning(!planning)}>
        <CalendarPlus size={14} /> {ui("ui.Plan a session")}
      </button>
      {watching && !prefs.desktopNotifications && <small>{ui("ui.Enable notifications in Preferences to receive alerts.")}</small>}
      {planning && <div className="game-session-tools">
        <label>{ui("ui.Start in local time")} <input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        {canWrite && <button type="button" className="btn btn-sm" disabled={!future}
          onClick={() => { if (date.getTime() > Date.now()) onDraft(sessionText(game, date)); }}>{ui("ui.Draft public invite")}</button>}
        {future && <a className="btn btn-sm" download="openpak-session.ics"
          href={'data:text/calendar;charset=utf-8,' + encodeURIComponent(calendarFile(game, date))}>{ui("ui.Save one-hour calendar event")}</a>}
      </div>}
    </div>
  );
}
