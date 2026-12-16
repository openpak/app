import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import type { RewardsSnapshot } from '../api/types';

function makeBadgeSnapshot(
  equippedId: 'badge-founder' | 'badge-kart-25' | 'badge-turf-25' | '',
): RewardsSnapshot {
  const catalog = {
    'badge-founder': {
      kind: 'badge',
      label: 'Badge',
      id: 'badge-founder',
      name: 'Founder',
      img: '/account/rewards/preview/badge-founder',
    },
    'badge-kart-25': {
      kind: 'badge',
      label: 'Badge',
      id: 'badge-kart-25',
      name: 'Kart Sessions · Bronze',
      img: '/account/rewards/preview/badge-kart-25',
    },
    'badge-turf-25': {
      kind: 'badge',
      label: 'Badge',
      id: 'badge-turf-25',
      name: 'Turf · Silver',
      img: '/account/rewards/preview/badge-turf-25',
    },
  } as const;

  const current = equippedId ? catalog[equippedId] : undefined;

  return {
    balance: 1450,
    today_points: 180,
    today_cap: 300,
    today_percent: 60,
    play_time: '2 h 15 min',
    owned: 2,
    ready: 0,
    affordable: 0,
    badge: current,
    slots: current
      ? [{ kind: 'badge', label: 'Badge', id: current.id, name: current.name, img: current.img }]
      : [],
    ready_tiles: [],
    tiles: [],
    done: [],
    ledger: [],
    shop: [],
    upcoming: [],
    mine: [
      {
        kind: 'badge',
        label: 'Profile Badges',
        items: [
          {
            id: 'badge-founder',
            kind: 'badge',
            kind_label: 'Badge',
            name: 'Founder',
            description: 'OpenPak Founder badge.',
            img: '/account/rewards/preview/badge-founder',
            owned: true,
            equipped: equippedId === 'badge-founder',
          },
          {
            id: 'badge-kart-25',
            kind: 'badge',
            kind_label: 'Badge',
            name: 'Kart Sessions · Bronze',
            description: 'Complete 25 Mario Kart races.',
            img: '/account/rewards/preview/badge-kart-25',
            owned: true,
            equipped: equippedId === 'badge-kart-25',
          },
        ],
      },
    ],
  };
}

describe('Equipped badge synchronization', () => {
  it('syncs AppContext equippedBadge immediately when equipping and unequipping in RewardsView', async () => {
    const demo = new DemoOpenPakClient();
    let equippedId: 'badge-founder' | 'badge-kart-25' | '' = 'badge-founder';
    const gate: { release: (() => void) | null } = { release: null };
    let pauseNext = false;

    vi.spyOn(demo, 'getRewards').mockImplementation(async () => {
      if (pauseNext) {
        pauseNext = false;
        await new Promise<void>((resolve) => {
          gate.release = resolve;
        });
      }
      return makeBadgeSnapshot(equippedId);
    });
    const equipSpy = vi.spyOn(demo, 'equipReward').mockImplementation(async (slot, item) => {
      if (slot === 'badge') {
        equippedId = (item as typeof equippedId) || '';
      }
    });

    render(<App clientOverride={demo} />);

    await waitFor(() => {
      expect(screen.getByRole('complementary', { name: 'Members' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByText('Rewards')[0]);

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /My items/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: /My items/i }));

    await waitFor(() => {
      expect(screen.getByText('Kart Sessions · Bronze')).toBeInTheDocument();
    });

    const kartTile = screen.getByText('Kart Sessions · Bronze').closest('article')!;
    fireEvent.click(within(kartTile).getByRole('button', { name: /^Equip$/i }));

    await waitFor(() => {
      expect(equipSpy).toHaveBeenCalledWith('badge', 'badge-kart-25');
      expect(within(kartTile).getByRole('button', { name: /^Equipped$/i })).toBeInTheDocument();
    });

    // Keep the profile popover's background getRewards pending to prove
    // RewardsView already updated AppContext.equippedBadge synchronously.
    pauseNext = true;

    const membersAside = screen.getByRole('complementary', { name: 'Members' });
    fireEvent.click(within(membersAside).getAllByText('@tobagin')[0]);

    const dialog = screen.getByRole('dialog', { name: 'Player profile for @tobagin' });
    expect(within(dialog).getByAltText('Kart Sessions · Bronze')).toHaveAttribute(
      'src',
      'https://openpak.org/account/rewards/preview/badge-kart-25',
    );
    gate.release?.();
    await waitFor(() => {
      expect(within(dialog).getByAltText('Kart Sessions · Bronze')).toBeInTheDocument();
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close profile' }));

    const updatedTile = screen.getByText('Kart Sessions · Bronze').closest('article')!;
    fireEvent.click(within(updatedTile).getByRole('button', { name: /^Equipped$/i }));

    await waitFor(() => {
      expect(equipSpy).toHaveBeenCalledWith('badge', '');
      expect(within(updatedTile).getByRole('button', { name: /^Equip$/i })).toBeInTheDocument();
    });

    fireEvent.click(within(membersAside).getAllByText('@tobagin')[0]);

    const dialogAfterUnequip = screen.getByRole('dialog', { name: 'Player profile for @tobagin' });
    expect(dialogAfterUnequip.querySelector('.profile-card-medal')).toBeNull();
  });

  it('refreshes equippedBadge from server when opening your own ProfilePopover after external changes', async () => {
    const demo = new DemoOpenPakClient();
    let externalBadge: 'badge-founder' | 'badge-turf-25' = 'badge-founder';

    const getRewardsSpy = vi
      .spyOn(demo, 'getRewards')
      .mockImplementation(async () => makeBadgeSnapshot(externalBadge));

    render(<App clientOverride={demo} />);

    await waitFor(() => {
      expect(getRewardsSpy).toHaveBeenCalled();
      expect(screen.getByRole('complementary', { name: 'Members' })).toBeInTheDocument();
    });

    externalBadge = 'badge-turf-25';
    const callsBefore = getRewardsSpy.mock.calls.length;

    const membersAside = screen.getByRole('complementary', { name: 'Members' });
    fireEvent.click(within(membersAside).getAllByText('@tobagin')[0]);

    const dialog = screen.getByRole('dialog', { name: 'Player profile for @tobagin' });
    await waitFor(() => {
      expect(getRewardsSpy.mock.calls.length).toBeGreaterThan(callsBefore);
      expect(within(dialog).getByAltText('Turf · Silver')).toHaveAttribute(
        'src',
        'https://openpak.org/account/rewards/preview/badge-turf-25',
      );
    });
  });
});
