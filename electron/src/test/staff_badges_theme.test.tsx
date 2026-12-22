import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { PAKKA_OFFICIAL_ID } from '../components/BrandIcons';
import type { NetworkStatusData, RewardsSnapshot, StaffLogEvent } from '../api/types';

beforeEach(() => {
  localStorage.clear();
});

function makeStatusWithDownServices(downCount: number): NetworkStatusData {
  const now = new Date().toISOString();
  const rows = Array.from({ length: Math.max(downCount, 3) }, (_, i) => ({
    Name: `Service ${i + 1}`,
    Up: i >= downCount,
    Checked: now,
    Latency: '20 ms',
  }));
  return {
    Headline: downCount > 0 ? `${downCount} services down` : 'All operational',
    Generated: now,
    Total: rows.length,
    Down: downCount,
    Networks: [
      {
        ID: 'core',
        Title: 'OpenPak Core',
        State: downCount > 0 ? 'some' : 'up',
        Label: downCount > 0 ? 'Degraded' : 'Operational',
        Up: rows.length - downCount,
        Total: rows.length,
        Cats: [{ Title: 'Core', Rows: rows }],
      },
    ],
  };
}

describe('Staff alerts, activity logs, channel badges, theme dropdowns, and Pakka identity', () => {
  it('legacy rollback: lights up Alerts with exact down count, Tickets/Moderation counts, Friends highlight, and collapsed Staff total', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getNetworkStatus').mockResolvedValue(makeStatusWithDownServices(3));
    vi.spyOn(demo, 'getStaffLogs').mockResolvedValue({ events: [], unavailable: [] });
    vi.spyOn(demo, 'listStaffTickets').mockImplementation(async (status) => {
      if (status === 'open') {
        return {
          tickets: [
            { id: 101, subject: 'One', category: 'support', status: 'open', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
            { id: 102, subject: 'Two', category: 'support', status: 'open', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
          ],
        };
      }
      return { tickets: [] };
    });
    const origCommunity = demo.community.bind(demo);
    vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
      const snap = await origCommunity(cmd);
      return {
        ...snap,
        channels: snap.channels.map((c) => {
          if (c.name === 'general') return { ...c, manage: true, reports: 2, pending: 1 };
          if (c.name === 'help') return { ...c, manage: true, reports: 1, pending: 0 };
          return { ...c, manage: c.manage, reports: 0, pending: 0 };
        }),
      };
    });

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });

    const staffRegion = within(nav).getByRole('region', { name: 'Staff' });
    const alertsBtn = within(staffRegion).getByRole('button', { name: /Alerts/i });
    await waitFor(() => {
      expect(alertsBtn).toHaveClass('is-unread', 'is-alert-active');
      expect(within(alertsBtn).getByText('3')).toHaveClass('app-nav-badge', 'is-alert');
    });

    const ticketsBtn = within(staffRegion).getByRole('button', { name: /Tickets/i });
    await waitFor(() => {
      expect(ticketsBtn).toHaveClass('is-unread');
      expect(within(ticketsBtn).getByText('2')).toHaveClass('app-nav-badge', 'is-alert');
    });

    const modBtn = within(staffRegion).getByRole('button', { name: /Moderation/i });
    await waitFor(() => {
      expect(modBtn).toHaveClass('is-unread');
      expect(within(modBtn).getByText('4')).toHaveClass('app-nav-badge', 'is-alert');
    });

    // Friends has pending requests/invitations in demo defaults
    const friendsBtn = within(nav).getByRole('button', { name: /Friends/i });
    expect(friendsBtn).toHaveClass('is-unread');

    // Collapse Staff section: badge should sum Alerts (3) + Tickets (2) + Moderation (4) = 9
    const staffToggle = within(staffRegion).getByRole('button', { name: 'Staff' });
    fireEvent.click(staffToggle);
    expect(staffToggle).toHaveClass('is-unread');
    expect(within(staffRegion).getByText('9')).toHaveClass('app-nav-badge', 'is-alert', 'app-nav-section-badge');
  });

  it('legacy rollback: tracks unseen Activity logs count, clears on open, and highlights new entries delta', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const demo = new DemoOpenPakClient();
    const baseTime = Date.parse('2026-12-18T20:00:00Z');
    let logEvents: StaffLogEvent[] = [
      { at: new Date(baseTime - 3000).toISOString(), kind: 'service', message: 'Event 1' },
      { at: new Date(baseTime - 2000).toISOString(), kind: 'moderation', message: 'Event 2' },
      { at: new Date(baseTime - 1000).toISOString(), kind: 'account', message: 'Event 3' },
      { at: new Date(baseTime).toISOString(), kind: 'error', message: 'Event 4' },
    ];
    vi.spyOn(demo, 'getNetworkStatus').mockResolvedValue(makeStatusWithDownServices(0));
    vi.spyOn(demo, 'getStaffLogs').mockImplementation(async () => ({ events: [...logEvents], unavailable: [] }));
    vi.spyOn(demo, 'listStaffTickets').mockResolvedValue({ tickets: [] });

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const staffRegion = within(nav).getByRole('region', { name: 'Staff' });
    const logsBtn = within(staffRegion).getByRole('button', { name: /Activity logs/i });

    // Initial unseen count = 4
    await waitFor(() => {
      expect(logsBtn).toHaveClass('is-unread');
      expect(within(logsBtn).getByText('4')).toHaveClass('app-nav-badge', 'is-unread');
    });

    // Open Activity logs -> marks seen and clears badge
    fireEvent.click(logsBtn);
    await waitFor(() => {
      expect(logsBtn).not.toHaveClass('is-unread');
      expect(within(logsBtn).queryByText('4')).toBeNull();
    });

    // Navigate away and emit 2 new entries -> refresh via visibilitychange
    fireEvent.click(within(nav).getByRole('button', { name: /Updates/i }));
    logEvents = [
      { at: new Date(baseTime + 2000).toISOString(), kind: 'service', message: 'Event 6' },
      { at: new Date(baseTime + 1000).toISOString(), kind: 'error', message: 'Event 5' },
      ...logEvents,
    ];
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    await waitFor(() => {
      expect(logsBtn).toHaveClass('is-unread');
      expect(within(logsBtn).getByText('2')).toHaveClass('app-nav-badge', 'is-unread');
    });
  });

  it('provides theme dropdowns in sidebar footer and Preferences that integrate purchased shop themes live', async () => {
    const demo = new DemoOpenPakClient();
    const baseRewards = await demo.getRewards();
    let owned = false;
    const getRewardsSpy = vi.spyOn(demo, 'getRewards').mockImplementation(async (): Promise<RewardsSnapshot> => {
      const shopThemeItem = {
        id: 'thm-deep-teal',
        kind: 'theme',
        kind_label: 'Theme',
        name: 'Deep Teal',
        description: 'Oceanic palette theme.',
        img: '',
        price: 100,
        need: 0,
        after: 900,
        affordable: true,
        owned,
        equipped: false,
      };
      return {
        ...baseRewards,
        shop: [
          ...baseRewards.shop,
          { kind: 'theme', label: 'Themes', items: [shopThemeItem] },
        ],
        mine: owned
          ? [
              ...(baseRewards.mine ?? []),
              { kind: 'theme', label: 'Themes', items: [{ ...shopThemeItem, owned: true }] },
            ]
          : baseRewards.mine,
      };
    });
    vi.spyOn(demo, 'redeemReward').mockImplementation(async (itemId) => {
      if (itemId === 'thm-deep-teal') owned = true;
    });
    const equipSpy = vi.spyOn(demo, 'equipReward').mockResolvedValue(undefined);
    vi.spyOn(demo, 'getShopTheme').mockResolvedValue({
      id: 'thm-deep-teal',
      name: 'Deep Teal',
      dark: { accent: '#2dd4bf', paper: '#0b1619' },
      light: { accent: '#0f766e', paper: '#f0fdfa' },
    });

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await waitFor(() => expect(getRewardsSpy).toHaveBeenCalled());

    // Open Sidebar theme dropdown -> initially only Default
    fireEvent.click(within(nav).getByRole('button', { name: 'Theme selector' }));
    const themeMenu = await screen.findByRole('menu', { name: 'Theme selector' });
    expect(within(themeMenu).getByRole('menuitemradio', { name: /Default \(OpenPak\)/i })).toBeInTheDocument();
    expect(within(themeMenu).queryByRole('menuitemradio', { name: /Deep Teal/i })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // Simulate buying Deep Teal in Rewards
    owned = true;
    fireEvent.click(within(nav).getByRole('button', { name: 'Preferences' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Appearance/i }));

    const themeSelect = await within(dialog).findByRole('combobox', { name: 'App theme' });
    await waitFor(() => {
      expect(within(themeSelect).getByRole('option', { name: 'Deep Teal' })).toBeInTheDocument();
    });

    fireEvent.change(themeSelect, { target: { value: 'thm-deep-teal' } });
    await waitFor(() => {
      expect(equipSpy).toHaveBeenCalledWith('theme', 'thm-deep-teal');
    });

    // Close Preferences and verify Sidebar footer dropdown also lists Deep Teal
    fireEvent.click(within(dialog).getByRole('button', { name: /Close/i }));
    fireEvent.click(within(nav).getByRole('button', { name: 'Theme selector' }));
    const updatedMenu = await screen.findByRole('menu', { name: 'Theme selector' });
    expect(within(updatedMenu).getByRole('menuitemradio', { name: /Deep Teal/i })).toBeInTheDocument();

    // Clicking "Browse theme shop" from another page opens Shop -> Themes directly
    fireEvent.click(within(updatedMenu).getByRole('menuitem', { name: /Browse theme shop/i }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Shop/i })).toHaveAttribute('aria-selected', 'true');
      const tiles = document.querySelectorAll('.rw-tile-title');
      expect(Array.from(tiles).some((el) => el.textContent === 'Deep Teal')).toBe(true);
    });

    // Navigate to Rewards -> Missions, then click "Browse theme shop" again
    fireEvent.click(within(nav).getByRole('button', { name: /^Rewards/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Missions/i }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Missions/i })).toHaveAttribute('aria-selected', 'true');
    });
    fireEvent.click(within(nav).getByRole('button', { name: 'Theme selector' }));
    const menuFromRewards = await screen.findByRole('menu', { name: 'Theme selector' });
    fireEvent.click(within(menuFromRewards).getByRole('menuitem', { name: /Browse theme shop/i }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Shop/i })).toHaveAttribute('aria-selected', 'true');
      const tiles = document.querySelectorAll('.rw-tile-title');
      expect(Array.from(tiles).some((el) => el.textContent === 'Deep Teal')).toBe(true);
    });
  });

  it('renders PakkaOfficial welcome posts with Pakka badge/avatar and deduplicates Pakka in MembersSidebar', async () => {
    const demo = new DemoOpenPakClient();
    const origCommunity = demo.community.bind(demo);
    vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
      const snap = await origCommunity(cmd);
      if (cmd.channel === 'general') {
        return {
          ...snap,
          posts: [
            {
              id: 9001,
              author: PAKKA_OFFICIAL_ID,
              handle: 'PakkaOfficial',
              body: 'Welcome to OpenPak! What are you playing?',
              created: new Date().toISOString(),
              pinned: true,
            },
          ],
        };
      }
      return snap;
    });
    const origPresence = demo.updatePresence.bind(demo);
    vi.spyOn(demo, 'updatePresence').mockImplementation(async (body) => {
      const res = await origPresence(body);
      return {
        ...res,
        members: [
          ...(res.members ?? []),
          { account_id: PAKKA_OFFICIAL_ID, handle: 'PakkaOfficial', role: 'member', status: 'offline' },
        ],
      };
    });

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const generalBtn = await within(nav).findByText('general');
    fireEvent.click(generalBtn);

    await screen.findByText('Welcome to OpenPak! What are you playing?');
    const msgRow = screen.getByText('Welcome to OpenPak! What are you playing?').closest('.msg-row') as HTMLElement;
    expect(within(msgRow).getByRole('button', { name: 'Pakka' })).toBeInTheDocument();
    expect(within(msgRow).getByTitle('Verified official Pakka service')).toBeInTheDocument();
    const avatarImg = within(msgRow).getByRole('img', { name: 'Pakka' });
    expect(avatarImg).toHaveAttribute('src', './pakka.png');

    // Verify PakkaOfficial appears exactly once in MembersSidebar (under BOT, not duplicated offline)
    const membersAside = screen.getByRole('complementary', { name: /Members/i });
    await waitFor(() => {
      const pakkaRows = within(membersAside).getAllByText('PakkaOfficial');
      expect(pakkaRows).toHaveLength(1);
    });
    const pakkaRow = within(membersAside).getByText('PakkaOfficial').closest('.app-member-row') as HTMLElement;
    expect(within(pakkaRow).getByText('BOT')).toHaveClass('app-member-bot-badge');
    expect(pakkaRow.closest('.app-members-section')?.querySelector('.app-members-group-title')?.textContent?.trim()).toBe('Bot — 1');
  });

  it('legacy rollback: filters rewards activity logs, searches detail fields, and opens clickable detail dialog', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getNetworkStatus').mockResolvedValue(makeStatusWithDownServices(0));
    vi.spyOn(demo, 'listStaffTickets').mockResolvedValue({ tickets: [] });

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const staffRegion = within(nav).getByRole('region', { name: 'Staff' });
    fireEvent.click(within(staffRegion).getByRole('button', { name: /Activity logs/i }));

    // Rewards spend & earn entries appear with delta badges
    const spendRow = await screen.findByRole('button', { name: /@marta spent 150 pts on Tabby Icon/i });
    expect(within(spendRow).getByText('-150 pts')).toBeInTheDocument();

    // Filter to Rewards only
    fireEvent.click(screen.getByRole('tab', { name: 'Rewards' }));
    expect(screen.getByRole('button', { name: /@kenji earned \+25 pts/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Harbor crash report/i })).toBeNull();

    // Search matches nested detail fields (reference id "icon-tabby")
    const searchInput = screen.getByPlaceholderText(/Filter logs/i);
    fireEvent.change(searchInput, { target: { value: 'icon-tabby' } });
    expect(screen.getByRole('button', { name: /@marta spent 150 pts on Tabby Icon/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /@kenji earned \+25 pts/i })).toBeNull();

    // Click row -> opens accessible detail dialog with structured fields, hint, and actions
    fireEvent.click(screen.getByRole('button', { name: /@marta spent 150 pts on Tabby Icon/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Points Spent')).toBeInTheDocument();
    expect(within(dialog).getByText('icon-tabby')).toBeInTheDocument();
    expect(within(dialog).getByText('420 pts')).toBeInTheDocument();
    expect(within(dialog).getByText(/Check Owned Items/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Inspect player/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Copy details/i })).toBeInTheDocument();

    // Close dialog via Close button
    fireEvent.click(within(dialog).getByRole('button', { name: /^Close$/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
