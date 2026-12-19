/* Live Splatfest data from OpenSplat (splat.openpak.org), the public Splatoon
 * companion site. Three read-only endpoints, one per game:
 *   GET /api/splatfest        Splatoon (Wii U): schedule, team tallies, leaderboard
 *   GET /api/s2/splatfest     Splatoon 2: schedule with team names and colours, participation
 *   GET /api/s3/fests         Splatoon 3: festival windows and state
 * The dev server proxies /opensplat to the site; packaged builds call it directly
 * (Android/iOS go through the native HTTP layer). Demo mode returns sample data. */

import { isDemoMode } from './demoMode';

export interface S1Schedule {
  id: number;
  start: string;
  end: string;
  result: string;
  stages: number[];
  teams: string[];
}

export interface S1TeamStats {
  team: number;
  players: number;
  matches: number;
  wins: number;
  paint: number;
  kills: number;
  deaths: number;
  bestPower: number;
  winPercent: number;
}

export interface S1Fest {
  fests: Array<{ festId: number; matches: number; players: number }>;
  selected: number | null;
  judd: { festId: number; matches: number; players: number; teams: S1TeamStats[]; leader: number | null } | null;
  nex: { festId: number; leaders: Array<{ name: string | null; score: number; team: number }>; votes: [number, number]; wins: [number, number]; players: number } | null;
  schedule: S1Schedule | null;
}

export interface S2Team {
  index: number;
  name: string;
  short_name?: string;
  color?: number[];
}

export interface S2Fest {
  schedule: { id: number; teams: S2Team[]; announce?: string; start: string; end: string; result: string } | null;
  fests: Array<{ id: number; participants: number; team_participants: number[]; team_scores: number[]; leader: number | null }>;
}

export interface S3Fest {
  available: boolean;
  fests: Array<{
    id: string;
    state: string;
    regions?: string[];
    teams: string[];
    times: { open?: string; start: string; mid?: string; end: string; close?: string };
    entries_per_team?: Record<string, number>;
    matches?: number;
  }>;
}

export interface SplatfestBundle {
  s1: S1Fest | null;
  s2: S2Fest | null;
  s3: S3Fest | null;
  fetchedAt: number;
}

export const SPLATOON_STAGES: Record<number, string> = {
  0: 'Urchin Underpass',
  1: 'Walleye Warehouse',
  2: 'Saltspray Rig',
  3: 'Arowana Mall',
  4: 'Blackbelly Skatepark',
  5: 'Camp Triggerfish',
  6: 'Port Mackerel',
  7: 'Kelp Dome',
  8: 'Moray Towers',
  9: 'Bluefin Depot',
  10: 'Hammerhead Bridge',
  11: 'Flounder Heights',
  12: "Museum d'Alfonsino",
  13: 'Ancho-V Games',
  14: 'Piranha Pit',
  15: 'Mahi-Mahi Resort',
};

function splatBase(): string {
  if (import.meta.env?.DEV) return '/opensplat';
  return 'https://splat.openpak.org';
}

async function getJson<T>(path: string): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(`${splatBase()}${path}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Colour from the game's RGBA floats (0–1), for team swatches. */
export function teamColor(color?: number[]): string | undefined {
  if (!color || color.length < 3) return undefined;
  const [r, g, b] = color.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255));
  return `rgb(${r} ${g} ${b})`;
}

function demoBundle(): SplatfestBundle {
  const day = 86400000;
  const start = new Date(Date.now() + 2 * day);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start.getTime() + 2 * day);
  const result = new Date(end.getTime() + 2 * 3600000);
  const iso = (d: Date) => d.toISOString();
  return {
    fetchedAt: Date.now(),
    s1: {
      fests: [
        { festId: 2101, matches: 0, players: 0 },
        { festId: 2100, matches: 412, players: 96 },
      ],
      selected: 2101,
      judd: {
        festId: 2101,
        matches: 0,
        players: 0,
        leader: null,
        teams: [
          { team: 0, players: 0, matches: 0, wins: 0, paint: 0, kills: 0, deaths: 0, bestPower: 0, winPercent: 0 },
          { team: 1, players: 0, matches: 0, wins: 0, paint: 0, kills: 0, deaths: 0, bestPower: 0, winPercent: 0 },
        ],
      },
      nex: { festId: 2101, leaders: [], votes: [18, 23], wins: [0, 0], players: 41 },
      schedule: { id: 2101, start: iso(start), end: iso(end), result: iso(result), stages: [0, 1, 8], teams: ['Snow', 'Fire'] },
    },
    s2: {
      schedule: {
        id: 4065,
        teams: [
          { index: 0, name: 'Snow', short_name: 'Snow', color: [0.15, 0.72, 0.96, 1] },
          { index: 1, name: 'Fire', short_name: 'Fire', color: [0.97, 0.36, 0.12, 1] },
        ],
        announce: iso(new Date(Date.now() - 5 * day)),
        start: iso(start),
        end: iso(end),
        result: iso(result),
      },
      fests: [{ id: 4065, participants: 12, team_participants: [5, 7, 0], team_scores: [0, 0, 0], leader: null }],
    },
    s3: {
      available: true,
      fests: [
        {
          id: 'JUEA-00201',
          state: 'announced',
          regions: ['us', 'eu', 'jp', 'ap'],
          teams: ['alpha', 'bravo', 'charlie'],
          times: { open: iso(new Date(Date.now() - 5 * day)), start: iso(start), mid: iso(new Date(start.getTime() + day)), end: iso(end), close: iso(new Date(end.getTime() + 6 * 3600000)) },
          entries_per_team: {},
          matches: 0,
        },
      ],
    },
  };
}

let cache: { at: number; data: SplatfestBundle } | null = null;

/** All three games at once; any source may be null when unavailable. Cached 60 s. */
export async function fetchSplatfests(opts: { demo?: boolean; force?: boolean } = {}): Promise<SplatfestBundle> {
  const { demo = false, force = false } = opts;
  if (demo || isDemoMode()) return demoBundle();
  if (!force && cache && Date.now() - cache.at < 60000) return cache.data;
  const [s1, s2, s3] = await Promise.all([
    getJson<S1Fest>('/api/splatfest'),
    getJson<S2Fest>('/api/s2/splatfest'),
    getJson<S3Fest>('/api/s3/fests'),
  ]);
  const data = { s1, s2, s3, fetchedAt: Date.now() };
  cache = { at: Date.now(), data };
  return data;
}

export type FestPhase = 'upcoming' | 'live' | 'tallying' | 'ended';

export function festPhase(start: string, end: string, result?: string, now = Date.now()): FestPhase {
  const s = Date.parse(start);
  const e = Date.parse(end);
  const r = result ? Date.parse(result) : e;
  if (now < s) return 'upcoming';
  if (now < e) return 'live';
  if (now < r) return 'tallying';
  return 'ended';
}
