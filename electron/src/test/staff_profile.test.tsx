import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import type { RewardsSnapshot } from '../api/types';

describe('Staff profile inspection, moderation controls, Rewards card alignment, and plain usernames', () => {
  it('legacy rollback: allows admin to inspect non-friend profile, apply moderation actions, and toggle roles', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const demo = new DemoOpenPakClient();
    const cardSpy = vi.spyOn(demo, 'getPlayerCard');
    const modSpy = vi.spyOn(demo, 'moderatePlayer');
    const commSpy = vi.spyOn(demo, 'community');

    render(<App clientOverride={demo} />);

    const membersAside = await screen.findByRole('complementary', { name: 'Members' });
    const noraBtn = await within(membersAside).findByText('nora');
    fireEvent.click(noraBtn);

    const dialog = await screen.findByRole('dialog', { name: 'Player profile for @nora' });
    await waitFor(() => {
      expect(within(dialog).getByTestId('staff-account-info')).toBeInTheDocument();
    });
    expect(cardSpy).toHaveBeenCalledWith('acc-nora', { staffView: true });
    expect(within(dialog).getByText('Admin View')).toBeInTheDocument();
    expect(within(dialog).queryByText('Private Profile')).not.toBeInTheDocument();

    const infoBox = within(dialog).getByTestId('staff-account-info');
    expect(within(infoBox).getByText('nora@openpak.test')).toBeInTheDocument();
    expect(within(infoBox).getByText(/SW-1024-8810-4412/)).toBeInTheDocument();

    // Warn target member
    const modBox = within(dialog).getByTestId('staff-moderation-box');
    fireEvent.click(within(modBox).getByRole('button', { name: 'Warn' }));
    fireEvent.change(within(modBox).getByLabelText('Moderation reason'), {
      target: { value: 'Off-topic spam' },
    });
    fireEvent.click(within(modBox).getByRole('button', { name: 'Confirm Warn' }));

    await waitFor(() => {
      expect(modSpy).toHaveBeenCalledWith('acc-nora', {
        action: 'warn',
        reason: 'Off-topic spam',
        hours: undefined,
      });
      expect(within(dialog).getByText('1 warning')).toBeInTheDocument();
    });

    // Mute target for 24 hours and verify Lift Mute appears, then lift mute
    fireEvent.click(within(modBox).getByRole('button', { name: 'Mute' }));
    fireEvent.change(within(modBox).getByLabelText('Mute duration'), { target: { value: '24' } });
    fireEvent.change(within(modBox).getByLabelText('Moderation reason'), {
      target: { value: 'Flooding chat' },
    });
    fireEvent.click(within(modBox).getByRole('button', { name: 'Confirm Restrict' }));

    await waitFor(() => {
      expect(modSpy).toHaveBeenCalledWith('acc-nora', {
        action: 'restrict',
        reason: 'Flooding chat',
        hours: 24,
      });
      expect(within(dialog).getByText('Muted')).toBeInTheDocument();
      expect(within(modBox).getByRole('button', { name: 'Lift Mute' })).toBeInTheDocument();
    });

    fireEvent.click(within(modBox).getByRole('button', { name: 'Lift Mute' }));
    fireEvent.click(within(modBox).getByRole('button', { name: 'Confirm Lift Mute' }));
    await waitFor(() => {
      expect(modSpy).toHaveBeenCalledWith('acc-nora', {
        action: 'restore',
        reason: '',
        hours: undefined,
      });
      expect(within(dialog).getByText('Active')).toBeInTheDocument();
    });

    // Ban and unban target account
    fireEvent.click(within(modBox).getByRole('button', { name: 'Ban' }));
    fireEvent.change(within(modBox).getByLabelText('Moderation reason'), {
      target: { value: 'Severe abuse' },
    });
    fireEvent.click(within(modBox).getByRole('button', { name: 'Confirm Ban' }));

    await waitFor(() => {
      expect(modSpy).toHaveBeenCalledWith('acc-nora', {
        action: 'ban',
        reason: 'Severe abuse',
        hours: undefined,
      });
      expect(within(dialog).getByText('Banned')).toBeInTheDocument();
      expect(within(infoBox).getByText('Severe abuse')).toBeInTheDocument();
      expect(within(modBox).getByRole('button', { name: 'Unban' })).toBeInTheDocument();
    });

    fireEvent.click(within(modBox).getByRole('button', { name: 'Unban' }));
    fireEvent.change(within(modBox).getByLabelText('Moderation reason'), {
      target: { value: 'Appeal approved' },
    });
    fireEvent.click(within(modBox).getByRole('button', { name: 'Confirm Unban' }));

    await waitFor(() => {
      expect(modSpy).toHaveBeenCalledWith('acc-nora', {
        action: 'unban',
        reason: 'Appeal approved',
        hours: undefined,
      });
      expect(within(dialog).getByText('Active')).toBeInTheDocument();
    });

    // Admin toggles developer role on target
    fireEvent.click(within(modBox).getByRole('button', { name: /Grant developer/i }));
    await waitFor(() => {
      expect(commSpy).toHaveBeenCalledWith({
        action: 'grant',
        target: 'acc-nora',
        role: 'developer',
      });
      expect(within(modBox).getByRole('button', { name: /Revoke developer/i })).toBeInTheDocument();
    });
  });

  it('hides staff inspection and shows Private Profile for regular members viewing non-friends', async () => {
    const demo = new DemoOpenPakClient();
    const baseCommunity = demo.community.bind(demo);
    vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
      const snap = await baseCommunity(cmd);
      return { ...snap, roles: ['member'] };
    });
    const cardSpy = vi.spyOn(demo, 'getPlayerCard');

    render(<App clientOverride={demo} />);

    const membersAside = await screen.findByRole('complementary', { name: 'Members' });
    const noraBtn = await within(membersAside).findByText('nora');
    fireEvent.click(noraBtn);

    const dialog = await screen.findByRole('dialog', { name: 'Player profile for @nora' });
    await waitFor(() => {
      expect(cardSpy).toHaveBeenCalledWith('acc-nora', { staffView: false });
      expect(within(dialog).getByText('Private Profile')).toBeInTheDocument();
    });
    expect(within(dialog).queryByTestId('staff-account-info')).not.toBeInTheDocument();
    expect(within(dialog).queryByTestId('staff-moderation-box')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Warn' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Mute' })).not.toBeInTheDocument();
  });

  it('aligns Rewards mission card bottoms uniformly across 1-line and 2-line titles', async () => {
    const demo = new DemoOpenPakClient();
    const snapshot: RewardsSnapshot = {
      balance: 20,
      today_points: 0,
      today_cap: 300,
      today_percent: 0,
      play_time: '0 min',
      owned: 0,
      ready: 0,
      affordable: 0,
      slots: [],
      ready_tiles: [],
      tiles: [
        {
          key: 'xbox-pioneer',
          name: 'Xbox pioneer',
          label: 'Xbox pioneer',
          description: 'Play on Xbox',
          img: '/account/rewards/preview/badge-pioneer-xbox',
          state: 'progress',
          percent: 3,
          progress: '0 min / 15 min',
          reward: 'Get 5 points + badge',
          claim_text: 'Claim',
          mission_id: 'xbox-pioneer',
          period: 'once',
        },
        {
          key: 'mkds-first',
          name: 'First online session: Mario Kart DS',
          label: 'First online session: Mario Kart DS',
          description: 'Play Mario Kart DS online',
          img: '/account/rewards/preview/badge-first-kart-mkds',
          state: 'progress',
          percent: 3,
          progress: '0 / 1',
          reward: 'Get 5 points + badge',
          claim_text: 'Claim',
          mission_id: 'mkds-first',
          period: 'once',
        },
      ],
      done: [],
      ledger: [],
      shop: [],
      upcoming: [],
      mine: [],
    };
    vi.spyOn(demo, 'getRewards').mockResolvedValue(snapshot);

    render(<App clientOverride={demo} />);

    await waitFor(() => expect(screen.getAllByText('Rewards').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Rewards')[0]);

    const shortTitle = await screen.findByText('Xbox pioneer');
    const longTitle = await screen.findByText('First online session: Mario Kart DS');

    for (const el of [shortTitle, longTitle]) {
      expect(el).toHaveClass('rw-tile-title');
      const card = el.closest('.rw-tile') as HTMLElement;
      expect(card).not.toBeNull();
      const bottom = card.querySelector('.rw-tile-bottom');
      expect(bottom).not.toBeNull();
      const progress = bottom!.querySelector('.rw-tile-progress');
      expect(progress).toHaveClass('truncate');
      const reward = bottom!.querySelector('.rw-tile-reward');
      expect(reward).toHaveTextContent('Get 5 points + badge');
    }
  });

  it('shows plain usernames on Friends list and @username in Profile dialogs', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    await waitFor(() => expect(screen.getAllByText('Friends').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Friends')[0]);

    const friendsRegion = await screen.findByRole('region', { name: 'Friends' });
    const martaRowBtn = await within(friendsRegion).findByRole('button', { name: 'marta' });
    expect(martaRowBtn).toBeInTheDocument();
    expect(within(friendsRegion).queryByText('@marta')).not.toBeInTheDocument();

    fireEvent.click(martaRowBtn);
    const dialog = await screen.findByRole('dialog', { name: 'Player profile for @marta' });
    expect(within(dialog).getByText('@marta')).toBeInTheDocument();
  });
});
