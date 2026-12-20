import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import type { RewardsItem, RewardsSnapshot } from '../api/types';

function makeRichShopSnapshot(): RewardsSnapshot {
  const iconPack = (prefix: string, count: number, pack: string, packSlug: string, price: number): RewardsItem[] =>
    Array.from({ length: count }, (_, idx) => ({
      id: `${prefix}-${idx + 1}`,
      kind: 'profile_icon',
      kind_label: 'Profile icon',
      name: `${pack} Icon ${idx + 1}`,
      description: `Part of the ${pack}.`,
      img: `/account/rewards/preview/${prefix}-${idx + 1}`,
      price,
      need: price > 200 ? price - 200 : 0,
      after: 200 - price,
      affordable: price <= 200,
      pack,
      pack_slug: packSlug,
    }));

  const dstItems: RewardsItem[] = Array.from({ length: 30 }, (_, idx) => {
    const isStarter = idx < 15;
    return {
      id: `dst-pack-${idx + 1}`,
      kind: 'game_cosmetic',
      kind_label: 'Game item',
      name: isStarter ? `Starter Pack ${idx + 1}` : `Complete Victorian Chest ${idx - 14}`,
      description: '',
      img: '/titles/icon/010090100E334000',
      price: 80,
      need: 0,
      after: 120,
      affordable: true,
      where: "Don't Starve Together, Switch",
      slot: 'pack',
      rarity: isStarter ? 'epic' : 'rare',
    };
  });

  const stumbleItems: RewardsItem[] = [
    {
      id: 'sg-skin-1',
      kind: 'game_cosmetic',
      kind_label: 'Game item',
      name: 'Blue Runner',
      description: '',
      img: '/titles/icon/0100A9E01AE9A000',
      price: 30,
      need: 0,
      after: 170,
      affordable: true,
      where: 'Stumble Guys, Switch',
      slot: 'skin',
      rarity: 'common',
    },
    {
      id: 'sg-emote-1',
      kind: 'game_cosmetic',
      kind_label: 'Game item',
      name: 'Cheer Emote',
      description: '',
      img: '/titles/icon/0100A9E01AE9A000',
      price: 30,
      need: 0,
      after: 170,
      affordable: true,
      where: 'Stumble Guys, Switch',
      slot: 'emote',
      rarity: 'rare',
    },
  ];

  const fallGuysItems: RewardsItem[] = [
    {
      id: 'fg-col-1',
      kind: 'game_cosmetic',
      kind_label: 'Game item',
      name: 'Tangerine Colour',
      description: '',
      img: '/titles/icon/0100FALLGUYS0000',
      price: 40,
      need: 0,
      after: 160,
      affordable: true,
      where: 'Fall Guys, Switch',
      slot: 'colour',
    },
  ];

  return {
    balance: 200,
    today_points: 4,
    today_cap: 8,
    today_percent: 50,
    owned: 1,
    ready: 0,
    affordable: 46,
    badge: {
      kind: 'badge',
      label: 'Badge',
      id: 'badge-founder',
      name: 'Founder',
      img: '/account/rewards/preview/badge-founder',
    },
    slots: [],
    ready_tiles: [],
    tiles: [],
    done: [],
    ledger: [],
    shop: [
      {
        kind: 'badge',
        label: 'Badges',
        items: [
          {
            id: 'badge-launch-season',
            kind: 'badge',
            kind_label: 'Badge',
            name: 'Launch Season',
            description: 'Seasonal emblem.',
            img: '/account/rewards/preview/badge-launch-season',
            price: 100,
            affordable: true,
          },
        ],
      },
      {
        kind: 'profile_icon',
        label: 'Profile Icons',
        items: [
          ...iconPack('ico-classic', 4, 'Classics', 'classics', 150),
          ...iconPack('ico-snacks', 8, 'Snacks Pack', 'snacks-pack', 150),
          ...iconPack('ico-switch', 8, 'Switch Era: Party Pack', 'switch-era-party-pack', 450),
        ],
      },
      {
        kind: 'theme',
        label: 'Themes',
        wide: true,
        items: [
          {
            id: 'theme-harbor',
            kind: 'theme',
            kind_label: 'Theme',
            name: 'Harbor',
            description: 'Deep sea accent.',
            img: '/account/rewards/preview/theme-harbor',
            wide: true,
            price: 400,
            affordable: false,
          },
          {
            id: 'theme-era-switch',
            kind: 'theme',
            kind_label: 'Theme',
            name: 'Switch Era',
            description: 'Red and blue split.',
            img: '/account/rewards/preview/theme-era-switch',
            wide: true,
            price: 650,
            affordable: false,
          },
          {
            id: 'theme-kart',
            kind: 'theme',
            kind_label: 'Theme',
            name: 'Kart',
            description: 'Amber racing.',
            img: '/account/rewards/preview/theme-kart',
            wide: true,
            price: 600,
            affordable: false,
          },
          {
            id: 'theme-game-island',
            kind: 'theme',
            kind_label: 'Theme',
            name: 'Island Breeze',
            description: 'Tropical seafoam.',
            img: '/account/rewards/preview/theme-game-island',
            wide: true,
            price: 600,
            affordable: false,
          },
          {
            id: 'theme-mood-synthwave',
            kind: 'theme',
            kind_label: 'Theme',
            name: 'Synthwave',
            description: 'Midnight plum.',
            img: '/account/rewards/preview/theme-mood-synthwave',
            wide: true,
            price: 650,
            affordable: false,
          },
        ],
      },
      {
        kind: 'game_cosmetic',
        label: "Don't Starve Together",
        game: 'dst',
        game_img: '/titles/icon/010090100E334000',
        items: dstItems,
      },
      {
        kind: 'game_cosmetic',
        label: 'Stumble Guys',
        game: 'stumble-guys',
        game_img: '/titles/icon/0100A9E01AE9A000',
        items: stumbleItems,
      },
      {
        kind: 'game_cosmetic',
        label: 'Fall Guys',
        game: 'fall-guys',
        game_img: '/titles/icon/0100FALLGUYS0000',
        items: fallGuysItems,
      },
    ],
    upcoming: [
      {
        id: 'badge-winter-2026',
        kind: 'badge',
        kind_label: 'Badge',
        name: 'Winter 2026',
        description: 'Seasonal reward.',
        img: '/account/rewards/preview/badge-winter-2026',
        price: 100,
        soon: true,
        when: 'Coming 1 Dec',
      },
    ],
    mine: [],
  };
}

async function openShopTab(snapshot: RewardsSnapshot) {
  const demo = new DemoOpenPakClient();
  vi.spyOn(demo, 'getRewards').mockResolvedValue(snapshot);
  render(<App clientOverride={demo} />);

  await waitFor(() => {
    expect(screen.getAllByText('Rewards').length).toBeGreaterThan(0);
  });
  fireEvent.click(screen.getAllByText('Rewards')[0]);

  await waitFor(() => {
    expect(screen.getByRole('tab', { name: /Shop/i })).toBeInTheDocument();
  });
  fireEvent.click(screen.getByRole('tab', { name: /Shop/i }));

  return screen.findByLabelText('Shop categories');
}

describe('Rewards Shop categories drill-down', () => {
  it('renders Profile & App and per-game top-level categories on Shop root without dumping all items', async () => {
    const grid = await openShopTab(makeRichShopSnapshot());

    expect(within(grid).getByText(/Profile & App · 3/i)).toBeInTheDocument();
    expect(within(grid).getByText('Badges')).toBeInTheDocument();
    expect(within(grid).getByText('Profile Icons')).toBeInTheDocument();
    expect(within(grid).getByText('Themes')).toBeInTheDocument();

    expect(within(grid).getByText(/Games · 3/i)).toBeInTheDocument();
    expect(within(grid).getByText("Don't Starve Together")).toBeInTheDocument();
    expect(within(grid).getByText('Fall Guys')).toBeInTheDocument();
    expect(within(grid).getByText('Stumble Guys')).toBeInTheDocument();
    expect(within(grid).queryByText('Game items')).not.toBeInTheDocument();

    expect(screen.queryByText('Starter Pack 1')).not.toBeInTheDocument();
    expect(screen.queryByText('Snacks Pack Icon 1')).not.toBeInTheDocument();
    expect(screen.getByText('Winter 2026')).toBeInTheDocument();
  });

  it('drills into Profile Icons subcategories and supports View all + breadcrumbs', async () => {
    const grid = await openShopTab(makeRichShopSnapshot());
    fireEvent.click(within(grid).getByRole('button', { name: /Profile Icons/i }));

    const subsGrid = await screen.findByLabelText('Profile Icons subcategories');
    expect(within(subsGrid).getByText('Classics')).toBeInTheDocument();
    expect(within(subsGrid).getByText('Snacks Pack')).toBeInTheDocument();
    expect(within(subsGrid).getByText('Switch Era: Party Pack')).toBeInTheDocument();

    fireEvent.click(within(subsGrid).getByRole('button', { name: /Snacks Pack/i }));
    await waitFor(() => {
      expect(screen.getByText('Snacks Pack Icon 1')).toBeInTheDocument();
      expect(screen.queryByText('Switch Era: Party Pack Icon 1')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Profile Icons' }));
    const backSubs = await screen.findByLabelText('Profile Icons subcategories');
    expect(within(backSubs).getByText('Classics')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /View all 20/i }));
    await waitFor(() => {
      expect(screen.getByText('Classics Icon 1')).toBeInTheDocument();
      expect(screen.getByText('Switch Era: Party Pack Icon 1')).toBeInTheDocument();
    });
  });

  it('drills into per-game top-level categories, subcategories, pagination, and rarity chips', async () => {
    const grid = await openShopTab(makeRichShopSnapshot());
    fireEvent.click(within(grid).getByRole('button', { name: /Don't Starve Together/i }));

    const dstSubs = await screen.findByLabelText("Don't Starve Together subcategories");
    expect(within(dstSubs).getByText('Starter Packs')).toBeInTheDocument();
    expect(within(dstSubs).getByText('Victorian')).toBeInTheDocument();

    fireEvent.click(within(dstSubs).getByRole('button', { name: /Starter Packs/i }));
    await waitFor(() => {
      expect(screen.getByText('Starter Pack 1')).toBeInTheDocument();
      expect(screen.queryByText('Complete Victorian Chest 1')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: "Don't Starve Together" }));
    await screen.findByLabelText("Don't Starve Together subcategories");

    fireEvent.click(screen.getByRole('button', { name: /View all 30/i }));
    await waitFor(() => {
      expect(screen.getByText('Starter Pack 1')).toBeInTheDocument();
      expect(screen.queryByText('Complete Victorian Chest 10')).not.toBeInTheDocument();
      expect(screen.getByText(/Page 1 of 2/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(screen.getByText('Complete Victorian Chest 10')).toBeInTheDocument();
      expect(screen.queryByText('Starter Pack 1')).not.toBeInTheDocument();
      expect(screen.getByText(/Page 2 of 2/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Rare$/i }));
    await waitFor(() => {
      expect(screen.getByText('Complete Victorian Chest 1')).toBeInTheDocument();
      expect(screen.queryByText('Starter Pack 1')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /All categories/i }));
    const rootAgain = await screen.findByLabelText('Shop categories');
    fireEvent.click(within(rootAgain).getByRole('button', { name: /Stumble Guys/i }));

    const sgSubs = await screen.findByLabelText('Stumble Guys subcategories');
    expect(within(sgSubs).getByText('Emotes')).toBeInTheDocument();
    expect(within(sgSubs).getByText('Skins')).toBeInTheDocument();

    fireEvent.click(within(sgSubs).getByRole('button', { name: /Emotes/i }));
    await waitFor(() => {
      expect(screen.getByText('Cheer Emote')).toBeInTheDocument();
      expect(screen.queryByText('Blue Runner')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Skins$/i }));
    await waitFor(() => {
      expect(screen.getByText('Blue Runner')).toBeInTheDocument();
      expect(screen.queryByText('Cheer Emote')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^All$/i }));
    await waitFor(() => {
      expect(screen.getByText('Blue Runner')).toBeInTheDocument();
      expect(screen.getByText('Cheer Emote')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /All categories/i }));
    const rootThird = await screen.findByLabelText('Shop categories');
    fireEvent.click(within(rootThird).getByRole('button', { name: /Fall Guys/i }));
    await waitFor(() => {
      expect(screen.getByText('Tangerine Colour')).toBeInTheDocument();
      expect(screen.queryByLabelText('Fall Guys subcategories')).not.toBeInTheDocument();
    });
  });

  it('drills into Theme subcategories, supports global search, and filters Affordable only', async () => {
    const grid = await openShopTab(makeRichShopSnapshot());
    fireEvent.click(within(grid).getByRole('button', { name: /Themes/i }));

    const themeSubs = await screen.findByLabelText('Themes subcategories');
    expect(within(themeSubs).getByText('OpenPak Palettes')).toBeInTheDocument();
    expect(within(themeSubs).getByText('Game Palettes')).toBeInTheDocument();
    expect(within(themeSubs).getByText('Console Eras')).toBeInTheDocument();
    expect(within(themeSubs).getByText('Mood & Atmosphere')).toBeInTheDocument();

    fireEvent.click(within(themeSubs).getByRole('button', { name: /Game Palettes/i }));
    await waitFor(() => {
      expect(screen.getByText('Kart')).toBeInTheDocument();
      expect(screen.getByText('Island Breeze')).toBeInTheDocument();
      expect(screen.queryByText('Harbor')).not.toBeInTheDocument();
      expect(screen.queryByText('Synthwave')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Themes$/i }));
    const themeSubsAgain = await screen.findByLabelText('Themes subcategories');
    fireEvent.click(within(themeSubsAgain).getByRole('button', { name: /Mood & Atmosphere/i }));
    await waitFor(() => {
      expect(screen.getByText('Synthwave')).toBeInTheDocument();
      expect(screen.queryByText('Harbor')).not.toBeInTheDocument();
      expect(screen.queryByText('Island Breeze')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Themes$/i }));
    const themeSubsThird = await screen.findByLabelText('Themes subcategories');
    fireEvent.click(within(themeSubsThird).getByRole('button', { name: /Console Eras/i }));
    await waitFor(() => {
      expect(screen.getByText('Switch Era')).toBeInTheDocument();
      expect(screen.queryByText('Harbor')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^All$/i }));
    await waitFor(() => {
      expect(screen.getByText('Harbor')).toBeInTheDocument();
      expect(screen.getByText('Switch Era')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /All categories/i }));
    const searchInput = await screen.findByPlaceholderText(/Search shop items/i);
    fireEvent.change(searchInput, { target: { value: 'Cheer' } });
    await waitFor(() => {
      expect(screen.getByText('Cheer Emote')).toBeInTheDocument();
      expect(screen.queryByText('Launch Season')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await screen.findByLabelText('Shop categories');

    fireEvent.click(screen.getByRole('button', { name: 'Affordable only' }));
    await waitFor(() => {
      expect(screen.getByText('Launch Season')).toBeInTheDocument();
      expect(screen.queryByText('Switch Era: Party Pack Icon 1')).not.toBeInTheDocument();
    });
  });

  it('uses custom 4:3 subcategory banners and falls back to item previews when none exists', async () => {
    const snap = makeRichShopSnapshot();
    for (const grp of snap.shop) {
      if (grp.game === 'dst') {
        for (const it of grp.items ?? []) {
          it.img = `/account/rewards/preview/${it.id}`;
        }
      }
    }
    snap.subcat_art = {
      'game-stumble-guys-emote': '/static/rewards/subcats/game-stumble-guys-emote.webp',
      'game-dst-victorian': '/static/rewards/subcats/game-dst-victorian.webp',
    };
    const grid = await openShopTab(snap);

    // Stumble Guys uses server-provided custom banner for Emotes without hardcoded client slugs
    fireEvent.click(within(grid).getByRole('button', { name: /Stumble Guys/i }));
    const sgSubs = await screen.findByLabelText('Stumble Guys subcategories');
    const emotesBtn = within(sgSubs).getByRole('button', { name: /Emotes/i });
    const emotesImgs = Array.from(emotesBtn.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(emotesImgs).toEqual(['https://openpak.org/static/rewards/subcats/game-stumble-guys-emote.webp']);

    // Don't Starve Together: server subcat_art overrides Victorian, while Starter Packs falls back to item previews
    fireEvent.click(screen.getByRole('button', { name: /All categories/i }));
    const rootAgain = await screen.findByLabelText('Shop categories');
    fireEvent.click(within(rootAgain).getByRole('button', { name: /Don't Starve Together/i }));
    const dstSubs = await screen.findByLabelText("Don't Starve Together subcategories");

    const victorianBtn = within(dstSubs).getByRole('button', { name: /Victorian/i });
    const victorianImgs = Array.from(victorianBtn.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(victorianImgs).toEqual(['https://openpak.org/static/rewards/subcats/game-dst-victorian.webp']);

    const starterBtn = within(dstSubs).getByRole('button', { name: /Starter Packs/i });
    const starterImgs = Array.from(starterBtn.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(starterImgs).toHaveLength(4);
    expect(starterImgs[0]).toContain('/account/rewards/preview/dst-pack-');
  });
});
