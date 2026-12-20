import type { CommunityChannel } from '../api/types';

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
] as const;

const HELP_CHANNEL_SET = new Set<string>(HELP_CHANNEL_SLUGS);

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
};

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

export function isHelpChannel(name: string, category?: string): boolean {
  const lower = (name || '').trim().toLowerCase();
  if (!lower || lower === 'bugs' || lower === 'suggestions' || lower === 'development') return false;
  return category === 'troubleshooting' || category === 'support' || HELP_CHANNEL_SET.has(lower);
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
