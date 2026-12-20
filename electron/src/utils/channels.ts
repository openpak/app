import type { CommunityChannel } from '../api/types';
import { PLATFORM_CATALOGUE } from '../components/BrandIcons';

export interface PlatformInfo {
  slug: string;
  name: string;
  icon: string;
}

/**
 * Legacy fallback help slugs used only when a server channel payload omits `category`.
 * Live servers tag all help channels with `category: 'support'` (or `'troubleshooting'`),
 * so newly added server help channels work automatically without an app release.
 */
export const HELP_CHANNEL_SLUGS = [
  'help',
  'ayuda',
  'ajuda',
  'aide',
  'hilfe',
  'aiuto',
  'ヘルプ',
  '도움말',
  'pomoc',
  'hulp',
  'помощь',
] as const;

const HELP_CHANNEL_SET = new Set<string>(HELP_CHANNEL_SLUGS);

/**
 * Optional friendly display labels for localized help channels.
 * Any new server help channel not listed here falls back cleanly to its own name.
 */
export const HELP_CHANNEL_LABELS: Record<string, string> = {
  help: 'English / Global',
  ayuda: 'Español',
  ajuda: 'Português',
  aide: 'Français',
  hilfe: 'Deutsch',
  aiuto: 'Italiano',
  'ヘルプ': '日本語',
  '도움말': '한국어',
  pomoc: 'Polski',
  hulp: 'Nederlands',
  'помощь': 'Русский',
};

const PLATFORM_META_BY_SLUG = new Map<string, PlatformInfo>(
  PLATFORM_CATALOGUE.map((p) => [p.slug.toLowerCase(), p]),
);

const COMMUNITY_EXCLUDED = new Set([
  'updates',
  'rules',
  'welcome',
  'status',
  'development',
  'staff',
  'mario-kart',
  'splatoon',
  'minecraft',
  'openmaker',
  'bugs',
  'suggestions',
  ...HELP_CHANNEL_SLUGS,
]);

export function normalizePlatformSlug(raw: string): string {
  const lower = (raw || '').trim().toLowerCase();
  if (lower === 'wiiu') return 'wii-u';
  if (lower === 'xbox360' || lower === 'x360') return 'xbox-360';
  return lower;
}

function formatSlugLabel(slug: string): string {
  const clean = slug.trim();
  if (!clean) return slug;
  return clean
    .replace(/[-_]+/g, ' ')
    .replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase());
}

/**
 * Resolves display metadata for any platform channel slug.
 * Known consoles use bundled icons & canonical names; any newly added server
 * platform automatically gets a formatted display name and generic console icon.
 */
export function resolvePlatformInfo(slug: string, channel?: CommunityChannel): PlatformInfo {
  const canonical = normalizePlatformSlug(slug);
  const meta = PLATFORM_META_BY_SLUG.get(canonical);
  if (meta) return meta;
  return {
    slug: canonical,
    name: formatSlugLabel(channel?.name || canonical),
    icon: './consoles/generic-dark.svg',
  };
}

/**
 * Returns every public platform channel served by the backend, falling back
 * to bundled display defaults only before the first channel snapshot arrives.
 */
export function getServerPlatforms(channels: CommunityChannel[]): PlatformInfo[] {
  const serverPlatforms = channels.filter((c) => c.category === 'platforms' && !c.private);
  if (serverPlatforms.length === 0) {
    return PLATFORM_CATALOGUE;
  }
  const seen = new Set<string>();
  const out: PlatformInfo[] = [];
  for (const ch of serverPlatforms) {
    const canonical = normalizePlatformSlug(ch.name);
    if (!canonical || seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(resolvePlatformInfo(canonical, ch));
  }
  return out;
}

export function isPlatformChannel(slug: string, channels: CommunityChannel[] = []): boolean {
  const canonical = normalizePlatformSlug(slug);
  if (!canonical) return false;
  const matched = channels.find((c) => normalizePlatformSlug(c.name) === canonical);
  if (matched) return matched.category === 'platforms';
  return PLATFORM_META_BY_SLUG.has(canonical);
}

export function isHelpChannel(name: string, category?: string): boolean {
  const lower = (name || '').trim().toLowerCase();
  if (!lower || lower === 'bugs' || lower === 'suggestions' || lower === 'development') return false;
  return category === 'troubleshooting' || category === 'support' || HELP_CHANNEL_SET.has(lower);
}

export function formatHelpChannelLabel(channel: Pick<CommunityChannel, 'name'> | string): string {
  const name = typeof channel === 'string' ? channel : channel.name;
  const lower = (name || '').trim().toLowerCase();
  return HELP_CHANNEL_LABELS[lower] || formatSlugLabel(name);
}

export function isCommunityChannel(ch: CommunityChannel): boolean {
  if (ch.private || ch.category !== 'community') return false;
  return !COMMUNITY_EXCLUDED.has(ch.name.toLowerCase());
}

/**
 * Picks the always-on global channel under Community:
 * prefers `#global` when present on the server, falling back to `#general` or `#english`.
 */
export function resolveGlobalChannelName(channels: CommunityChannel[]): string | null {
  const community = channels.filter(isCommunityChannel);
  if (community.length === 0) return null;
  for (const preferred of ['global', 'general', 'english']) {
    const found = community.find((c) => c.name.toLowerCase() === preferred);
    if (found) return found.name;
  }
  return community[0].name;
}
