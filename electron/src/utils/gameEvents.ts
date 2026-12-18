import type { CalendarEvent, CatalogueGame } from '../api/types';

export interface ChannelEventEntry {
  event: CalendarEvent;
  isLive: boolean;
  startMs: number;
  endMs: number;
}

const UPCOMING_WINDOW_MS = 48 * 3600 * 1000;
const MAX_CHANNEL_EVENTS = 3;

export function normalizeConsoleKey(raw?: string): string {
  const clean = (raw || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  if (clean === 'switch' || clean === 'nintendoswitch' || clean === 'nx') return 'switch';
  if (clean === 'wiiu' || clean === 'nintendowiiu') return 'wiiu';
  if (clean === '3ds' || clean === 'nintendo3ds') return '3ds';
  if (clean === 'ds' || clean === 'nintendods' || clean === 'nds') return 'ds';
  if (clean === 'wii' || clean === 'nintendowii') return 'wii';
  if (clean === 'ps3' || clean === 'playstation3') return 'ps3';
  if (clean === 'ps4' || clean === 'playstation4') return 'ps4';
  if (clean === 'ps5' || clean === 'playstation5') return 'ps5';
  if (clean === 'xbox360' || clean === 'x360') return 'xbox360';
  if (clean === 'xbox' || clean === 'originalxbox') return 'xbox';
  return clean;
}

function normalizeTitle(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[™®©]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function expandDualEditionTitles(title: string): string[] {
  const clean = title.trim();
  const base = normalizeTitle(clean);
  if (!base) return [];
  const results = new Set<string>([base]);

  const parts = clean.split(/\s*(?:&|\band\b)\s*/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 2) {
    const [left, right] = parts;
    const normLeft = normalizeTitle(left);
    const normRight = normalizeTitle(right);
    if (normLeft) results.add(normLeft);
    if (normRight) results.add(normRight);

    // Handle shared franchise prefix like "Pokémon Scarlet & Violet" -> "Pokémon Violet".
    const leftWords = left.split(/\s+/).filter(Boolean);
    if (leftWords.length >= 2 && !right.includes(' ')) {
      const prefix = leftWords.slice(0, -1).join(' ');
      const combined = normalizeTitle(`${prefix} ${right}`);
      if (combined) results.add(combined);
    }
  }
  return Array.from(results);
}

function isStageRotation(ev: CalendarEvent): boolean {
  return ev.title.trim().toLowerCase() === 'stage rotation';
}

export function eventMatchesGame(
  ev: CalendarEvent,
  game: Pick<CatalogueGame, 'name' | 'console'>,
): boolean {
  if (!ev.game || !game.name) return false;
  const segments = ev.game.split('·').map((s) => s.trim()).filter(Boolean);
  const eventTitle = segments[0] ?? '';
  const eventConsole = segments.length > 1 ? segments[1] : '';

  const evConsoleKey = normalizeConsoleKey(eventConsole);
  const gameConsoleKey = normalizeConsoleKey(game.console);
  if (evConsoleKey && gameConsoleKey && evConsoleKey !== gameConsoleKey) {
    return false;
  }

  const gameNorm = normalizeTitle(game.name);
  if (!gameNorm) return false;

  const evCandidates = expandDualEditionTitles(eventTitle);
  const gameCandidates = expandDualEditionTitles(game.name);
  return evCandidates.some((ec) => gameCandidates.includes(ec));
}

export function selectChannelEvents(
  events: CalendarEvent[] | undefined,
  game: Pick<CatalogueGame, 'name' | 'console'> | undefined,
  nowMs = Date.now(),
): ChannelEventEntry[] {
  if (!Array.isArray(events) || !game) return [];

  const matched: ChannelEventEntry[] = [];
  for (const event of events) {
    if (!event?.id || !event.title || !event.start || !event.end) continue;
    const startMs = Date.parse(event.start);
    const endMs = Date.parse(event.end);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs || endMs <= nowMs) {
      continue;
    }
    if (!eventMatchesGame(event, game)) continue;

    const isLive = startMs <= nowMs && nowMs < endMs;
    if (!isLive) {
      if (isStageRotation(event)) continue;
      if (startMs - nowMs > UPCOMING_WINDOW_MS) continue;
    }

    matched.push({ event, isLive, startMs, endMs });
  }

  matched.sort((a, b) => {
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    const aRot = isStageRotation(a.event);
    const bRot = isStageRotation(b.event);
    if (aRot !== bRot) return aRot ? 1 : -1;
    return a.startMs - b.startMs;
  });

  return matched.slice(0, MAX_CHANNEL_EVENTS);
}

function formatDurationCompact(ms: number): string {
  const totalMin = Math.max(1, Math.round(ms / 60000));
  const days = Math.floor(totalMin / (24 * 60));
  const hours = Math.floor((totalMin % (24 * 60)) / 60);
  const mins = totalMin % 60;
  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return `${mins}m`;
}

export function formatEventCountdown(
  entry: Pick<ChannelEventEntry, 'isLive' | 'startMs' | 'endMs'>,
  nowMs = Date.now(),
): string {
  if (entry.isLive) {
    return `Ends in ${formatDurationCompact(entry.endMs - nowMs)}`;
  }
  const diff = entry.startMs - nowMs;
  if (diff >= 24 * 3600 * 1000 && diff < 48 * 3600 * 1000) {
    const startDay = new Date(entry.startMs).toDateString();
    const tomorrow = new Date(nowMs + 24 * 3600 * 1000).toDateString();
    if (startDay === tomorrow) return 'Starts tomorrow';
  }
  return `Starts in ${formatDurationCompact(diff)}`;
}

export function formatEventCode(raw?: string): string {
  const clean = (raw || '').trim();
  if (/^\d{12}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
  }
  return clean;
}

export function formatEventShortTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
