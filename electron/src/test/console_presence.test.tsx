import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';

describe('Switch, console, and emulator presence', () => {
  it('renders console-only Switch and Harbor members under Online and preserves Harbor in Activity and ProfilePopover', async () => {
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
      expect(within(membersAside).getByText('@switchplayer')).toBeInTheDocument();
      expect(within(membersAside).getAllByText('@harborracer').length).toBeGreaterThan(0);
    });

    const swRow = within(membersAside).getByText('@switchplayer').closest('button')!;
    expect(within(swRow).getByText('Online on Switch')).toBeInTheDocument();
    expect(within(membersAside).queryByText(/Offline —/i)).toBeNull();

    const hbMemberRow = within(membersAside)
      .getAllByText('@harborracer')
      .map((el) => el.closest('button'))
      .find((btn): btn is HTMLButtonElement => btn !== null && btn.classList.contains('app-member-row'))!;
    expect(within(hbMemberRow).getByText('Mario Kart 8 Deluxe')).toBeInTheDocument();
    expect(within(hbMemberRow).getByText(/Harbor/)).toBeInTheDocument();

    const hbActivityCard = hbMemberRow.closest('.app-members')!.querySelector('.app-activity-card')!;
    expect(hbActivityCard).toBeInTheDocument();
    expect(within(hbActivityCard as HTMLElement).getByText('Harbor')).toBeInTheDocument();

    fireEvent.click(hbMemberRow);
    const hbDialog = await screen.findByRole('dialog', { name: 'Player profile for @harborracer' });
    expect(within(hbDialog).getByText('Mario Kart 8 Deluxe')).toBeInTheDocument();
    expect(within(hbDialog).getByText('Harbor')).toBeInTheDocument();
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
      expect(within(membersAside).getAllByText('@marta').length).toBeGreaterThanOrEqual(2);
    });
    expect(within(membersAside).queryByText(/Offline —/i)).toBeNull();
    expect(within(membersAside).getByText('Online on Switch')).toBeInTheDocument();

    const martaRow = within(membersAside)
      .getAllByText('@marta')
      .map((el) => el.closest('button'))
      .find((btn): btn is HTMLButtonElement => btn !== null && btn.classList.contains('app-member-row'))!;
    expect(within(martaRow).getByText('Splatoon 3')).toBeInTheDocument();
    expect(within(martaRow).getByText(/Harbor/)).toBeInTheDocument();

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
});
