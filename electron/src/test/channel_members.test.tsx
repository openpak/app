import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { PAKKA_OFFICIAL_ID } from '../components/BrandIcons';

function seedDemoWithMixedRoster(demo: DemoOpenPakClient, viewerRole: 'admin' | 'member' = 'admin') {
  const baseGetMe = demo.getMe.bind(demo);
  vi.spyOn(demo, 'getMe').mockImplementation(async () => {
    const me = await baseGetMe();
    return { ...me, role: viewerRole };
  });
  vi.spyOn(demo, 'getFriends').mockResolvedValue({ friends: [] });

  vi.spyOn(demo, 'updatePresence').mockImplementation(async () => ({
    mode: 'online',
    status: 'online',
    audience: 'community',
    members: [
      {
        account_id: 'acc-tobagin',
        handle: 'tobagin',
        role: viewerRole,
        status: 'online',
      },
      {
        account_id: 'acc-marta',
        handle: 'marta',
        role: 'moderator',
        status: 'online',
        game: 'Mario Kart 8 Deluxe',
        game_activity: 'lobby',
      },
      {
        account_id: 'acc-kenji',
        handle: 'kenji',
        role: 'developer',
        status: 'offline',
      },
      {
        account_id: 'acc-nora',
        handle: 'nora',
        role: 'member',
        status: 'online',
        game: 'Animal Crossing: New Horizons',
        game_activity: 'connected',
      },
      {
        account_id: 'acc-lucas',
        handle: 'lucas',
        role: 'member',
        status: 'online',
        game: 'Mario Kart 8 Deluxe',
        game_activity: 'connected',
      },
      {
        account_id: 'acc-carlos',
        handle: 'carlos',
        role: 'member',
        status: 'offline',
      },
    ],
  }));
}

describe('Channel-scoped MembersSidebar filtering (games & platforms)', () => {
  it('filters network channel user list to channel subscribers plus online/offline staff', async () => {
    const demo = new DemoOpenPakClient();
    seedDemoWithMixedRoster(demo, 'admin');
    const subSpy = vi.spyOn(demo, 'getChannelSubscribers').mockImplementation(async (scope) => {
      if (scope.platform === 'switch') return { account_ids: ['acc-nora', 'acc-tobagin'] };
      if (scope.game === 29) return { account_ids: ['acc-lucas', 'acc-tobagin'] };
      return { account_ids: [] };
    });

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const membersAside = await screen.findByRole('complementary', { name: 'Members' });

    // General community channel (#general) shows full roster without calling getChannelSubscribers.
    const generalBtn = await within(nav).findByText('general');
    fireEvent.click(generalBtn);
    await waitFor(() => {
      expect(within(membersAside).getAllByText('nora').length).toBeGreaterThan(0);
      expect(within(membersAside).getAllByText('lucas').length).toBeGreaterThan(0);
      expect(within(membersAside).getByText('carlos')).toBeInTheDocument();
      expect(within(membersAside).getByText('kenji')).toBeInTheDocument();
    });
    expect(subSpy).not.toHaveBeenCalled();

    // Switch platform channel keeps staff (tobagin, marta, offline kenji) + Switch subscriber (nora),
    // and hides non-subscribers (lucas, offline carlos) from Online and Offline.
    const switchBtn = await within(nav).findByText('Nintendo Switch');
    fireEvent.click(switchBtn);
    await waitFor(() => {
      expect(subSpy).toHaveBeenCalledWith({ platform: 'switch' });
      expect(within(membersAside).queryByText('lucas')).not.toBeInTheDocument();
      expect(within(membersAside).queryByText('carlos')).not.toBeInTheDocument();
    });
    expect(within(membersAside).getByText('tobagin')).toBeInTheDocument();
    expect(within(membersAside).getAllByText('marta').length).toBeGreaterThan(0);
    expect(within(membersAside).getByText('kenji')).toBeInTheDocument();
    expect(within(membersAside).getAllByText('nora').length).toBeGreaterThan(0);
  });

  it('filters game channel user list to game subscribers plus staff', async () => {
    const demo = new DemoOpenPakClient();
    seedDemoWithMixedRoster(demo, 'admin');
    const subSpy = vi.spyOn(demo, 'getChannelSubscribers').mockImplementation(async (scope) => {
      if (scope.game === 29) return { account_ids: ['acc-lucas', 'acc-tobagin'] };
      return { account_ids: [] };
    });

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const membersAside = await screen.findByRole('complementary', { name: 'Members' });

    const mkBtn = await within(nav).findByText('Mario Kart 8 Deluxe');
    fireEvent.click(mkBtn);
    await waitFor(() => {
      expect(subSpy).toHaveBeenCalledWith({ game: 29 });
      expect(within(membersAside).queryByText('nora')).not.toBeInTheDocument();
      expect(within(membersAside).queryByText('carlos')).not.toBeInTheDocument();
    });
    expect(within(membersAside).getByText('tobagin')).toBeInTheDocument();
    expect(within(membersAside).getAllByText('marta').length).toBeGreaterThan(0);
    expect(within(membersAside).getByText('kenji')).toBeInTheDocument();
    expect(within(membersAside).getAllByText('lucas').length).toBeGreaterThan(0);
  });

  it('removes a non-staff viewer from the channel member list when they unsubscribe while keeping staff', async () => {
    const demo = new DemoOpenPakClient();
    seedDemoWithMixedRoster(demo, 'member');
    vi.spyOn(demo, 'getChannelPrefs').mockResolvedValue({
      games: [42],
      platforms: ['switch'],
      saved: true,
    });
    vi.spyOn(demo, 'getChannelSubscribers').mockResolvedValue({
      account_ids: ['acc-nora'],
    });

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const membersAside = await screen.findByRole('complementary', { name: 'Members' });

    const switchBtn = await within(nav).findByText('Nintendo Switch');
    fireEvent.click(switchBtn);
    await waitFor(() => {
      expect(within(membersAside).getByText('tobagin')).toBeInTheDocument();
      expect(within(membersAside).getAllByText('nora').length).toBeGreaterThan(0);
    });

    // Unsubscribe from Nintendo Switch while viewing #switch (using the open channel toolbar button).
    const removeChannelBtn = await screen.findByRole('button', { name: /Remove from sidebar/i });
    fireEvent.click(removeChannelBtn);

    await waitFor(() => {
      expect(within(membersAside).queryByText('tobagin')).not.toBeInTheDocument();
    });
    // Staff and remaining subscribers stay visible.
    expect(within(membersAside).getAllByText('marta').length).toBeGreaterThan(0);
    expect(within(membersAside).getByText('kenji')).toBeInTheDocument();
    expect(within(membersAside).getAllByText('nora').length).toBeGreaterThan(0);
  });

  it('lists PakkaOfficial in a Bot section above Admin across channels and opens an official bot profile popover', async () => {
    const demo = new DemoOpenPakClient();
    seedDemoWithMixedRoster(demo, 'admin');
    const cardSpy = vi.spyOn(demo, 'getPlayerCard');
    vi.spyOn(demo, 'getChannelSubscribers').mockResolvedValue({ account_ids: [] });

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const membersAside = await screen.findByRole('complementary', { name: 'Members' });

    await waitFor(() => {
      const titles = Array.from(membersAside.querySelectorAll('.app-members-group-title')).map((el) =>
        (el.textContent || '').trim(),
      );
      expect(titles.indexOf('Bot — 1')).toBeGreaterThanOrEqual(0);
      expect(titles.indexOf('Admin — 1')).toBeGreaterThan(titles.indexOf('Bot — 1'));
    });

    const pakkaRow = within(membersAside).getByText('PakkaOfficial').closest('.app-member-row') as HTMLElement;
    expect(pakkaRow).not.toBeNull();
    expect(within(pakkaRow).getByText('BOT')).toHaveClass('app-member-bot-badge');
    const pakkaImg = pakkaRow.querySelector('img');
    expect(pakkaImg).toHaveAttribute('src', './pakka.png');

    // PakkaOfficial remains visible when switching into platform and game channels.
    fireEvent.click(await within(nav).findByText('Nintendo Switch'));
    await waitFor(() => {
      expect(within(membersAside).getByText('Bot — 1')).toBeInTheDocument();
      expect(within(membersAside).getByText('PakkaOfficial')).toBeInTheDocument();
    });

    fireEvent.click(await within(nav).findByText('Mario Kart 8 Deluxe'));
    await waitFor(() => {
      expect(within(membersAside).getByText('Bot — 1')).toBeInTheDocument();
      expect(within(membersAside).getByText('PakkaOfficial')).toBeInTheDocument();
    });

    // Clicking PakkaOfficial opens the official bot profile dialog without fetching getPlayerCard.
    fireEvent.click(within(membersAside).getByText('PakkaOfficial'));
    const dialog = await screen.findByRole('dialog', { name: 'Player profile for @PakkaOfficial' });
    expect(within(dialog).getByText('Official Bot')).toBeInTheDocument();
    expect(within(dialog).getByText('@PakkaOfficial')).toBeInTheDocument();
    expect(within(dialog).queryByText('Private Profile')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Add friend' })).not.toBeInTheDocument();
    expect(within(dialog).queryByPlaceholderText('Message @PakkaOfficial')).not.toBeInTheDocument();
    expect(cardSpy).not.toHaveBeenCalled();
  });

  it('keeps auto-friended official PakkaOfficial in Bot above Admin and protects it in FriendsView', async () => {
    const demo = new DemoOpenPakClient();
    seedDemoWithMixedRoster(demo, 'admin');
    vi.spyOn(demo, 'getFriends').mockResolvedValue({
      friends: [
        {
          account_id: PAKKA_OFFICIAL_ID,
          display_name: 'PakkaOfficial',
          is_official: true,
          online: false,
        },
      ],
    });
    vi.spyOn(demo, 'getChannelSubscribers').mockResolvedValue({ account_ids: [] });

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const membersAside = await screen.findByRole('complementary', { name: 'Members' });

    await waitFor(() => {
      const titles = Array.from(membersAside.querySelectorAll('.app-members-group-title')).map((el) =>
        (el.textContent || '').trim(),
      );
      expect(titles.indexOf('Bot — 1')).toBeGreaterThanOrEqual(0);
      expect(titles.indexOf('Admin — 1')).toBeGreaterThan(titles.indexOf('Bot — 1'));
      expect(within(membersAside).getAllByText('PakkaOfficial')).toHaveLength(1);
    });

    const pakkaRow = within(membersAside).getByText('PakkaOfficial').closest('.app-member-row') as HTMLElement;
    expect(within(pakkaRow).getByText('BOT')).toHaveClass('app-member-bot-badge');
    expect(pakkaRow.closest('.app-members-section')?.querySelector('.app-members-group-title')?.textContent?.trim()).toBe('Bot — 1');

    // FriendsView displays official Pakka simply as Pakka (not PakkaOfficial) with the Pakka badge and protected actions.
    fireEvent.click(await within(nav).findByText('Friends'));
    const friendsMain = await screen.findByRole('region', { name: 'Friends' });
    await waitFor(() => {
      expect(within(friendsMain).getByRole('button', { name: 'Pakka' })).toBeInTheDocument();
    });
    const friendRow = within(friendsMain).getByRole('button', { name: 'Pakka' }).closest('.msg-friend-row') as HTMLElement;
    expect(within(friendRow).queryByText('PakkaOfficial')).not.toBeInTheDocument();
    expect(within(friendRow).getByTitle('Verified official Pakka service')).toBeInTheDocument();
    expect(within(friendRow).getByText('Official Bot')).toBeInTheDocument();
    expect(within(friendRow).getAllByRole('button', { name: 'View profile for Pakka' })).toHaveLength(2);
    expect(within(friendRow).queryByRole('button', { name: /Remove Pakka/i })).not.toBeInTheDocument();
    expect(within(friendRow).queryByRole('button', { name: /Block Pakka/i })).not.toBeInTheDocument();
    expect(within(friendRow).queryByRole('button', { name: /Message Pakka/i })).not.toBeInTheDocument();
    expect(within(friendRow).queryByRole('button', { name: /Voice call Pakka/i })).not.toBeInTheDocument();
  });
});
