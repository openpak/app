import type { AppRoute, CatalogueGame, CommunityChannel, CommunityMember, Friend, MentionItem } from '../api/types';
import { getServerPlatforms, normalizePlatformSlug } from './channels';

export type MentionCandidateKind = 'user' | 'everyone' | 'game' | 'platform' | 'channel';

export interface MentionCandidate {
  kind: MentionCandidateKind;
  tag: string;
  label: string;
  sub?: string;
  badge?: string;
  avatarUrl?: string | null;
  artUrl?: string | null;
  status?: string;
  platformIcon?: string;
  privateChannel?: boolean;
}

export interface ExtraMentionUser {
  handle: string;
  displayName?: string;
  avatarUrl?: string | null;
  status?: string;
  role?: string;
}

const FALLBACK_TITLE_ALIASES: Record<string, string[]> = {
  'mario-kart-8-deluxe': ['mk8d', 'mk8dx'],
  'super-smash-bros-ultimate': ['ssbu', 'smash', 'smashultimate'],
  'animal-crossing-new-horizons': ['acnh'],
  'splatoon-3': ['s3', 'splat3', 'splatoon3'],
  'splatoon-2': ['s2', 'splat2', 'splatoon2'],
  splatoon: ['s1', 'splat1', 'splatoon'],
  'super-mario-maker-2': ['smm2'],
  'super-mario-maker': ['smm', 'smm1'],
  'super-mario-bros-wonder': ['smbw', 'wonder'],
  'super-mario-odyssey': ['smo', 'odyssey'],
  'super-mario-bros-35': ['smb35'],
  'super-mario-3d-world-bowsers-fury': ['sm3dw', 'sm3dwbf'],
  'super-mario-3d-world': ['sm3dw-wiiu'],
  'mario-party-superstars': ['mps'],
  'super-mario-party-jamboree': ['smpj', 'jamboree'],
  'mario-golf-super-rush': ['mgsr'],
  'mario-tennis-aces': ['mta'],
  'mario-strikers-battle-league': ['msbl', 'strikers'],
  'mario-kart-8': ['mk8'],
  'mario-kart-7': ['mk7'],
  'mario-kart-ds': ['mkds'],
  'mario-kart-wii': ['mkwii', 'mkw'],
  'super-smash-bros-for-wii-u': ['ssb4', 'smashwiiu'],
  'super-smash-bros-for-nintendo-3ds': ['smash3ds', 'ssb3ds'],
  'super-smash-bros-brawl': ['ssbb', 'brawl'],
  'animal-crossing-new-leaf': ['acnl'],
  'animal-crossing-wild-world': ['acww'],
  arms: ['arms'],
  'luigis-mansion-3': ['lm3'],
  'luigis-mansion-dark-moon': ['lm2', 'lmdm'],
  'monster-hunter-generations-ultimate': ['mhgu'],
  'monster-hunter-generations': ['mhgen'],
  'monster-hunter-4-ultimate': ['mh4u'],
  'monster-hunter-3-ultimate': ['mh3u'],
  'monster-hunter-xx': ['mhxx'],
  'dont-starve-together': ['dst'],
  'crash-team-racing-nitro-fueled': ['ctr', 'ctrnf'],
  minecraft: ['mc', 'minecraft'],
  'minecraft-nintendo-switch-edition': ['mcse', 'minecraft-switch'],
  'minecraft-wii-u-edition': ['mcwiiu', 'minecraft-wiiu'],
  'minecraft-dungeons': ['mcd'],
  'minecraft-legends': ['mcl'],
  'stardew-valley': ['stardew', 'sdv'],
  terraria: ['terraria'],
  'pokemon-scarlet-violet': ['pkmnsv', 'pksv'],
  'pokemon-legends-arceus': ['pla'],
  'pokemon-omega-ruby-alpha-sapphire': ['oras'],
  'pokemon-x-y': ['pkxy'],
  'diablo-ii-resurrected': ['d2r'],
  'diablo-iii-eternal-collection': ['d3'],
  'risk-of-rain': ['ror'],
  'risk-of-rain-2': ['ror2'],
  'risk-of-rain-returns': ['rorr'],
  'plants-vs-zombies-battle-for-neighborville': ['pvz', 'pvzbfn'],
  'fall-guys': ['fallguys', 'fg'],
  'human-fall-flat': ['hff'],
  'streets-of-rage-4': ['sor4'],
  'teenage-mutant-ninja-turtles-shredders-revenge': ['tmnt'],
  'ultimate-chicken-horse': ['uch'],
  'hello-kitty-island-adventure': ['hkia'],
  'kirbys-dream-buffet': ['kdb'],
  'bayonetta-3': ['bayo3'],
  'bayonetta-2': ['bayo2'],
  'kid-icarus-uprising': ['kiu'],
  'the-legend-of-zelda-tri-force-heroes': ['tfh'],
  'puyo-puyo-tetris': ['ppt'],
  'pokken-tournament': ['pokken'],
  'among-us': ['amongus'],
  'pico-park': ['picopark'],
  outbound: ['outbound'],
  dinkum: ['dinkum'],
  plateup: ['plateup'],
  grounded: ['grounded'],
  'core-keeper': ['corekeeper'],
  brawlhalla: ['brawlhalla'],
  'overcooked-all-you-can-eat': ['overcooked'],
  'clubhouse-games-51-worldwide-classics': ['clubhouse'],
  'stumble-guys': ['stumbleguys'],
  'gang-beasts': ['gangbeasts'],
  'duck-game': ['duckgame'],
  wargroove: ['wargroove'],
  'wargroove-2': ['wargroove2'],
  'spelunky-2': ['spelunky2'],
  unrailed: ['unrailed'],
  northgard: ['northgard'],
  'full-metal-furies': ['fmf'],
  'go-go-town': ['gogotown'],
  'heroes-of-hammerwatch': ['hoh'],
  'lethal-league-blaze': ['llb'],
  'moving-out-2': ['movingout2'],
  'rivals-of-aether': ['roa'],
  'sky-children-of-the-light': ['sky'],
  speedrunners: ['speedrunners'],
  'stick-fight-the-game': ['stickfight'],
  'streets-of-rogue': ['sor'],
  'torchlight-ii': ['tl2'],
  'torchlight-iii': ['tl3'],
  'doom-doom-ii': ['doom'],
  'call-of-duty-black-ops-ii': ['bo2'],
};

const PLATFORM_ALIAS_MAP: Record<string, string> = {
  switch: 'switch',
  'wii-u': 'wii-u',
  wiiu: 'wii-u',
  '3ds': '3ds',
  wii: 'wii',
  ds: 'ds',
  nds: 'ds',
  ps3: 'ps3',
  ps4: 'ps4',
  ps5: 'ps5',
  vita: 'vita',
  psp: 'psp',
  ps2: 'ps2',
  xbox: 'xbox',
  'xbox-360': 'xbox-360',
  xbox360: 'xbox-360',
  x360: 'xbox-360',
};

const KNOWN_CHAT_CHANNELS = new Set([
  'welcome',
  'rules',
  'updates',
  'status',
  'global',
  'english',
  'español',
  'deutsch',
  'français',
  'português',
  'italiano',
  'nederlands',
  'polski',
  'русский',
  '日本語',
  '한국어',
  'help',
  'ayuda',
  'ajuda',
  'aide',
  'hilfe',
  'aiuto',
  'hulp',
  'pomoc',
  'помощь',
  'ヘルプ',
  '도움말',
  'bugs',
  'suggestions',
  'development',
  'staff',
  'tickets',
  'alerts',
  'logs',
  'moderation',
]);

/** Matches Go titleart.Slug("", name) so fallback tags stay consistent in offline/demo mode. */
export function titleSlug(name: string): string {
  const folded = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’.]/g, '');
  return folded.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function gameMentionAliases(game: CatalogueGame): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (raw?: string | null) => {
    const clean = (raw || '').trim().toLowerCase().replace(/^@+/, '');
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };
  add(game.mention_tag);
  for (const a of game.mention_aliases ?? []) add(a);
  const slug = titleSlug(game.name);
  for (const a of FALLBACK_TITLE_ALIASES[slug] ?? []) add(a);
  add(slug);
  if (game.console) {
    add(titleSlug(`${game.console} ${game.name}`));
  }
  return out;
}

export function buildGameMentionIndex(catalogue: CatalogueGame[]): Map<string, CatalogueGame> {
  const map = new Map<string, CatalogueGame>();
  for (const g of catalogue) {
    for (const alias of gameMentionAliases(g)) {
      if (!map.has(alias)) {
        map.set(alias, g);
      }
    }
  }
  return map;
}

export function findPlatformMentionSlug(rawTag: string, channels: CommunityChannel[] = []): string | null {
  const clean = rawTag.trim().toLowerCase().replace(/^@+/, '');
  if (!clean) return null;
  const canonical = normalizePlatformSlug(clean);
  const livePlatform = channels.find(
    (c) => c.category === 'platforms' && normalizePlatformSlug(c.name) === canonical,
  );
  if (livePlatform) return normalizePlatformSlug(livePlatform.name);
  return PLATFORM_ALIAS_MAP[clean] ?? null;
}

export function findChannelMention(rawTag: string, channels: CommunityChannel[] = []): string | null {
  const plat = findPlatformMentionSlug(rawTag, channels);
  if (plat) return plat;
  const clean = rawTag.trim().toLowerCase().replace(/^@+/, '');
  const matched = channels.find((c) => c.name.toLowerCase() === clean);
  if (matched) return matched.name;
  if (KNOWN_CHAT_CHANNELS.has(clean)) return clean;
  return null;
}

const VALID_QUERY_CHAR_RE = /^[\p{L}\p{N}_.-]$/u;

export function detectMentionQuery(
  text: string,
  cursor: number,
): { start: number; end: number; query: string } | null {
  const pos = Math.max(0, Math.min(cursor, text.length));
  const before = text.slice(0, pos);
  const atIdx = before.lastIndexOf('@');
  if (atIdx < 0) return null;
  if (atIdx > 0) {
    const prev = before[atIdx - 1];
    if (!/[\s([{<'"]/.test(prev)) {
      return null;
    }
  }
  // Ignore URLs such as https://example.org/@user
  const lineStart = before.lastIndexOf('\n') + 1;
  const wordStart = Math.max(
    lineStart,
    before.lastIndexOf(' ', atIdx) + 1,
    before.lastIndexOf('\t', atIdx) + 1,
  );
  if (before.slice(wordStart, atIdx).includes('://')) {
    return null;
  }
  const query = before.slice(atIdx + 1);
  if (query.length > 48) return null;
  for (const ch of query) {
    if (!VALID_QUERY_CHAR_RE.test(ch)) return null;
  }
  return { start: atIdx, end: pos, query };
}

export function replaceMentionRange(
  text: string,
  start: number,
  end: number,
  tag: string,
): { nextText: string; nextCursor: number } {
  const clean = tag.replace(/^@+/, '');
  const tagText = `@${clean}`;
  const after = text.slice(end);
  const nextText = after.startsWith(' ')
    ? text.slice(0, start) + tagText + after
    : text.slice(0, start) + tagText + ' ' + after;
  return { nextText, nextCursor: start + tagText.length + 1 };
}

export function buildMentionCandidates(opts: {
  query: string;
  isStaff: boolean;
  allowBroadcast: boolean;
  selfHandle?: string | null;
  members?: CommunityMember[];
  friends?: Friend[];
  extraHandles?: ExtraMentionUser[];
  catalogue?: CatalogueGame[];
  channels?: CommunityChannel[];
  limit?: number;
}): MentionCandidate[] {
  const q = opts.query.trim().toLowerCase();
  const limit = opts.limit ?? 10;
  const selfLower = (opts.selfHandle || '').trim().replace(/^@+/, '').toLowerCase();
  const allowBroadcast = Boolean(opts.isStaff && opts.allowBroadcast);

  const scored: Array<{ score: number; candidate: MentionCandidate }> = [];

  // 1. @everyone (staff & Pakka only, never in DMs/groups)
  if (allowBroadcast) {
    const target = 'everyone';
    if (!q || target.startsWith(q) || target.includes(q) || 'all'.startsWith(q)) {
      scored.push({
        score: !q ? 920 : target.startsWith(q) ? 1050 : 750,
        candidate: {
          kind: 'everyone',
          tag: 'everyone',
          label: '@everyone',
          sub: 'Alert everyone with access here',
          badge: 'Broadcast',
        },
      });
    }
  }

  // 2. Users (@openpakid — available to all members)
  const usersByLower = new Map<string, ExtraMentionUser>();
  const addUser = (u: ExtraMentionUser) => {
    const clean = (u.handle || '').trim().replace(/^@+/, '');
    const lower = clean.toLowerCase();
    if (!clean || lower === selfLower || lower === 'pakka') return;
    const prev = usersByLower.get(lower);
    if (!prev) {
      usersByLower.set(lower, { ...u, handle: clean });
    } else {
      usersByLower.set(lower, {
        handle: prev.handle,
        displayName: prev.displayName || u.displayName,
        avatarUrl: prev.avatarUrl || u.avatarUrl,
        status: prev.status && prev.status !== 'offline' ? prev.status : u.status,
        role: prev.role || u.role,
      });
    }
  };
  for (const ex of opts.extraHandles ?? []) addUser(ex);
  for (const f of opts.friends ?? []) {
    if (f.handle) {
      addUser({
        handle: f.handle,
        displayName: f.display_name,
        avatarUrl: f.avatar_url,
        status: f.online ? f.status || 'online' : 'offline',
      });
    }
  }
  for (const m of opts.members ?? []) {
    if (m.handle) {
      addUser({
        handle: m.handle,
        avatarUrl: m.avatar_url,
        status: m.status,
        role: m.role,
      });
    }
  }

  for (const [lower, u] of usersByLower.entries()) {
    const dn = (u.displayName || '').toLowerCase();
    let matchScore = 0;
    if (!q) {
      const onlineBonus = u.status && u.status !== 'offline' && u.status !== 'invisible' ? 80 : 0;
      matchScore = 800 + onlineBonus;
    } else if (lower.startsWith(q)) {
      matchScore = 1000 - (lower.length - q.length);
    } else if (lower.includes(q) || (dn && dn.includes(q))) {
      matchScore = 760;
    } else {
      continue;
    }
    const roleHint =
      u.role && u.role !== 'member'
        ? u.role.charAt(0).toUpperCase() + u.role.slice(1)
        : u.status && u.status !== 'offline'
          ? u.status
          : undefined;
    scored.push({
      score: matchScore,
      candidate: {
        kind: 'user',
        tag: u.handle,
        label: `@${u.handle}`,
        sub: u.displayName && u.displayName !== u.handle ? u.displayName : roleHint,
        avatarUrl: u.avatarUrl,
        status: u.status,
      },
    });
  }

  // 3. Game sidebar tags (@mk8d, @ssbu, ... — staff & Pakka only)
  if (allowBroadcast && opts.catalogue && opts.catalogue.length > 0) {
    const seenPrimary = new Set<string>();
    for (const game of opts.catalogue) {
      if (game.status !== 'live' && game.status !== 'beta') continue;
      const aliases = gameMentionAliases(game);
      if (aliases.length === 0) continue;
      const primary = aliases[0];
      if (seenPrimary.has(primary)) continue;
      const nameLower = game.name.toLowerCase();
      let score = 0;
      if (!q) {
        score = FALLBACK_TITLE_ALIASES[titleSlug(game.name)] ? 690 : 500;
      } else if (aliases.some((a) => a.startsWith(q))) {
        score = primary.startsWith(q) ? 980 : 940;
      } else if (aliases.some((a) => a.includes(q)) || nameLower.includes(q)) {
        score = 720;
      } else {
        continue;
      }
      seenPrimary.add(primary);
      scored.push({
        score,
        candidate: {
          kind: 'game',
          tag: primary,
          label: `@${primary}`,
          sub: game.console ? `${game.name} · ${game.console}` : game.name,
          badge: 'Sidebar game',
          artUrl: game.art_url || null,
        },
      });
    }
  }

  // 4. Platform sidebar tags (@switch, @wii-u, ... — staff & Pakka only, server-driven)
  if (allowBroadcast) {
    for (const plat of getServerPlatforms(opts.channels ?? [])) {
      const slug = plat.slug.toLowerCase();
      const nameLower = plat.name.toLowerCase();
      let score = 0;
      if (!q) {
        score = 640;
      } else if (slug.startsWith(q)) {
        score = 960;
      } else if (slug.includes(q) || nameLower.includes(q)) {
        score = 700;
      } else {
        continue;
      }
      scored.push({
        score,
        candidate: {
          kind: 'platform',
          tag: slug,
          label: `@${slug}`,
          sub: `${plat.name} sidebar`,
          badge: 'Platform',
          platformIcon: plat.icon,
        },
      });
    }
  }

  // 5. Community channels (@english, @bugs, @staff, ... — staff & Pakka only)
  if (allowBroadcast && opts.channels && opts.channels.length > 0) {
    const seenCh = new Set<string>();
    for (const ch of opts.channels) {
      if (ch.category === 'platforms') continue;
      const slug = ch.name.toLowerCase();
      if (seenCh.has(slug)) continue;
      seenCh.add(slug);
      let score = 0;
      if (!q) {
        score = 600;
      } else if (slug.startsWith(q)) {
        score = 930;
      } else if (slug.includes(q)) {
        score = 680;
      } else {
        continue;
      }
      scored.push({
        score,
        candidate: {
          kind: 'channel',
          tag: ch.name,
          label: `@${ch.name}`,
          sub: ch.description || `#${ch.name}`,
          badge: ch.private ? 'Private channel' : 'Channel',
          privateChannel: ch.private,
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.candidate.label.localeCompare(b.candidate.label));
  return scored.slice(0, limit).map((item) => item.candidate);
}

export interface ResolvedMentionDestination {
  label: string;
  kind: 'dm' | 'group' | 'game' | 'updates' | 'rules' | 'channel';
  route: AppRoute;
}

export function resolveMentionDestination(
  m: MentionItem,
  catalogue: CatalogueGame[],
  isStaff: boolean,
): ResolvedMentionDestination {
  if (m.source === 'dm' && m.peer) {
    return {
      label: m.name ? `DM · ${m.name}` : 'Direct Message',
      kind: 'dm',
      route: { kind: 'dms', peer: m.peer },
    };
  }
  if (m.source === 'group' && m.room) {
    return {
      label: m.name || 'Private Group',
      kind: 'group',
      route: { kind: 'dms', groupId: m.room },
    };
  }
  if (m.source === 'announcement' || m.channel === 'updates') {
    return {
      label: '#updates',
      kind: 'updates',
      route: { kind: 'updates' },
    };
  }
  if (typeof m.game === 'number' && m.game > 0) {
    const game = catalogue.find((g) => g.id === m.game);
    return {
      label: m.name || game?.name || `Game #${m.game}`,
      kind: 'game',
      route: { kind: 'game', gameId: m.game },
    };
  }
  if (m.channel === 'rules') {
    return {
      label: '#rules',
      kind: 'rules',
      route: { kind: 'rules' },
    };
  }
  if (m.channel === 'staff' && isStaff) {
    return {
      label: '#staff',
      kind: 'channel',
      route: { kind: 'staff', tool: 'staff-chat' },
    };
  }
  if (m.channel) {
    return {
      label: `#${m.channel}`,
      kind: 'channel',
      route: { kind: 'channel', channel: m.channel },
    };
  }
  return {
    label: m.name || 'Community',
    kind: 'updates',
    route: { kind: 'updates' },
  };
}

export function formatMentionTargetLabel(
  target: string | undefined,
  gameIndex: Map<string, CatalogueGame>,
): { text: string; isEveryone: boolean } | null {
  const clean = (target || '').trim();
  if (!clean) return null;
  const lower = clean.toLowerCase().replace(/^@+/, '');
  if (lower === 'everyone') {
    return { text: '@everyone', isEveryone: true };
  }
  if (gameIndex.has(lower) || findPlatformMentionSlug(lower) !== null) {
    return { text: `@${lower} · sidebar`, isEveryone: false };
  }
  return { text: `@${lower}`, isEveryone: false };
}
