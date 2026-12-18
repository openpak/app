import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';

describe('Switch, console, and emulator presence', () => {
  it('renders console-only Switch and Harbor members under Online and preserves Harbor in ProfilePopover without an Activity section', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getFriends').mockResolvedValue({ friends: [] });
    vi.spyOn(demo, 'updatePresence').mockResolvedValue({
      mode: 'online',
      status: 'online',
      audience: 'friends',
      members: [
        {
          account_id: 'acc-tobagin',
          handle: 'tobagin',
          role: 'admin',
          status: 'online',
        },
        {
          account_id: 'acc-sw',
          handle: 'switchplayer',
          role: 'member',
          status: 'online',
          platform: 'switch',
          client: 'switch',
          console: 'Switch',
        },
        {
          account_id: 'acc-hb',
          handle: 'harborracer',
          role: 'member',
          status: 'online',
          platform: 'switch',
          client: 'harbor',
          console: 'Harbor',
          game: 'Mario Kart 8 Deluxe',
        },
      ],
    });

    render(<App clientOverride={demo} />);

    const membersAside = await screen.findByRole('complementary', { name: 'Members' });
    await waitFor(() => {
      expect(within(membersAside).getByText('switchplayer')).toBeInTheDocument();
      expect(within(membersAside).getAllByText('harborracer').length).toBeGreaterThan(0);
    });

    const swRow = within(membersAside).getByText('switchplayer').closest('.app-member-row') as HTMLElement;
    expect(within(swRow).getByText('Online on Switch')).toBeInTheDocument();
    expect(swRow.querySelector('.app-member-game svg')).toBeNull();
    expect(within(membersAside).queryByText(/Offline —/i)).toBeNull();

    const hbMemberRow = within(membersAside)
      .getAllByText('harborracer')
      .map((el) => el.closest('.app-member-row'))
      .find((el): el is HTMLElement => el !== null)!;
    expect(within(hbMemberRow).queryByText(/^Playing$/)).toBeNull();
    const hbGameWrap = hbMemberRow.querySelector('.app-member-game') as HTMLElement;
    expect(hbGameWrap).toBeInTheDocument();
    expect(hbGameWrap.querySelector('svg')).toBeNull();
    expect(
      within(hbGameWrap).getByRole('button', { name: 'Mario Kart 8 Deluxe (Harbor)' }),
    ).toBeInTheDocument();

    expect(membersAside.querySelector('.app-activity-card')).toBeNull();
    expect(within(membersAside).queryByText(/Activity —/i)).toBeNull();

    fireEvent.click(hbMemberRow);
    const hbDialog = await screen.findByRole('dialog', { name: 'Player profile for @harborracer' });
    expect(within(hbDialog).getAllByText('Mario Kart 8 Deluxe').length).toBeGreaterThan(0);
    expect(within(hbDialog).getAllByText('Harbor').length).toBeGreaterThan(0);
    fireEvent.click(within(hbDialog).getByRole('button', { name: 'Close profile' }));

    fireEvent.click(swRow);
    const swDialog = await screen.findByRole('dialog', { name: 'Player profile for @switchplayer' });
    expect(within(swDialog).getByText('Online on Switch')).toBeInTheDocument();
  });

  it('upgrades offline community members who are online friends and renders console device labels in FriendsView', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'updatePresence').mockResolvedValue({
      mode: 'online',
      status: 'online',
      audience: 'friends',
      members: [
        {
          account_id: 'acc-tobagin',
          handle: 'tobagin',
          role: 'admin',
          status: 'online',
        },
        {
          account_id: 'acc-marta',
          handle: 'marta',
          role: 'moderator',
          status: 'offline',
        },
      ],
    });
    vi.spyOn(demo, 'getFriends').mockResolvedValue({
      friends: [
        {
          account_id: 'acc-marta',
          handle: 'marta',
          display_name: 'Marta',
          online: true,
          status: 'online',
          title_name: 'Splatoon 3',
          namespace: 'switch',
          platform: 'switch',
          client: 'harbor',
          label: 'Harbor',
          game_activity: 'connected',
        },
        {
          account_id: 'acc-sw-friend',
          handle: 'hanako',
          display_name: 'Hanako',
          online: true,
          status: 'online',
          namespace: 'switch',
          platform: 'switch',
          client: 'switch',
          label: 'Switch',
        },
      ],
    });

    render(<App clientOverride={demo} />);

    const membersAside = await screen.findByRole('complementary', { name: 'Members' });
    await waitFor(() => {
      expect(within(membersAside).getByText('marta')).toBeInTheDocument();
    });
    expect(within(membersAside).queryByText(/Activity —/i)).toBeNull();
    expect(within(membersAside).queryByText(/Offline —/i)).toBeNull();
    expect(within(membersAside).getByText('Online on Switch')).toBeInTheDocument();

    const martaRow = within(membersAside)
      .getAllByText('marta')
      .map((el) => el.closest('.app-member-row'))
      .find((el): el is HTMLElement => el !== null)!;
    const martaGameWrap = martaRow.querySelector('.app-member-game') as HTMLElement;
    expect(martaGameWrap).toBeInTheDocument();
    expect(martaGameWrap.querySelector('svg')).toBeNull();
    expect(within(martaGameWrap).getByRole('button', { name: 'Splatoon 3 (Harbor)' })).toBeInTheDocument();

    fireEvent.click(screen.getAllByText('Friends')[0]);

    const friendsRegion = await screen.findByRole('region', { name: 'Friends' });
    expect(within(friendsRegion).getByText('Splatoon 3')).toBeInTheDocument();
    expect(within(friendsRegion).getByText('on Harbor')).toBeInTheDocument();
    expect(within(friendsRegion).getByText('Online on Switch')).toBeInTheDocument();
  });

  it('upgrades generic Switch roster console labels to Harbor when friend presence reports Harbor', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'updatePresence').mockResolvedValue({
      mode: 'online',
      status: 'online',
      audience: 'friends',
      members: [
        {
          account_id: 'acc-tobagin',
          handle: 'tobagin',
          role: 'admin',
          status: 'online',
        },
        {
          account_id: 'acc-switchtest',
          handle: 'SwitchTest',
          role: 'member',
          status: 'online',
          platform: 'switch',
          client: 'switch',
          console: 'Switch',
        },
      ],
    });
    vi.spyOn(demo, 'getFriends').mockResolvedValue({
      friends: [
        {
          account_id: 'acc-switchtest',
          handle: 'SwitchTest',
          display_name: 'SwitchTest',
          online: true,
          status: 'online',
          namespace: 'switch',
          platform: 'Switch',
          client: 'harbor',
          label: 'Harbor',
        },
      ],
    });

    render(<App clientOverride={demo} />);

    const membersAside = await screen.findByRole('complementary', { name: 'Members' });
    await waitFor(() => {
      expect(within(membersAside).getByText('Online on Harbor')).toBeInTheDocument();
    });
    expect(within(membersAside).queryByText('Online on Switch')).toBeNull();
  });

  it('defaults game rich presence to Everyone and lets users opt out in Preferences', async () => {
    const demo = new DemoOpenPakClient();
    const presenceSpy = vi.spyOn(demo, 'updatePresence');

    render(<App clientOverride={demo} />);

    const gearBtn = await screen.findByRole('button', { name: 'Preferences' });
    fireEvent.click(gearBtn);

    const privacyTab = await screen.findByRole('button', { name: /Privacy & Presence/i });
    fireEvent.click(privacyTab);

    const everyoneBtn = await screen.findByRole('button', { name: 'Everyone' });
    expect(everyoneBtn).toHaveClass('is-active');

    const toggle = screen.getByRole('checkbox', { name: 'Show current game in rich presence' });
    expect(toggle).toBeChecked();

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(presenceSpy).toHaveBeenCalledWith(expect.objectContaining({ audience: 'nobody' }));
    });
    expect(toggle).not.toBeChecked();

    const friendsOnlyBtn = screen.getByRole('button', { name: 'Friends only' });
    fireEvent.click(friendsOnlyBtn);
    await waitFor(() => {
      expect(presenceSpy).toHaveBeenCalledWith(expect.objectContaining({ audience: 'friends' }));
    });
    expect(toggle).toBeChecked();
  });

  it('links online games directly to their OpenVerse channel without icons and keeps non-channel games as plain text', async () => {
    const demo = new DemoOpenPakClient();
    const verseSpy = vi.spyOn(demo, 'verse');
    vi.spyOn(demo, 'getFriends').mockResolvedValue({ friends: [] });
    vi.spyOn(demo, 'updatePresence').mockResolvedValue({
      mode: 'online',
      status: 'online',
      audience: 'community',
      members: [
        {
          account_id: 'acc-tobagin',
          handle: 'tobagin',
          role: 'admin',
          status: 'online',
        },
        {
          account_id: 'acc-tm',
          handle: 'karttm',
          role: 'member',
          status: 'online',
          platform: 'switch',
          client: 'harbor',
          console: 'Harbor',
          game: 'Mario Kart™ 8 Deluxe',
        },
        {
          account_id: 'acc-nochan',
          handle: 'homebrewdev',
          role: 'member',
          status: 'online',
          platform: 'switch',
          client: 'switch',
          console: 'Switch',
          game: 'Custom Homebrew Runner',
        },
      ],
    });

    render(<App clientOverride={demo} />);

    const membersAside = await screen.findByRole('complementary', { name: 'Members' });
    const tmRow = (await waitFor(() => {
      const row = within(membersAside)
        .getAllByText('karttm')
        .map((el) => el.closest('.app-member-row'))
        .find((el): el is HTMLElement => el !== null);
      expect(row).toBeTruthy();
      return row!;
    }));
    const tmGameWrap = tmRow.querySelector('.app-member-game') as HTMLElement;
    expect(tmGameWrap.querySelector('svg')).toBeNull();
    const gameLink = within(tmGameWrap).getByRole('button', {
      name: 'Mario Kart™ 8 Deluxe (Harbor)',
    });
    expect(gameLink).toHaveClass('app-member-game-link');

    const noChanRow = within(membersAside)
      .getAllByText('homebrewdev')
      .map((el) => el.closest('.app-member-row'))
      .find((el): el is HTMLElement => el !== null)!;
    const noChanGameWrap = noChanRow.querySelector('.app-member-game') as HTMLElement;
    expect(noChanGameWrap.querySelector('svg')).toBeNull();
    expect(within(noChanGameWrap).queryByRole('button')).toBeNull();
    expect(within(noChanGameWrap).getByText('Custom Homebrew Runner (Switch)')).toHaveClass(
      'app-member-game-text',
    );

    fireEvent.click(gameLink);
    await waitFor(() => {
      expect(verseSpy).toHaveBeenCalledWith(expect.objectContaining({ game: 29 }));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
