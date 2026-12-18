import type { RewardsSnapshot } from '../api/types';

export interface PakkaSticker {
  id: string;
  label: string;
  keywords: string[];
  src: string;
  fallbackSrc: string;
}

export const PAKKA_STICKERS: PakkaSticker[] = [
  { id: 'pakka-wave', label: 'Wave', keywords: ['hi', 'hello', 'hey', 'welcome', 'wave'], src: './stickers/pakka-wave.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-wave.png' },
  { id: 'pakka-gg', label: 'GG', keywords: ['gg', 'good game', 'thumbs up', 'nice', 'well played'], src: './stickers/pakka-gg.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-gg.png' },
  { id: 'pakka-hype', label: 'Hype', keywords: ['hype', 'excited', 'cheer', 'yes', 'lets go', 'poggers'], src: './stickers/pakka-hype.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-hype.png' },
  { id: 'pakka-laugh', label: 'Laugh', keywords: ['lol', 'lmao', 'haha', 'laugh', 'funny', 'joy'], src: './stickers/pakka-laugh.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-laugh.png' },
  { id: 'pakka-love', label: 'Love', keywords: ['love', 'heart', 'cute', 'thanks', 'uwu'], src: './stickers/pakka-love.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-love.png' },
  { id: 'pakka-think', label: 'Think', keywords: ['think', 'hmm', 'wonder', 'curious', 'why'], src: './stickers/pakka-think.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-think.png' },
  { id: 'pakka-shock', label: 'Shock', keywords: ['shock', 'omg', 'whoa', 'wow', 'surprise', 'wait'], src: './stickers/pakka-shock.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-shock.png' },
  { id: 'pakka-cry', label: 'Cry', keywords: ['cry', 'sad', 'rip', 'tear', 'loss', 'oof'], src: './stickers/pakka-cry.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-cry.png' },
  { id: 'pakka-sleep', label: 'Sleep', keywords: ['sleep', 'zzz', 'tired', 'gn', 'good night', 'brb'], src: './stickers/pakka-sleep.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-sleep.png' },
  { id: 'pakka-cool', label: 'Cool', keywords: ['cool', 'sunglasses', 'pro', 'clutch', 'smooth'], src: './stickers/pakka-cool.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-cool.png' },
  { id: 'pakka-race', label: 'Race', keywords: ['race', 'kart', 'mk8', 'mk8d', 'fast', 'drive', 'vroom'], src: './stickers/pakka-race.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-race.png' },
  { id: 'pakka-trophy', label: 'Trophy', keywords: ['trophy', 'win', 'winner', 'champion', 'cup', 'first'], src: './stickers/pakka-trophy.png', fallbackSrc: 'https://openpak.org/static/stickers/pakka-trophy.png' },
];

export const STICKER_TOKEN_RE = /\[\[sticker:(pakka-[a-z0-9-]+|reward:[a-z0-9][a-z0-9_-]{1,63})\]\]/g;
export const STANDALONE_STICKER_RE = /^\s*\[\[sticker:(pakka-[a-z0-9-]+|reward:[a-z0-9][a-z0-9_-]{1,63})\]\]\s*$/;

const PAKKA_BY_ID = new Map(PAKKA_STICKERS.map((s) => [s.id, s]));

export function formatStickerToken(id: string): string {
  return `[[sticker:${id}]]`;
}

export interface ResolvedSticker {
  id: string;
  label: string;
  src: string;
  fallbackSrc?: string;
}

export function resolveStickerAsset(tokenId: string, baseUrl = 'https://openpak.org'): ResolvedSticker | null {
  const clean = (tokenId || '').trim();
  const builtIn = PAKKA_BY_ID.get(clean);
  if (builtIn) {
    return {
      id: builtIn.id,
      label: `Pakka ${builtIn.label}`,
      src: builtIn.src,
      fallbackSrc: builtIn.fallbackSrc,
    };
  }
  if (clean.startsWith('reward:')) {
    const itemId = clean.slice('reward:'.length);
    if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(itemId)) return null;
    const origin = baseUrl.replace(/\/+$/, '');
    return {
      id: clean,
      label: itemId.replace(/[-_]+/g, ' '),
      src: `${origin}/account/rewards/preview/${encodeURIComponent(itemId)}`,
    };
  }
  return null;
}

export interface RewardStickerOption {
  tokenId: string;
  itemId: string;
  label: string;
  kind: string;
  src: string;
}

export function extractRewardsStickers(
  snapshot: RewardsSnapshot | null,
  baseUrl = 'https://openpak.org',
): RewardStickerOption[] {
  if (!snapshot || !Array.isArray(snapshot.mine)) return [];
  const origin = baseUrl.replace(/\/+$/, '');
  const allowedKinds = new Set(['sticker', 'profile_icon', 'badge']);
  const priority: Record<string, number> = { sticker: 0, profile_icon: 1, badge: 2 };
  const seen = new Set<string>();
  const collected: RewardStickerOption[] = [];

  for (const group of snapshot.mine) {
    const groupKind = String(group.kind || '').toLowerCase();
    for (const item of group.items ?? []) {
      const itemId = String(item.id || '').trim().toLowerCase();
      if (!itemId || seen.has(itemId) || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(itemId)) continue;
      const kind = String(item.kind || groupKind || '').toLowerCase();
      if (!allowedKinds.has(kind)) continue;
      seen.add(itemId);
      const rawImg = typeof item.img === 'string' && item.img.trim() ? item.img.trim() : `/account/rewards/preview/${encodeURIComponent(itemId)}`;
      const src = rawImg.startsWith('/') ? `${origin}${rawImg}` : rawImg;
      collected.push({
        tokenId: `reward:${itemId}`,
        itemId,
        label: item.name || itemId,
        kind,
        src,
      });
    }
  }

  collected.sort((a, b) => {
    const pa = priority[a.kind] ?? 9;
    const pb = priority[b.kind] ?? 9;
    if (pa !== pb) return pa - pb;
    return a.label.localeCompare(b.label);
  });
  return collected;
}
