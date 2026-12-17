import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import { OpenPakClient } from '../api/client';
import { DemoOpenPakClient } from '../api/mock';

describe('Avatar presets and purchased profile icons', () => {
  it('sends { preset } for standard avatars and { reward_item } for profile_icon in OpenPakClient', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ saved: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as any;
    try {
      const client = new OpenPakClient({ baseUrl: 'https://openpak.org' });
      client.setToken('tok-test');

      await client.setAvatarPreset('teal');
      await client.setAvatarPreset('ico-pak-pixel', 'profile_icon');

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const [, firstInit] = fetchMock.mock.calls[0];
      const [, secondInit] = fetchMock.mock.calls[1];
      expect(JSON.parse(firstInit.body as string)).toEqual({ preset: 'teal' });
      expect(JSON.parse(secondInit.body as string)).toEqual({ reward_item: 'ico-pak-pixel' });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('renders Standard avatars and Purchased shop icons in Preferences, equips them, and navigates via Browse shop', async () => {
    const demo = new DemoOpenPakClient();
    const setSpy = vi.spyOn(demo, 'setAvatarPreset');
    render(<App clientOverride={demo} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Preferences' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));

    await waitFor(() => {
      expect(screen.getByText('Standard avatars')).toBeInTheDocument();
      expect(screen.getByText('Purchased shop icons')).toBeInTheDocument();
    });

    const tealTile = screen.getByTitle('Teal');
    const pixelPakTile = screen.getByTitle('Pixel Pak');
    expect(tealTile).toBeInTheDocument();
    expect(pixelPakTile).toBeInTheDocument();

    fireEvent.click(pixelPakTile);

    await waitFor(() => {
      expect(setSpy).toHaveBeenCalledWith('ico-pak-pixel', 'profile_icon');
      expect(screen.getByTitle('Pixel Pak')).toHaveAttribute('aria-pressed', 'true');
    });

    const sidebarUserBtn = screen.getByTitle(/@tobagin/i);
    await waitFor(() => {
      const sidebarImg = sidebarUserBtn.querySelector('img');
      expect(sidebarImg).toHaveAttribute('src', 'https://openpak.org/account/rewards/preview/ico-pak-pixel');
    });

    fireEvent.click(tealTile);
    await waitFor(() => {
      expect(setSpy).toHaveBeenCalledWith('teal', 'preset');
      expect(screen.getByTitle('Teal')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTitle('Pixel Pak')).toHaveAttribute('aria-pressed', 'false');
    });

    const browseShopBtns = screen.getAllByRole('button', { name: 'Browse shop' });
    fireEvent.click(browseShopBtns[0]);
    await waitFor(() => {
      expect(screen.getByLabelText('Rewards and activity')).toBeInTheDocument();
    });
  });

  it('merges owned profile_icon items from getRewards when getAvatarPresets omits them', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getAvatarPresets').mockResolvedValue({
      avatars: [{ id: 'teal', name: 'Teal', url: '/media/avatars/preset/teal', kind: 'preset' }],
    });
    render(<App clientOverride={demo} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Preferences' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));

    await waitFor(() => {
      expect(screen.getByTitle('Pixel Pak')).toBeInTheDocument();
      expect(screen.getByTitle('Star Pilot')).toBeInTheDocument();
    });

    const pixelImg = screen.getByTitle('Pixel Pak').querySelector('img');
    expect(pixelImg).toHaveAttribute('src', 'https://openpak.org/account/rewards/preview/ico-pak-pixel');
  });

  it('refreshes sidebar avatar immediately when equipping a profile_icon from RewardsView', async () => {
    const demo = new DemoOpenPakClient();
    const equipSpy = vi.spyOn(demo, 'equipReward');
    render(<App clientOverride={demo} />);

    await waitFor(() => {
      expect(screen.getAllByText('Rewards').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('Rewards')[0]);

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Shop/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: /Shop/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Profile Icons/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Profile Icons/i }));

    await waitFor(() => {
      expect(screen.getByText('Star Pilot')).toBeInTheDocument();
    });

    const equipButtons = screen.getAllByRole('button', { name: /^Equip$/i });
    fireEvent.click(equipButtons[1]);

    await waitFor(() => {
      expect(equipSpy).toHaveBeenCalledWith('profile_icon', 'ico-star-pilot');
      const sidebarImg = screen.getByTitle(/@tobagin/i).querySelector('img');
      expect(sidebarImg).toHaveAttribute('src', 'https://openpak.org/account/rewards/preview/ico-star-pilot');
    });
  });
});
