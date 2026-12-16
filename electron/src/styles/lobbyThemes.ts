export type LobbyPattern =
  | 'checkers'
  | 'splatter'
  | 'slash'
  | 'leaves'
  | 'voxels'
  | 'rings'
  | 'stars'
  | 'blocks'
  | 'clouds'
  | 'halftone'
  | 'grid'
  | 'waves'
  | 'stripes'
  | 'none';

export interface LobbyTheme {
  id: string;
  primary: string;
  secondary: string;
  pattern: LobbyPattern;
}

export interface LobbyThemeInput {
  title: string;
  console?: string;
  network?: string;
  titleId?: string;
  titleIds?: string[];
}

type ConsoleFamily =
  | 'switch'
  | 'wiiu'
  | '3ds'
  | 'wii'
  | 'ds'
  | 'ps3'
  | 'ps4'
  | 'ps5'
  | 'xbox'
  | 'xbox360'
  | 'generic';

interface CuratedThemeSpec {
  id: string;
  primary: string;
  secondary: string;
  pattern: LobbyPattern;
  matcher: RegExp;
  titleIds?: readonly string[];
}

const HEX_TITLE_ID_RE = /^[0-9A-F]{16}$/i;

const CONSOLE_FAMILY_ALIASES: Record<string, ConsoleFamily> = {
  switch: 'switch',
  nintendoswitch: 'switch',
  nx: 'switch',
  wiiu: 'wiiu',
  nintendowiiu: 'wiiu',
  '3ds': '3ds',
  nintendo3ds: '3ds',
  new3ds: '3ds',
  newnintendo3ds: '3ds',
  wii: 'wii',
  nintendowii: 'wii',
  ds: 'ds',
  nds: 'ds',
  nintendods: 'ds',
  dsi: 'ds',
  ps3: 'ps3',
  playstation3: 'ps3',
  ps4: 'ps4',
  playstation4: 'ps4',
  ps5: 'ps5',
  playstation5: 'ps5',
  xbox: 'xbox',
  ogxbox: 'xbox',
  originalxbox: 'xbox',
  xbox360: 'xbox360',
  x360: 'xbox360',
};

// Specific sub-franchises (Mario Kart, Mario Party, Mario Sports) precede broader Mario rules.
const CURATED_THEMES: readonly CuratedThemeSpec[] = [
  {
    id: 'mario-kart',
    primary: '#e63946',
    secondary: '#0ea5e9',
    pattern: 'checkers',
    matcher: /\bmario\s*kart\b|\bmk8\b|\bmkw\b|\bmk7\b|\bmkds\b/i,
    titleIds: ['0100152000022000', '000500001010EC00', '000500001010ED00', '000500001010EB00'],
  },
  {
    id: 'splatoon',
    primary: '#f43f8e',
    secondary: '#84cc16',
    pattern: 'splatter',
    matcher: /\bsplatoon\b/i,
    titleIds: [
      '0100C2500FC20000',
      '0100F8F0000A2000',
      '0005000010176900',
      '0005000010176A00',
      '0005000010162B00',
    ],
  },
  {
    id: 'smash',
    primary: '#ef4444',
    secondary: '#f97316',
    pattern: 'slash',
    matcher: /\bsmash\s*bros\b|\bsuper\s*smash\b|\bssbu\b|\bssb4\b|\bssbb\b/i,
    titleIds: ['01006A800016E000'],
  },
  {
    id: 'animal-crossing',
    primary: '#10b981',
    secondary: '#38bdf8',
    pattern: 'leaves',
    matcher: /\banimal\s*crossing\b|\bacnh\b|\bacnl\b/i,
    titleIds: ['01006F8002326000'],
  },
  {
    id: 'minecraft',
    primary: '#4ea832',
    secondary: '#c28447',
    pattern: 'voxels',
    matcher: /\bminecraft\b/i,
    titleIds: ['0100D71004694000'],
  },
  {
    id: 'pokemon',
    primary: '#e11d48',
    secondary: '#eab308',
    pattern: 'rings',
    matcher: /\bpokemon\b|\bpokken\b|\bbd\s*sp\b/i,
    titleIds: [
      '0100A3D008C5C000',
      '01008F6008C5E000',
      '0100ABF008968000',
      '01008DB008C2C000',
      '01001F5010DFA000',
      '0100000011D90000',
      '010018E011D92000',
      '010003F003A34000',
      '0100187003A36000',
    ],
  },
  {
    id: 'monster-hunter',
    primary: '#d97706',
    secondary: '#b91c1c',
    pattern: 'slash',
    matcher: /\bmonster\s*hunter\b|\bmhgu\b|\bmhrise\b|\bmh4u\b|\bmh3u\b|\bmhxx\b/i,
    titleIds: ['0100770008DD8000', '0100B04011742000'],
  },
  {
    id: 'mario-party',
    primary: '#f59e0b',
    secondary: '#ec4899',
    pattern: 'stars',
    matcher: /\bmario\s*party\b/i,
    titleIds: ['01006FE013472000', '01002DA001348000', '0100965017338000'],
  },
  {
    id: 'mario-sports',
    primary: '#16a34a',
    secondary: '#f59e0b',
    pattern: 'stripes',
    matcher: /\bmario\s*(tennis|golf|strikers|baseball|sluggers|sports)\b/i,
    titleIds: ['0100BDE00862A000', '0100C9C00E25C800', '010019401051C000'],
  },
  {
    id: 'super-mario',
    primary: '#dc2626',
    secondary: '#f59e0b',
    pattern: 'blocks',
    matcher:
      /\bsuper\s*mario\b|\bmario\s*maker\b|\bnew\s*super\s*mario\b|\bpaper\s*mario\b|\bmario\s*wonder\b|\bmario\s*odyssey\b|\bsmm2?\b|\bsm3dw\b/i,
    titleIds: ['01009B90006DC000', '010028600EBDA000', '0100277011F1A000', '0100000000010000'],
  },
  {
    id: 'pico-park',
    primary: '#f59e0b',
    secondary: '#ea580c',
    pattern: 'blocks',
    matcher: /\bpico\s*park\b/i,
  },
  {
    id: 'human-fall-flat',
    primary: '#38bdf8',
    secondary: '#93c5fd',
    pattern: 'clouds',
    matcher: /\bhuman\s*:?\s*fall\s*flat\b/i,
  },
  {
    id: 'cuphead',
    primary: '#dc2626',
    secondary: '#e6b97a',
    pattern: 'halftone',
    matcher: /\bcuphead\b/i,
  },
  {
    id: 'zelda',
    primary: '#059669',
    secondary: '#d4af37',
    pattern: 'stars',
    matcher: /\bzelda\b|\bhyrule\b|\bbreath\s*of\s*the\s*wild\b|\btears\s*of\s*the\s*kingdom\b/i,
    titleIds: ['01007EF00011E000', '0100F2C0115B6000'],
  },
  {
    id: 'kirby',
    primary: '#f472b6',
    secondary: '#fbbf24',
    pattern: 'clouds',
    matcher: /\bkirby\b/i,
    titleIds: ['0100A8E016236000'],
  },
  {
    id: 'luigis-mansion',
    primary: '#22c55e',
    secondary: '#8b5cf6',
    pattern: 'waves',
    matcher: /\bluigi'?s?\s*mansion\b/i,
    titleIds: ['0100DCA0064A6000'],
  },
  {
    id: 'arms',
    primary: '#eab308',
    secondary: '#06b6d4',
    pattern: 'stripes',
    matcher: /\barms\b/i,
    titleIds: ['01009B500007C000'],
  },
  {
    id: 'tetris-puyo',
    primary: '#0ea5e9',
    secondary: '#a855f7',
    pattern: 'blocks',
    matcher: /\btetris\b|\bpuyo\s*puyo\b/i,
  },
  {
    id: 'pac-man',
    primary: '#eab308',
    secondary: '#2563eb',
    pattern: 'halftone',
    matcher: /\bpac[\s-]*man\b/i,
  },
  {
    id: 'fall-guys',
    primary: '#ec4899',
    secondary: '#06b6d4',
    pattern: 'clouds',
    matcher: /\bfall\s*guys\b/i,
  },
  {
    id: 'among-us',
    primary: '#ef4444',
    secondary: '#38bdf8',
    pattern: 'stars',
    matcher: /\bamong\s*us\b/i,
  },
  {
    id: 'rocket-league',
    primary: '#2563eb',
    secondary: '#f97316',
    pattern: 'stripes',
    matcher: /\brocket\s*league\b/i,
  },
  {
    id: 'terraria',
    primary: '#16a34a',
    secondary: '#8b5cf6',
    pattern: 'voxels',
    matcher: /\bterraria\b/i,
    titleIds: ['0100E46006708000'],
  },
  {
    id: 'stardew-valley',
    primary: '#65a30d',
    secondary: '#f59e0b',
    pattern: 'leaves',
    matcher: /\bstardew\s*valley\b/i,
    titleIds: ['0100E65002BB8000'],
  },
  {
    id: 'sonic',
    primary: '#2563eb',
    secondary: '#eab308',
    pattern: 'rings',
    matcher: /\bsonic\b/i,
  },
  {
    id: 'tactical-fps',
    primary: '#6b8e23',
    secondary: '#06b6d4',
    pattern: 'grid',
    matcher:
      /\bcall\s*of\s*duty\b|\bblack\s*ops\b|\bmodern\s*warfare\b|\bwarzone\b|\bhalo\b|\bbattlefield\b|\bdestiny\b|\bcounter[\s-]*strike\b|\bapex\s*legends\b|\boverwatch\b|\bvalorant\b|\bdoom\b|\bquake\b|\bmetroid\s*prime\b|\bgears\s*of\s*war\b|\btitanfall\b|\bpaladins\b|\bfortnite\b|\bbo[234]\b/i,
  },
  {
    id: 'youtube',
    primary: '#ef4444',
    secondary: '#64748b',
    pattern: 'waves',
    matcher: /\byoutube\b|\btwitch\b|\bnetflix\b|\bhulu\b|\bcrunchyroll\b|\bspotify\b/i,
    titleIds: ['01003A400C3DA000', '05003A400C3DA000'],
  },
];

const TITLE_ID_TO_THEME = new Map<string, LobbyTheme>();
for (const spec of CURATED_THEMES) {
  const theme: LobbyTheme = {
    id: spec.id,
    primary: spec.primary,
    secondary: spec.secondary,
    pattern: spec.pattern,
  };
  for (const tid of spec.titleIds ?? []) {
    TITLE_ID_TO_THEME.set(tid.toUpperCase(), theme);
  }
}

const CONSOLE_PALETTES: Record<ConsoleFamily, readonly [string, string][]> = {
  switch: [
    ['#e60012', '#00c3e3'],
    ['#3b82f6', '#ec4899'],
    ['#14b8a6', '#f59e0b'],
    ['#8b5cf6', '#06b6d4'],
  ],
  wiiu: [
    ['#009ac7', '#38bdf8'],
    ['#0284c7', '#14b8a6'],
    ['#0ea5e9', '#6366f1'],
    ['#06b6d4', '#3b82f6'],
  ],
  '3ds': [
    ['#e11d48', '#fb7185'],
    ['#dc2626', '#f59e0b'],
    ['#db2777', '#6366f1'],
    ['#ea580c', '#06b6d4'],
  ],
  wii: [
    ['#38bdf8', '#94a3b8'],
    ['#0ea5e9', '#2dd4bf'],
    ['#60a5fa', '#a78bfa'],
    ['#22d3ee', '#64748b'],
  ],
  ds: [
    ['#6366f1', '#38bdf8'],
    ['#8b5cf6', '#10b981'],
    ['#3b82f6', '#94a3b8'],
    ['#14b8a6', '#6366f1'],
  ],
  ps3: [
    ['#2563eb', '#64748b'],
    ['#4f46e5', '#38bdf8'],
    ['#1d4ed8', '#8b5cf6'],
    ['#0284c7', '#475569'],
  ],
  ps4: [
    ['#0070d1', '#38bdf8'],
    ['#2563eb', '#06b6d4'],
    ['#1d4ed8', '#60a5fa'],
    ['#4338ca', '#22d3ee'],
  ],
  ps5: [
    ['#3b82f6', '#94a3b8'],
    ['#6366f1', '#38bdf8'],
    ['#0ea5e9', '#cbd5e1'],
    ['#2563eb', '#a78bfa'],
  ],
  xbox: [
    ['#107c10', '#84cc16'],
    ['#16a34a', '#22c55e'],
    ['#15803d', '#06b6d4'],
    ['#65a30d', '#10b981'],
  ],
  xbox360: [
    ['#22c55e', '#84cc16'],
    ['#16a34a', '#a3e635'],
    ['#10b981', '#eab308'],
    ['#84cc16', '#0ea5e9'],
  ],
  generic: [
    ['#14b8a6', '#38bdf8'],
    ['#6366f1', '#ec4899'],
    ['#f59e0b', '#0ea5e9'],
    ['#10b981', '#8b5cf6'],
  ],
};

const FALLBACK_PATTERNS: readonly LobbyPattern[] = ['grid', 'waves', 'stripes', 'halftone', 'rings'];

function normalizeTitle(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeTitleId(raw?: string): string | null {
  const trimmed = (raw ?? '').trim().toUpperCase();
  return trimmed.length > 0 ? trimmed : null;
}

function canonicalConsoleFamily(consoleName?: string, network?: string): ConsoleFamily {
  const candidates = [network, consoleName];
  for (const raw of candidates) {
    if (!raw) continue;
    const key = raw.toLowerCase().replace(/[\s_-]+/g, '');
    if (key in CONSOLE_FAMILY_ALIASES) {
      return CONSOLE_FAMILY_ALIASES[key];
    }
  }
  return 'generic';
}

function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function collectCandidateTitleIds(input: LobbyThemeInput): string[] {
  const ids: string[] = [];
  const primary = normalizeTitleId(input.titleId);
  if (primary) ids.push(primary);
  for (const raw of input.titleIds ?? []) {
    const normalized = normalizeTitleId(raw);
    if (normalized) ids.push(normalized);
  }
  const titleTrimmed = input.title.trim();
  if (HEX_TITLE_ID_RE.test(titleTrimmed)) {
    ids.push(titleTrimmed.toUpperCase());
  }
  return ids;
}

/**
 * Resolves a pure-CSS lobby theme (accent palette + geometric motif) for a game
 * from its known title IDs, normalized title, or deterministic console-family hash.
 */
export function resolveLobbyTheme(input: LobbyThemeInput): LobbyTheme {
  const candidateIds = collectCandidateTitleIds(input);
  for (const tid of candidateIds) {
    const matched = TITLE_ID_TO_THEME.get(tid);
    if (matched) return matched;
  }

  const normalizedTitle = normalizeTitle(input.title);
  if (normalizedTitle) {
    for (const spec of CURATED_THEMES) {
      if (spec.matcher.test(normalizedTitle)) {
        return {
          id: spec.id,
          primary: spec.primary,
          secondary: spec.secondary,
          pattern: spec.pattern,
        };
      }
    }
  }

  const family = canonicalConsoleFamily(input.console, input.network);
  const palettes = CONSOLE_PALETTES[family];
  const hash = fnv1a32(`${family}:${normalizedTitle || candidateIds[0] || 'unknown'}`);
  const [primary, secondary] = palettes[hash % palettes.length];
  const pattern = FALLBACK_PATTERNS[(hash >>> 8) % FALLBACK_PATTERNS.length];

  return {
    id: `fallback-${family}`,
    primary,
    secondary,
    pattern,
  };
}
