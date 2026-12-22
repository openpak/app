import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { platformBridge } from '../platform/bridge';

beforeEach(() => {
  localStorage.clear();
});

describe('Sidebar collapsing, non-duplicate pickers, and removal flows', () => {
  it('legacy rollback: collapses and expands all non-MAIN sidebar sections', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('general');

    const cases: Array<{ region: string; label: string; sampleItem: string }> = [
      { region: 'Community channels', label: 'Community', sampleItem: 'general' },
      { region: 'Games', label: 'Games', sampleItem: 'Mario Kart 8 Deluxe' },
      { region: 'Platforms', label: 'Platforms', sampleItem: 'Nintendo Switch' },
      { region: 'Voice channels', label: 'Voice channels', sampleItem: 'Voice lobby' },
      { region: 'Troubleshooting', label: 'Troubleshooting', sampleItem: 'Help forum' },
      { region: 'Development', label: 'Development', sampleItem: 'development' },
      { region: 'Staff', label: 'Staff', sampleItem: 'Tickets' },
    ];

    for (const { region, label, sampleItem } of cases) {
      const section = within(nav).getByRole('region', { name: region });
      const toggle = within(section).getByRole('button', { name: label });
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(within(section).getByText(sampleItem)).toBeInTheDocument();

      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(within(section).queryByText(sampleItem)).not.toBeInTheDocument();

      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(within(section).getByText(sampleItem)).toBeInTheDocument();
    }
  });

  it('excludes already-added games and platforms from Add pickers and updates live when added', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('Nintendo Switch');

    // Open Platforms picker: Switch & Wii U are already subscribed in demo defaults
    fireEvent.click(within(nav).getByRole('button', { name: 'Add platforms' }));
    const platDialog = await screen.findByRole('dialog', { name: 'Add platforms to sidebar' });
    expect(within(platDialog).queryByText('Nintendo Switch')).not.toBeInTheDocument();
    expect(within(platDialog).queryByText('Wii U')).not.toBeInTheDocument();
    expect(within(platDialog).getByText('Nintendo 3DS')).toBeInTheDocument();

    const ps3Row = within(platDialog).getByText('PlayStation 3').closest('.surface-card') as HTMLElement;
    fireEvent.click(within(ps3Row).getByRole('button', { name: /^Add$/i }));
    expect(within(platDialog).queryByText('PlayStation 3')).not.toBeInTheDocument();
    expect(within(nav).getByText('PlayStation 3')).toBeInTheDocument();
    fireEvent.click(within(platDialog).getByRole('button', { name: 'Done' }));

    // Open Games picker: Mario Kart 8 Deluxe (id 29) & Splatoon 3 (id 42) are already subscribed
    fireEvent.click(within(nav).getByRole('button', { name: 'Add game communities' }));
    const gameDialog = await screen.findByRole('dialog', { name: 'Add games to sidebar' });
    expect(within(gameDialog).queryByText('Mario Kart 8 Deluxe')).not.toBeInTheDocument();
    expect(within(gameDialog).getByText('Super Smash Bros. Ultimate')).toBeInTheDocument();

    const smashRow = within(gameDialog).getByText('Super Smash Bros. Ultimate').closest('.surface-card') as HTMLElement;
    fireEvent.click(within(smashRow).getByRole('button', { name: /^Add$/i }));
    expect(within(gameDialog).queryByText('Super Smash Bros. Ultimate')).not.toBeInTheDocument();
    expect(within(nav).getByText('Super Smash Bros. Ultimate')).toBeInTheDocument();
  });

  it('removes games and platforms via both sidebar X buttons and open channel/game toolbars', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('Nintendo Switch');
    await within(nav).findByText('Mario Kart 8 Deluxe');

    // Remove Wii U directly from sidebar button
    fireEvent.click(within(nav).getByRole('button', { name: 'Remove Wii U from sidebar' }));
    expect(within(nav).queryByText('Wii U')).not.toBeInTheDocument();

    // Open Nintendo Switch channel and toggle Remove/Add from its toolbar
    fireEvent.click(within(nav).getByText('Nintendo Switch'));
    const removeSwitchBtn = await screen.findByRole('button', { name: /Remove from sidebar/i });
    fireEvent.click(removeSwitchBtn);
    expect(within(nav).queryByText('Nintendo Switch')).not.toBeInTheDocument();
    const addSwitchBtn = await screen.findByRole('button', { name: /Add to sidebar/i });
    fireEvent.click(addSwitchBtn);
    expect(within(nav).getByText('Nintendo Switch')).toBeInTheDocument();

    // Remove game via open game view toolbar (Mario Kart 8 Deluxe)
    fireEvent.click(within(nav).getByText('Mario Kart 8 Deluxe'));
    const removeGameBtn = await screen.findByRole('button', { name: /Remove from sidebar/i });
    fireEvent.click(removeGameBtn);
    expect(within(nav).queryByText('Mario Kart 8 Deluxe')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Add to sidebar/i })).toBeInTheDocument();
  });

  it('hydrates sidebar games and platforms from server preferences across devices', async () => {
    const demo = new DemoOpenPakClient();
    const getPrefs = vi.spyOn(demo, 'getChannelPrefs').mockResolvedValue({
      games: [55],
      platforms: ['3ds', 'ps3'],
      saved: true,
    });
    const savePrefs = vi.spyOn(demo, 'saveChannelPrefs');

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await waitFor(() => {
      expect(within(nav).getByText('Super Smash Bros. Ultimate')).toBeInTheDocument();
      expect(within(nav).getByText('Nintendo 3DS')).toBeInTheDocument();
      expect(within(nav).getByText('PlayStation 3')).toBeInTheDocument();
    });
    expect(within(nav).queryByText('Mario Kart 8 Deluxe')).not.toBeInTheDocument();
    expect(within(nav).queryByText('Nintendo Switch')).not.toBeInTheDocument();
    expect(getPrefs).toHaveBeenCalledTimes(1);
    expect(savePrefs).not.toHaveBeenCalled();
  });

  it('seeds server preferences once when server has none and device has local subscriptions', async () => {
    await platformBridge.setPrefs('layout.acc-tobagin', {
      subscribedGames: [71],
      subscribedPlatforms: ['ps3'],
    });
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getChannelPrefs').mockResolvedValue({
      games: [],
      platforms: [],
      saved: false,
    });
    const savePrefs = vi.spyOn(demo, 'saveChannelPrefs').mockResolvedValue({
      games: [71],
      platforms: ['ps3'],
      saved: true,
    });

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await waitFor(() => {
      expect(within(nav).getByText('Animal Crossing: New Horizons')).toBeInTheDocument();
      expect(within(nav).getByText('PlayStation 3')).toBeInTheDocument();
      expect(savePrefs).toHaveBeenCalledWith({
        games: [71],
        platforms: ['ps3'],
      });
    });
  });

  it('clears stale local channels when server explicitly saved empty subscriptions', async () => {
    await platformBridge.setPrefs('layout.acc-tobagin', {
      subscribedGames: [71],
      subscribedPlatforms: ['ps3'],
    });
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getChannelPrefs').mockResolvedValue({
      games: [],
      platforms: [],
      saved: true,
    });
    const savePrefs = vi.spyOn(demo, 'saveChannelPrefs');

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await waitFor(() => {
      expect(within(nav).getByText('No games pinned')).toBeInTheDocument();
      expect(within(nav).getByText('No platforms pinned')).toBeInTheDocument();
    });
    expect(within(nav).queryByText('Animal Crossing: New Horizons')).not.toBeInTheDocument();
    expect(within(nav).queryByText('PlayStation 3')).not.toBeInTheDocument();
    expect(savePrefs).not.toHaveBeenCalled();
  });

  it('persists canonical game and platform lists to the server when channels are toggled', async () => {
    const demo = new DemoOpenPakClient();
    const savePrefs = vi.spyOn(demo, 'saveChannelPrefs');

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('Wii U');

    fireEvent.click(within(nav).getByRole('button', { name: 'Remove Wii U from sidebar' }));
    await waitFor(() => {
      expect(savePrefs).toHaveBeenCalledWith({
        games: [29, 42],
        platforms: ['switch'],
      });
    });

    fireEvent.click(within(nav).getByRole('button', { name: 'Add game communities' }));
    const gameDialog = await screen.findByRole('dialog', { name: 'Add games to sidebar' });
    const smashRow = within(gameDialog).getByText('Super Smash Bros. Ultimate').closest('.surface-card') as HTMLElement;
    fireEvent.click(within(smashRow).getByRole('button', { name: /^Add$/i }));

    await waitFor(() => {
      expect(savePrefs).toHaveBeenLastCalledWith({
        games: [29, 42, 55],
        platforms: ['switch'],
      });
    });
  });

  it('legacy rollback: highlights unread channels across sections with numeric badges (capped at 99+) and clears on open', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const demo = new DemoOpenPakClient();
    const origCommunity = demo.community.bind(demo);
    let wiiuUnread = true;
    let staffUnread = true;
    let updatesFollowupUnread = false;

    vi.spyOn(demo, 'getDmConversations').mockResolvedValue({
      conversations: [
        {
          peer: 'acc-marta',
          handle: 'marta',
          display_name: 'Marta',
          unread: 105,
        },
      ],
    });

    vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
      if (cmd.action === 'read') {
        if (cmd.channel === 'wii-u') wiiuUnread = false;
        if (cmd.channel === 'staff') staffUnread = false;
        if (cmd.channel === 'updates') updatesFollowupUnread = false;
      }
      if (cmd.action === 'read_all') {
        wiiuUnread = false;
        staffUnread = false;
        updatesFollowupUnread = false;
      }
      const snap = await origCommunity(cmd);
      return {
        ...snap,
        channels: snap.channels.map((c) => {
          if (c.name === 'wii-u' && wiiuUnread) {
            return { ...c, unread: true, unread_count: 7 };
          }
          if (c.name === 'staff' && staffUnread) {
            return { ...c, unread: true, unread_count: 5 };
          }
          if (c.name === 'updates' && updatesFollowupUnread) {
            return { ...c, unread: true, unread_count: 2 };
          }
          return c;
        }),
      };
    });

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('general');

    const rail = screen.getByRole('navigation', { name: 'Servers' });
    const dmBtn = within(rail).getByRole('button', { name: 'DMs' });
    expect(dmBtn).toHaveClass('is-unread');
    const dmBadge = within(dmBtn).getByText('99+');
    expect(dmBadge).toHaveClass('m-rail-badge');
    // DMs is no longer duplicated inside the Main sidebar list
    expect(within(nav).queryByText('DMs')).toBeNull();

    const communityRegion = within(nav).getByRole('region', { name: 'Community channels' });
    const generalBtn = within(communityRegion).getByText('general').closest('button')!;
    expect(generalBtn).toHaveClass('is-unread');
    expect(within(generalBtn).getByText('4')).toHaveClass('app-nav-badge', 'is-unread');

    const platformsRegion = within(nav).getByRole('region', { name: 'Platforms' });
    const wiiuBtn = within(platformsRegion).getByText('Wii U').closest('button')!;
    expect(wiiuBtn).toHaveClass('is-unread');
    expect(within(wiiuBtn).getByText('7')).toHaveClass('app-nav-badge', 'is-unread');

    const gamesRegion = within(nav).getByRole('region', { name: 'Games' });
    const splatBtn = within(gamesRegion).getByText('Splatoon 3').closest('button')!;
    expect(splatBtn).toHaveClass('is-unread');
    expect(within(splatBtn).getByText('3')).toHaveClass('app-nav-badge', 'is-unread');

    const staffRegion = within(nav).getByRole('region', { name: 'Staff' });
    const staffChatBtn = within(staffRegion).getByText('chat').closest('button')!;
    expect(staffChatBtn).toHaveClass('is-unread');
    expect(within(staffChatBtn).getByText('5')).toHaveClass('app-nav-badge', 'is-unread');

    // Open unread subscribed game (Splatoon 3) and simulate new Updates arrival while away from Updates
    updatesFollowupUnread = true;
    fireEvent.click(splatBtn);

    await waitFor(() => {
      expect(splatBtn).not.toHaveClass('is-unread');
      expect(within(splatBtn).queryByText('3')).toBeNull();
    });

    const updatesBtn = within(nav).getByText('Updates').closest('button')!;
    await waitFor(() => {
      expect(updatesBtn).toHaveClass('is-unread');
      expect(within(updatesBtn).getByText('2')).toHaveClass('app-nav-badge', 'is-unread');
    });

    // Open unread #general and confirm its unread state & badge clear
    fireEvent.click(generalBtn);
    await waitFor(() => {
      expect(generalBtn).not.toHaveClass('is-unread');
      expect(within(generalBtn).queryByText('4')).toBeNull();
    });

    // Open unread Staff #chat and confirm its unread state & badge clear
    fireEvent.click(staffChatBtn);
    await waitFor(() => {
      expect(staffChatBtn).not.toHaveClass('is-unread');
      expect(within(staffChatBtn).queryByText('5')).toBeNull();
    });
  });

  it('shows aggregate unread badge and highlight on collapsed section headers', async () => {
    const demo = new DemoOpenPakClient();
    const origCommunity = demo.community.bind(demo);
    vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
      const snap = await origCommunity(cmd);
      return {
        ...snap,
        channels: snap.channels.map((c) => {
          if (c.name === 'wii-u') return { ...c, unread: true, unread_count: 7 };
          if (c.name === 'updates') return { ...c, unread: true, unread_count: 2 };
          return c;
        }),
      };
    });

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('general');

    const collapseAndAssert = (regionName: string, toggleLabel: string, expectedBadge: string) => {
      const region = within(nav).getByRole('region', { name: regionName });
      const toggle = within(region).getByRole('button', { name: toggleLabel });
      expect(toggle).not.toHaveClass('is-unread');
      fireEvent.click(toggle);
      expect(toggle).toHaveClass('is-unread');
      expect(within(region).getByText(expectedBadge)).toHaveClass('app-nav-badge', 'is-unread', 'app-nav-section-badge');
      fireEvent.click(toggle);
      expect(toggle).not.toHaveClass('is-unread');
    };

    collapseAndAssert('Community channels', 'Community', '4');
    collapseAndAssert('Games', 'Games', '3');
    collapseAndAssert('Platforms', 'Platforms', '7');
    collapseAndAssert('Main navigation', 'Main', '2');
  });

  it('pins games/platforms to the rail without duplication, browses community channels, and opens Help forum', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const rail = screen.getByRole('navigation', { name: 'Servers' });
    const gamesRegion = within(nav).getByRole('region', { name: 'Games' });
    const communityRegion = within(nav).getByRole('region', { name: 'Community channels' });

    await within(gamesRegion).findByText('Mario Kart 8 Deluxe');
    expect(within(rail).queryByRole('button', { name: 'Mario Kart 8 Deluxe' })).toBeNull();

    // Pin Mario Kart 8 Deluxe to the rail -> appears in rail and disappears from Games list
    fireEvent.click(within(gamesRegion).getByRole('button', { name: 'Pin Mario Kart 8 Deluxe to rail' }));
    await waitFor(() => {
      expect(within(rail).getByRole('button', { name: 'Mario Kart 8 Deluxe' })).toBeInTheDocument();
      expect(within(gamesRegion).queryByText('Mario Kart 8 Deluxe')).toBeNull();
    });

    // Community shows only the always-on global channel by default, not espanol
    expect(within(communityRegion).getByText('general')).toBeInTheDocument();
    expect(within(communityRegion).queryByText('espanol')).toBeNull();

    // Browse community channels and add #espanol
    fireEvent.click(within(communityRegion).getByRole('button', { name: 'Browse community channels' }));
    const chDialog = await screen.findByRole('dialog', { name: 'Browse community channels' });
    fireEvent.click(within(chDialog).getAllByRole('button', { name: /^Add$/i })[0]);
    fireEvent.click(within(chDialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(within(communityRegion).getByText('espanol')).toBeInTheDocument();
    });

    // Troubleshooting has a single unified Help forum item
    const troubleRegion = within(nav).getByRole('region', { name: 'Troubleshooting' });
    const helpBtn = within(troubleRegion).getByRole('button', { name: /Help forum/i });
    fireEvent.click(helpBtn);
    await screen.findByRole('region', { name: 'Help forum' });
  });

  it('loads newly added server channels, help rooms, and platforms dynamically without hardcoding', async () => {
    const demo = new DemoOpenPakClient();
    const origCommunity = demo.community.bind(demo);
    vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
      const snap = await origCommunity(cmd);
      return {
        ...snap,
        channels: [
          ...snap.channels,
          { name: 'русский', category: 'community', history: true, write: true, private: false },
          { name: 'помощь', category: 'support', history: true, write: true, private: false },
          { name: 'switch-2', category: 'platforms', history: true, write: true, private: false },
        ],
      };
    });

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const rail = screen.getByRole('navigation', { name: 'Servers' });

    // Dynamic Russian community channel appears in Community browser automatically
    const communityRegion = within(nav).getByRole('region', { name: 'Community channels' });
    fireEvent.click(within(communityRegion).getByRole('button', { name: 'Browse community channels' }));
    const chDialog = await screen.findByRole('dialog', { name: 'Browse community channels' });
    const ruRow = (await within(chDialog).findByText('#русский')).closest('.surface-card') as HTMLElement;
    fireEvent.click(within(ruRow).getByRole('button', { name: /^Add$/i }));
    fireEvent.click(within(chDialog).getByRole('button', { name: 'Done' }));
    await within(communityRegion).findByText('русский');

    // Dynamic unseen server platform (switch-2) appears in Platforms picker and can be pinned to rail
    const platRegion = within(nav).getByRole('region', { name: 'Platforms' });
    fireEvent.click(within(platRegion).getByRole('button', { name: 'Add platforms' }));
    const platDialog = await screen.findByRole('dialog', { name: 'Add platforms to sidebar' });
    const s2Row = (await within(platDialog).findByText('Switch 2')).closest('.surface-card') as HTMLElement;
    fireEvent.click(within(s2Row).getByRole('button', { name: /^Pin$/i }));
    fireEvent.click(within(platDialog).getByRole('button', { name: 'Done' }));

    await waitFor(() => {
      expect(within(rail).getByRole('button', { name: 'Switch 2' })).toBeInTheDocument();
      expect(within(platRegion).queryByText('Switch 2')).toBeNull();
    });
  });
});
