import type { RewardsGroup, RewardsItem } from '../api/types';

export const SHOP_PAGE_SIZE = 24;

const ERA_PACK_ORDER = [
  'ds-era',
  '3ds-era',
  'wii-era',
  'wii-u-era',
  'switch-era',
  'ps3-era',
  'ps4-era',
  'ps5-era',
  'xbox-era',
  'xbox-360-era',
] as const;

const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary', 'event'] as const;

const SLOT_CATEGORY_LABELS: Record<string, string> = {
  skin: 'Skins',
  animation: 'Animations',
  emote: 'Emotes',
  footsteps: 'Footsteps',
  colour: 'Colours',
  color: 'Colors',
  pattern: 'Patterns',
  costume: 'Costumes',
  celebration: 'Celebrations',
  faceplate: 'Faceplates',
  hat: 'Hats',
  pet: 'Pets',
  visor: 'Visors',
  nameplate: 'Nameplates',
  nickname: 'Nicknames',
  banner: 'Banners',
  kart: 'Karts',
  wheel: 'Wheels',
  decal: 'Decals',
  paint: 'Paint Jobs',
  sticker: 'Stickers',
  character: 'Characters',
  pack: 'Packs',
  bundle: 'Bundles',
  avatar: 'Avatars',
  head: 'Headgear',
  clothes: 'Clothing',
  shoes: 'Shoes',
  furniture: 'Furniture',
  decor: 'Cabin Decor',
  outfit: 'Outfits',
};

const BUNDLED_SUBCAT_ART_SLUGS = new Set<string>([
  'badge-limited',
  'badge-standard',
  'game-among-us-hat',
  'game-among-us-nameplate',
  'game-among-us-pet',
  'game-among-us-skin',
  'game-among-us-visor',
  'game-astroneer-bundle',
  'game-astroneer-emote',
  'game-astroneer-hat',
  'game-astroneer-mask',
  'game-astroneer-palette',
  'game-astroneer-photo-filter',
  'game-astroneer-suit',
  'game-astroneer-visor',
  'game-fall-guys-colour',
  'game-fall-guys-faceplate',
  'game-fall-guys-lower',
  'game-fall-guys-pattern',
  'game-hello-kitty-island-adventure-decor',
  'game-hello-kitty-island-adventure-furniture',
  'game-hello-kitty-island-adventure-outfit',
  'game-splatoon-2-clothes',
  'game-splatoon-2-head',
  'game-splatoon-2-shoes',
  'game-splatoon-3-clothes',
  'game-splatoon-3-head',
  'game-splatoon-3-shoes',
  'game-stumble-guys-animation',
  'game-stumble-guys-emote',
  'game-stumble-guys-footsteps',
  'game-stumble-guys-skin',
  'game-super-animal-royale-beard',
  'game-super-animal-royale-clothes',
  'game-super-animal-royale-death-explosion',
  'game-super-animal-royale-emote',
  'game-super-animal-royale-hat',
  'game-super-animal-royale-neck',
  'game-super-animal-royale-umbrella',
  'profile-icon-3ds-era-illusion-pack',
  'profile-icon-arcade-pack',
  'profile-icon-classics',
  'profile-icon-critters-2-pack',
  'profile-icon-ds-era-sketchbook-pack',
  'profile-icon-ps3-era-noir-pack',
  'profile-icon-ps4-era-broadcast-pack',
  'profile-icon-ps5-era-science-lab-pack',
  'profile-icon-snacks-pack',
  'profile-icon-switch-era-party-pack',
  'profile-icon-wii-era-sports-pack',
  'profile-icon-wii-u-era-sky-pack',
  'profile-icon-xbox-360-era-band-pack',
  'profile-icon-xbox-era-night-ops-pack',
  'theme-console-eras',
  'theme-game-palettes',
  'theme-moods',
  'theme-palettes',
]);

export function shopSubcatArtSlug(kind: string, gameId: string | undefined, subKey: string): string {
  const sub = slugifyPack(subKey);
  if (!sub) return '';
  if (kind === 'game_cosmetic') {
    const g = slugifyPack(gameId || '');
    return g ? `game-${g}-${sub}` : '';
  }
  const k = slugifyPack(kind);
  return k ? `${k}-${sub}` : '';
}

function resolveSubcatBannerPath(
  kind: string,
  gameId: string | undefined,
  subKey: string,
  subcatArt?: Record<string, string>,
): string | null {
  const slug = shopSubcatArtSlug(kind, gameId, subKey);
  if (!slug) return null;
  if (subcatArt && subcatArt[slug]) return subcatArt[slug];
  if (BUNDLED_SUBCAT_ART_SLUGS.has(slug)) return `/static/rewards/subcats/${slug}.webp`;
  return null;
}

const DST_SURVIVOR_PREFIXES = [
  'wilson ',
  'willow ',
  'wolfgang ',
  'wendy ',
  'wx-78 ',
  'wickerbottom ',
  'woodie ',
  'wes ',
  'maxwell ',
  'wigfrid ',
  'webber ',
  'winona ',
  'warly ',
  'wortox ',
  'wormwood ',
  'wurt ',
  'walter ',
  'wanda ',
];

export type SubCategoryFilterMode = 'pack' | 'slot' | 'rarity' | 'limited';

export interface ShopSubCategory {
  key: string;
  label: string;
  subLabel?: string;
  gameImg?: string;
  wide?: boolean;
  isGame?: boolean;
  filterBy: SubCategoryFilterMode;
  previews: string[];
  items: RewardsItem[];
  slots: string[];
  minPrice: number | null;
  maxPrice: number | null;
  affordable: number;
}

export interface ShopCategory {
  key: string;
  kind: string;
  section: 'core' | 'game';
  label: string;
  subLabel?: string;
  gameId?: string;
  gameImg?: string;
  wide?: boolean;
  isGame?: boolean;
  subCount: number;
  previews: string[];
  items: RewardsItem[];
  groups: RewardsGroup[];
  minPrice: number | null;
  maxPrice: number | null;
  affordable: number;
}

export interface ShopPageSlice<T> {
  items: T[];
  page: number;
  totalPages: number;
  totalItems: number;
}

function slugifyPack(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function classifyDSTPack(name: string): { slug: string; label: string } {
  const lower = name.trim().toLowerCase();
  if (lower.includes('starter pack')) return { slug: 'starter-packs', label: 'Starter Packs' };
  if (lower.includes('wardrobe') || lower.includes('deluxe')) {
    return { slug: 'deluxe-wardrobes', label: 'Deluxe & Wardrobes' };
  }
  if (lower.includes('victorian')) return { slug: 'victorian', label: 'Victorian' };
  if (lower.includes('hallowed') || lower.includes("o'lantern")) {
    return { slug: 'hallowed-nights', label: 'Hallowed Nights' };
  }
  if (lower.includes('costume')) return { slug: 'costumes', label: 'Costumes' };
  if (lower.includes('snowfallen') || lower.includes('merrymaker') || lower.includes('winter')) {
    return { slug: 'winter-snowfallen', label: 'Winter & Snowfallen' };
  }
  if (
    lower.includes('verdant') ||
    lower.includes('spring') ||
    lower.includes('roseate') ||
    lower.includes('rosy')
  ) {
    return { slug: 'verdant-roseate', label: 'Verdant & Roseate' };
  }
  if (lower.includes('moonbound') || lower.includes('lunar')) {
    return { slug: 'moonbound', label: 'Moonbound' };
  }
  if (lower.includes('magmatic') || lower.includes('gladiator')) {
    return { slug: 'forge-gladiator', label: 'Forge & Gladiator' };
  }
  if (lower.includes('triumphant') || lower.includes('shadow') || lower.includes('dark')) {
    return { slug: 'triumphant-shadow', label: 'Triumphant & Shadow' };
  }
  if (lower.includes('archaic')) return { slug: 'archaic', label: 'Archaic' };
  if (lower.includes('guest of honor')) return { slug: 'guest-of-honor', label: 'Guest of Honor' };
  if (lower.includes('swashbuckler') || lower.includes('pirate')) {
    return { slug: 'swashbuckler', label: 'Swashbuckler' };
  }
  if (lower.includes('masquerad')) return { slug: 'masquerader', label: 'Masquerader' };
  if (lower.includes('survivor') || DST_SURVIVOR_PREFIXES.some((p) => lower.startsWith(p))) {
    return { slug: 'survivor-chests', label: 'Survivor Chests' };
  }
  return { slug: 'belongings-packs', label: 'Belongings & Packs' };
}

/**
 * Derive a stable pack or collection slug/label for profile icons, themes, and game items.
 * Uses server-provided pack metadata first, with client fallback parsing for older payloads.
 */
export function deriveItemPack(
  item: RewardsItem,
  gameId?: string,
): { slug: string; label: string } | null {
  if (item.pack_slug && item.pack) {
    return { slug: item.pack_slug, label: item.pack };
  }
  if (item.kind === 'profile_icon') {
    const desc = item.description || '';
    const match = desc.match(/Part of the ([^.]+)\.?/);
    if (match && match[1]) {
      let label = match[1].trim();
      if (label.endsWith(' pack')) {
        label = `${label.slice(0, -5)} Pack`;
      }
      const slug = slugifyPack(label);
      if (slug) return { slug, label };
    }
    return { slug: 'classics', label: 'Classics' };
  }
  if (item.kind === 'theme') {
    if (item.id.startsWith('theme-era-')) {
      return { slug: 'console-eras', label: 'Console Eras' };
    }
    if (
      item.id.startsWith('theme-game-') ||
      item.id === 'theme-kart' ||
      item.id === 'theme-maker' ||
      item.id === 'theme-splat'
    ) {
      return { slug: 'game-palettes', label: 'Game Palettes' };
    }
    if (item.id.startsWith('theme-mood-')) {
      return { slug: 'moods', label: 'Mood & Atmosphere' };
    }
    return { slug: 'palettes', label: 'OpenPak Palettes' };
  }
  if (item.kind === 'game_cosmetic') {
    const lowerGame = (gameId || '').trim().toLowerCase();
    const isDST =
      lowerGame === 'dst' ||
      (item.where || '').toLowerCase().startsWith("don't starve together") ||
      item.id.startsWith('dst-');
    if (isDST) {
      return classifyDSTPack(item.name);
    }
  }
  return null;
}

function packSortRank(slug: string, label: string): [number, number, string] {
  if (slug === 'classics') return [0, 0, ''];
  if (slug === 'palettes') return [0, 0, label.toLowerCase()];
  if (slug === 'game-palettes') return [0, 1, label.toLowerCase()];
  if (slug === 'console-eras') return [0, 2, label.toLowerCase()];
  if (slug === 'moods') return [0, 3, label.toLowerCase()];
  const eraIdx = ERA_PACK_ORDER.findIndex((prefix) => slug.startsWith(prefix));
  if (eraIdx >= 0) return [2, eraIdx, label.toLowerCase()];
  if (slug.includes('-era')) return [2, ERA_PACK_ORDER.length, label.toLowerCase()];
  return [1, 0, label.toLowerCase()];
}

function summarizePrices(items: RewardsItem[]): {
  minPrice: number | null;
  maxPrice: number | null;
  affordable: number;
} {
  let minPrice: number | null = null;
  let maxPrice: number | null = null;
  let affordable = 0;
  for (const it of items) {
    if (typeof it.price === 'number') {
      if (minPrice === null || it.price < minPrice) minPrice = it.price;
      if (maxPrice === null || it.price > maxPrice) maxPrice = it.price;
    }
    if (it.affordable) affordable += 1;
  }
  return { minPrice, maxPrice, affordable };
}

function collectPreviews(
  candidates: Array<string | undefined | null>,
  resolveMediaUrl: (p?: string | null) => string,
  limit: number,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of candidates) {
    if (!raw) continue;
    const url = resolveMediaUrl(raw);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
    if (out.length >= limit) break;
  }
  return out;
}

function deriveGameConsoles(items: RewardsItem[], gameLabel: string): string | undefined {
  for (const it of items) {
    if (!it.where) continue;
    const prefix = `${gameLabel},`;
    if (it.where.startsWith(prefix)) {
      return it.where.slice(prefix.length).trim() || undefined;
    }
    const comma = it.where.indexOf(',');
    if (comma >= 0) {
      return it.where.slice(comma + 1).trim() || undefined;
    }
  }
  return undefined;
}

export function formatSlotLabel(slot: string): string {
  return slot
    .split(/[_-\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function formatSlotCategoryLabel(slot: string): string {
  const clean = slot.trim().toLowerCase();
  return SLOT_CATEGORY_LABELS[clean] || formatSlotLabel(slot);
}

export function formatRarityLabel(rarity: string): string {
  return formatSlotLabel(rarity);
}

export function collectRarities(items: RewardsItem[]): string[] {
  const have = new Set<string>();
  for (const it of items) {
    const r = (it.rarity || '').trim().toLowerCase();
    if (r) have.add(r);
  }
  const out: string[] = [];
  for (const r of RARITY_ORDER) {
    if (have.has(r)) {
      out.push(r);
      have.delete(r);
    }
  }
  const rest = Array.from(have).sort();
  return [...out, ...rest];
}

export function formatPriceRange(minPrice: number | null, maxPrice: number | null): string {
  if (minPrice === null) return '';
  if (maxPrice !== null && maxPrice > minPrice) {
    return `${minPrice.toLocaleString()}–${maxPrice.toLocaleString()} pts`;
  }
  return `${minPrice.toLocaleString()} pts`;
}

function buildCategorySubs(
  category: Pick<ShopCategory, 'kind' | 'gameId' | 'gameImg' | 'wide' | 'isGame' | 'items'>,
  resolveMediaUrl: (p?: string | null) => string,
  subcatArt?: Record<string, string>,
): ShopSubCategory[] {
  const { items, kind, gameId, gameImg, wide, isGame } = category;

  const makeSub = (
    key: string,
    label: string,
    filterBy: SubCategoryFilterMode,
    subItems: RewardsItem[],
  ): ShopSubCategory => {
    const { minPrice, maxPrice, affordable } = summarizePrices(subItems);
    const slotSet = new Set(subItems.map((it) => it.slot).filter((s): s is string => Boolean(s)));
    const bannerPath = resolveSubcatBannerPath(kind, gameId, key, subcatArt);
    const bannerUrl = bannerPath ? resolveMediaUrl(bannerPath) : '';
    let previews: string[];
    let useWide = Boolean(wide);
    let useGameStyle = false;
    if (bannerUrl) {
      previews = [bannerUrl];
      useWide = false;
      useGameStyle = false;
    } else {
      const previewLimit = wide ? 2 : 4;
      const itemPreviews = collectPreviews(
        subItems.map((it) => it.img),
        resolveMediaUrl,
        previewLimit,
      );
      if (itemPreviews.length > 0) {
        previews = itemPreviews;
      } else if (isGame) {
        previews = collectPreviews([gameImg], resolveMediaUrl, 1);
        useGameStyle = true;
      } else {
        previews = [];
      }
    }
    return {
      key,
      label,
      gameImg: isGame ? gameImg : undefined,
      wide: useWide,
      isGame: useGameStyle,
      filterBy,
      previews,
      items: subItems,
      slots: Array.from(slotSet).sort(),
      minPrice,
      maxPrice,
      affordable,
    };
  };

  if (isGame) {
    const bySlot = new Map<string, RewardsItem[]>();
    for (const it of items) {
      const sl = (it.slot || '').trim().toLowerCase();
      if (!sl) continue;
      const list = bySlot.get(sl);
      if (list) list.push(it);
      else bySlot.set(sl, [it]);
    }
    if (bySlot.size >= 2) {
      return Array.from(bySlot.entries())
        .sort(([a], [b]) => formatSlotCategoryLabel(a).localeCompare(formatSlotCategoryLabel(b)))
        .map(([sl, subItems]) => makeSub(sl, formatSlotCategoryLabel(sl), 'slot', subItems));
    }

    const byPack = new Map<string, { label: string; items: RewardsItem[] }>();
    for (const it of items) {
      const pack = deriveItemPack(it, gameId);
      if (!pack) continue;
      const entry = byPack.get(pack.slug);
      if (entry) entry.items.push(it);
      else byPack.set(pack.slug, { label: pack.label, items: [it] });
    }
    if (byPack.size >= 2) {
      return Array.from(byPack.entries())
        .sort(([sa, va], [sb, vb]) => {
          if (sa === 'belongings-packs') return 1;
          if (sb === 'belongings-packs') return -1;
          return va.label.localeCompare(vb.label);
        })
        .map(([slug, data]) => makeSub(slug, data.label, 'pack', data.items));
    }

    if (items.length >= 12) {
      const rarities = collectRarities(items);
      if (rarities.length >= 2) {
        return rarities.map((r) =>
          makeSub(
            r,
            formatRarityLabel(r),
            'rarity',
            items.filter((it) => (it.rarity || '').trim().toLowerCase() === r),
          ),
        );
      }
    }
    return [];
  }

  const byPack = new Map<string, { label: string; items: RewardsItem[] }>();
  for (const it of items) {
    const pack = deriveItemPack(it, gameId);
    if (!pack) continue;
    const entry = byPack.get(pack.slug);
    if (entry) entry.items.push(it);
    else byPack.set(pack.slug, { label: pack.label, items: [it] });
  }
  if (byPack.size >= 2) {
    return Array.from(byPack.entries())
      .sort(([sa, va], [sb, vb]) => {
        const [ga, ea, la] = packSortRank(sa, va.label);
        const [gb, eb, lb] = packSortRank(sb, vb.label);
        if (ga !== gb) return ga - gb;
        if (ea !== eb) return ea - eb;
        return la.localeCompare(lb);
      })
      .map(([slug, data]) => makeSub(slug, data.label, 'pack', data.items));
  }

  if (kind === 'badge') {
    const limited = items.filter((it) => Boolean(it.limited));
    const standard = items.filter((it) => !it.limited);
    if (limited.length > 0 && standard.length > 0) {
      return [
        makeSub('limited', 'Limited', 'limited', limited),
        makeSub('standard', 'Standard', 'limited', standard),
      ];
    }
  }

  return [];
}

/**
 * Group top-level shop shelves into distinct category cards: Profile & App categories
 * (Badges, Profile Icons, Themes, etc.) plus each supported game as its own top-level category.
 */
export function buildShopCategories(
  shop: RewardsGroup[],
  resolveMediaUrl: (p?: string | null) => string,
  subcatArt?: Record<string, string>,
): ShopCategory[] {
  const coreByKind = new Map<string, RewardsGroup[]>();
  const gameGroups: RewardsGroup[] = [];
  for (const g of shop) {
    const k = g.kind || 'other';
    if (k === 'game_cosmetic') {
      if ((g.items ?? []).length > 0) gameGroups.push(g);
      continue;
    }
    const list = coreByKind.get(k);
    if (list) list.push(g);
    else coreByKind.set(k, [g]);
  }

  const coreOut: ShopCategory[] = [];
  for (const [kind, groups] of coreByKind.entries()) {
    const items = groups.flatMap((g) => g.items ?? []);
    if (items.length === 0) continue;
    const wide = kind === 'theme' || groups.some((g) => Boolean(g.wide));
    const label = groups[0].label || items[0]?.kind_label || kind;
    const { minPrice, maxPrice, affordable } = summarizePrices(items);
    const previews = collectPreviews(
      items.map((it) => it.img),
      resolveMediaUrl,
      wide ? 2 : 4,
    );
    const subs = buildCategorySubs({ kind, wide, isGame: false, items }, resolveMediaUrl, subcatArt);
    let subLabel: string | undefined;
    if (subs.length >= 2) {
      if (kind === 'profile_icon') subLabel = `${subs.length} packs`;
      else if (kind === 'theme') subLabel = `${subs.length} collections`;
      else subLabel = `${subs.length} subcategories`;
    }
    coreOut.push({
      key: kind,
      kind,
      section: 'core',
      label,
      subLabel,
      wide,
      isGame: false,
      subCount: subs.length,
      previews,
      items,
      groups,
      minPrice,
      maxPrice,
      affordable,
    });
  }

  const gameOut: ShopCategory[] = [];
  const sortedGames = [...gameGroups].sort((a, b) => a.label.localeCompare(b.label));
  for (const grp of sortedGames) {
    const items = grp.items ?? [];
    if (items.length === 0) continue;
    const gameId = grp.game || slugifyPack(grp.label) || 'game';
    const { minPrice, maxPrice, affordable } = summarizePrices(items);
    const previews = collectPreviews([grp.game_img, items[0]?.img], resolveMediaUrl, 1);
    const subs = buildCategorySubs(
      { kind: 'game_cosmetic', gameId, gameImg: grp.game_img, isGame: true, items },
      resolveMediaUrl,
      subcatArt,
    );
    const consoles = deriveGameConsoles(items, grp.label);
    let subLabel = consoles;
    if (subs.length >= 2) {
      const summary =
        subs[0].filterBy === 'pack' ? `${subs.length} collections` : `${subs.length} subcategories`;
      subLabel = consoles ? `${consoles} · ${summary}` : summary;
    }
    gameOut.push({
      key: `game:${gameId}`,
      kind: 'game_cosmetic',
      section: 'game',
      label: grp.label,
      subLabel,
      gameId,
      gameImg: grp.game_img,
      isGame: true,
      subCount: subs.length,
      previews,
      items,
      groups: [grp],
      minPrice,
      maxPrice,
      affordable,
    });
  }

  return [...coreOut, ...gameOut];
}

/**
 * Build subcategory cards inside a chosen top-level category (slots/collections for games,
 * packs for profile icons, collections for themes).
 */
export function buildShopSubCategories(
  category: ShopCategory,
  resolveMediaUrl: (p?: string | null) => string,
  subcatArt?: Record<string, string>,
): ShopSubCategory[] {
  return buildCategorySubs(category, resolveMediaUrl, subcatArt);
}

export function shouldDrillIntoSubCategories(
  _category: ShopCategory,
  subs: ShopSubCategory[],
): boolean {
  return subs.length >= 2;
}

export function itemMatchesSubCategory(
  item: RewardsItem,
  sub: ShopSubCategory,
  gameId?: string,
): boolean {
  switch (sub.filterBy) {
    case 'slot':
      return (item.slot || '').trim().toLowerCase() === sub.key;
    case 'pack':
      return deriveItemPack(item, gameId)?.slug === sub.key;
    case 'rarity':
      return (item.rarity || '').trim().toLowerCase() === sub.key;
    case 'limited':
      return sub.key === 'limited' ? Boolean(item.limited) : !item.limited;
  }
}

export function filterShopItems(
  items: RewardsItem[],
  query: string,
  affordableOnly: boolean,
  slot = '',
  rarity = '',
): RewardsItem[] {
  const q = query.trim().toLowerCase();
  const targetSlot = slot.trim().toLowerCase();
  const targetRarity = rarity.trim().toLowerCase();
  return items.filter((it) => {
    if (affordableOnly && !it.affordable) return false;
    if (targetSlot && (it.slot || '').trim().toLowerCase() !== targetSlot) return false;
    if (targetRarity && (it.rarity || '').trim().toLowerCase() !== targetRarity) return false;
    if (!q) return true;
    const pack = deriveItemPack(it);
    const fields = [it.name, it.description, it.kind_label, it.where, it.slot, it.rarity, pack?.label];
    return fields.some((f) => Boolean(f && f.toLowerCase().includes(q)));
  });
}

export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize = SHOP_PAGE_SIZE,
): ShopPageSlice<T> {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: safePage,
    totalPages,
    totalItems,
  };
}
