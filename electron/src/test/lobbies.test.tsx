import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DemoOpenPakClient } from '../api/mock';
import { ProfilePopover } from '../components/ProfilePopover';
import { AppProvider, useApp } from '../state/AppContext';
import { VoiceProvider } from '../state/VoiceContext';
import { resolveLobbyTheme } from '../styles/lobbyThemes';
import { FindPlayersView } from '../views/FindPlayersView';

function LobbyScreen() {
  const { snapshot } = useApp();
  return snapshot ? (
    <VoiceProvider>
      <FindPlayersView />
      <ProfilePopover />
    </VoiceProvider>
  ) : null;
}

async function openRoom(staffView: boolean, staffRole = false) {
  const demo = new DemoOpenPakClient();
  const community = await demo.community({ action: 'list' });
  vi.spyOn(demo, 'community').mockResolvedValue({
    ...community,
    roles: [staffRole ? 'moderator' : 'member'],
    channels: community.channels.filter((channel) => channel.category !== 'staff'),
  });
  vi.spyOn(demo, 'getLobbies').mockResolvedValue({
    staff_view: staffView,
    games: [{
      title: 'Test Racers',
      available: true,
      rooms: [{
        private: true, capacity: 8, players: ['racer-a', 'racer-b', 'pid:77', ''],
        members: [
          { account_id: 'racer-a', handle: 'swift', is_host: true },
          { account_id: 'racer-b', handle: 'drift' },
          { account_id: 'pid:77' },
          { account_id: '' },
        ],
        gid: 1942, open: false, code: 'RACE42', password: 'pitstop',
        game_mode: 0, policy: 2, description: 'Final lap practice',
      }],
    }],
  });
  const profile = vi.spyOn(demo, 'getPlayerCard').mockResolvedValue({
    account_id: 'racer-b', handle: 'drift', relationship: 'none', recent: [],
  });
  render(<AppProvider clientOverride={demo}><LobbyScreen /></AppProvider>);
  fireEvent.click(await screen.findByRole('button', { name: /Test Racers/ }));
  expect(screen.queryByText(/[0-9]+ public spots?/i)).not.toBeInTheDocument();
  return profile;
}

describe('Lobbies room inspection', () => {
  it('shows the full staff snapshot and opens a non-friend profile', async () => {
    const profile = await openRoom(true);
    for (const text of ['Staff view', 'GID #1942', 'Closed', 'Code: RACE42', 'Password: pitstop',
      'Mode 0', 'Policy 2', 'Final lap practice', 'pid:77', 'Player 4']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: /@swift.*Host/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /pid:77|Player 4/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /@drift/ }));
    expect(await screen.findByRole('dialog', { name: 'Player profile for @drift' })).toBeInTheDocument();
    expect(profile).toHaveBeenCalledWith('racer-b', { staffView: false });
  });

  it('keeps inspection available to staff without the snapshot badge', async () => {
    await openRoom(false, true);
    expect(screen.getByText('GID #1942')).toBeInTheDocument();
    expect(screen.queryByText('Staff view')).not.toBeInTheDocument();
  });

  it('hides private slots and metadata from members even if the payload includes them', async () => {
    await openRoom(false);
    expect(screen.getByText(/Private room roster hidden/)).toBeInTheDocument();
    expect(screen.queryAllByText(/Staff view|GID|1942|RACE42|pitstop|Closed|Mode 0|Policy 2|Final lap practice|@swift|@drift|pid:77|Player 4|Host/)).toHaveLength(0);
  });

  it('shows active players on 0-room games, menu sessions, and supports handle search for staff', async () => {
    const demo = new DemoOpenPakClient();
    const community = await demo.community({ action: 'list' });
    vi.spyOn(demo, 'community').mockResolvedValue({
      ...community,
      roles: ['admin'],
      channels: community.channels.filter((channel) => channel.category !== 'staff'),
    });
    vi.spyOn(demo, 'getLobbies').mockResolvedValue({
      staff_view: true,
      games: [],
      status_titles: [{ title_id: '0100152000022000', namespace: 'switch', players: 1, name: 'Mario Kart 8 Deluxe' }],
      active_players: [
        {
          account_id: 'acct-mk8',
          handle: 'racer_max',
          namespace: 'switch',
          title_id: '0100152000022000',
          title: 'Mario Kart 8 Deluxe',
          client: 'harbor',
          os: 'linux',
          idle: true,
        },
        {
          account_id: 'acct-menu',
          handle: 'menu_pat',
          namespace: 'switch',
          client: 'switch',
        },
        {
          account_id: 'acct-harbor-menu',
          handle: 'SwitchTest',
          namespace: 'switch',
          client: 'harbor',
          os: 'linux',
        },
      ],
    });
    const profile = vi.spyOn(demo, 'getPlayerCard').mockResolvedValue({
      account_id: 'acct-mk8',
      handle: 'racer_max',
      relationship: 'none',
      recent: [],
    });
    render(<AppProvider clientOverride={demo}><LobbyScreen /></AppProvider>);

    expect(await screen.findByText('Mario Kart 8 Deluxe')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /@racer_max/ })).toHaveTextContent('Harbor · linux');
    expect(screen.getByText('Idle')).toBeInTheDocument();
    expect(screen.getByText('Online on console menu')).toBeInTheDocument();

    const switchMenuBtn = screen.getByRole('button', { name: /@menu_pat/ });
    expect(switchMenuBtn).toHaveTextContent('Switch');
    const harborMenuBtn = screen.getByRole('button', { name: /@SwitchTest/ });
    expect(harborMenuBtn).toHaveTextContent('Harbor · linux');
    expect(harborMenuBtn).not.toHaveTextContent(/\bSwitch\b/);

    fireEvent.click(screen.getByRole('button', { name: /Online on console menu/ }));
    expect(screen.queryByRole('button', { name: /@menu_pat/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /@SwitchTest/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Online on console menu/ }));
    expect(screen.getByRole('button', { name: /@menu_pat/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /@SwitchTest/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /@racer_max/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Player profile for @racer_max' });
    expect(dialog).toHaveTextContent('Harbor');
    expect(profile).toHaveBeenCalledWith('acct-mk8', { staffView: true });

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search active games' }), { target: { value: 'menu_pat' } });
    expect(screen.getByText('0 games · 0 rooms')).toBeInTheDocument();
    expect(screen.queryByLabelText('Active players in Mario Kart 8 Deluxe')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /@menu_pat/ })).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search active games' }), { target: { value: 'racer_max' } });
    expect(screen.getByLabelText('Active players in Mario Kart 8 Deluxe')).toBeInTheDocument();
    expect(screen.queryByText('Online on console menu')).not.toBeInTheDocument();
  });

  it('hides active_players and menu sessions from non-staff members even when present', async () => {
    const demo = new DemoOpenPakClient();
    const community = await demo.community({ action: 'list' });
    vi.spyOn(demo, 'community').mockResolvedValue({
      ...community,
      roles: ['member'],
      channels: community.channels.filter((channel) => channel.category !== 'staff'),
    });
    vi.spyOn(demo, 'getLobbies').mockResolvedValue({
      staff_view: false,
      games: [],
      status_titles: [{ title_id: '0100152000022000', namespace: 'switch', players: 1, name: 'Solo Title' }],
      active_players: [
        {
          account_id: 'acct-hidden-1',
          handle: 'secret_player',
          namespace: 'switch',
          title_id: '0100152000022000',
          title: 'Solo Title',
        },
        {
          account_id: 'acct-hidden-2',
          handle: 'secret_menu',
          namespace: 'switch',
        },
      ],
    });
    render(<AppProvider clientOverride={demo}><LobbyScreen /></AppProvider>);
    expect(await screen.findByText('Solo Title')).toBeInTheDocument();
    expect(screen.queryByText(/@secret_player|@secret_menu|Online on console menu/)).not.toBeInTheDocument();
  });

  it('resolves Switch title_ids aliases to YouTube and falls back to /titles/icon/<TITLEID> art', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getCatalogue').mockResolvedValue({
      items: [
        {
          id: 901,
          kind: 'title',
          name: 'YouTube',
          console: 'Switch',
          status: 'no-multiplayer',
          votable: false,
          verse_url: '',
          title_id: '01003A400C3DA000',
          title_ids: ['01003A400C3DA000', '05003A400C3DA000'],
          art_url: '/titles/icon/01003A400C3DA000',
        },
      ],
    });
    vi.spyOn(demo, 'getLobbies').mockResolvedValue({
      staff_view: false,
      online: 2,
      networks: { switch: 2 },
      games: [],
      status_titles: [
        { title_id: '05003a400c3da000', namespace: 'switch', players: 1 },
        { title_id: '01003b3f305ea000', namespace: 'switch', players: 1 },
      ],
    });
    const { container } = render(<AppProvider clientOverride={demo}><LobbyScreen /></AppProvider>);
    expect(await screen.findByText('YouTube')).toBeInTheDocument();
    expect(screen.getByText('01003b3f305ea000')).toBeInTheDocument();
    const imgs = Array.from(container.querySelectorAll('img')).map((el) => el.getAttribute('src'));
    expect(imgs).toContain('https://openpak.org/titles/icon/01003A400C3DA000');
    expect(imgs).toContain('https://openpak.org/titles/icon/01003B3F305EA000');
  });

  it('applies pure-CSS game theme attributes, custom properties, and room seat bars without image backdrops', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getLobbies').mockResolvedValue({
      staff_view: false,
      online: 14,
      networks: { switch: 14 },
      playing: [
        { title: 'Mario Kart 8 Deluxe', console: 'Switch', network: 'switch', players: 6 },
        { title: 'Splatoon 3', console: 'Switch', network: 'switch', players: 4 },
      ],
      status_titles: [
        { title_id: '01003b3f305ea000', namespace: 'switch', players: 4 },
      ],
      games: [
        {
          title: 'Mario Kart 8 Deluxe',
          available: true,
          rooms: [{ capacity: 8, players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] }],
        },
      ],
    });

    const { container } = render(<AppProvider clientOverride={demo}><LobbyScreen /></AppProvider>);
    expect(await screen.findByText('Mario Kart 8 Deluxe')).toBeInTheDocument();
    expect(screen.getByText('Splatoon 3')).toBeInTheDocument();
    expect(screen.getByText('01003b3f305ea000')).toBeInTheDocument();

    expect(container.querySelectorAll('.gm-art-backdrop')).toHaveLength(0);

    const cards = Array.from(container.querySelectorAll<HTMLElement>('.gm-game-card-themed'));
    expect(cards).toHaveLength(3);

    const mkTheme = resolveLobbyTheme({ title: 'Mario Kart 8 Deluxe', console: 'Switch', network: 'switch' });
    const splatTheme = resolveLobbyTheme({ title: 'Splatoon 3', console: 'Switch', network: 'switch' });
    const fallbackTheme = resolveLobbyTheme({
      title: '01003b3f305ea000',
      console: 'Switch',
      network: 'switch',
      titleId: '01003b3f305ea000',
    });

    const mkCard = cards.find((el) => el.dataset.lobbyTheme === mkTheme.id);
    const splatCard = cards.find((el) => el.dataset.lobbyTheme === splatTheme.id);
    const fallbackCard = cards.find((el) => el.dataset.lobbyTheme === fallbackTheme.id);

    expect(mkCard).toBeDefined();
    expect(mkCard?.dataset.lobbyPattern).toBe(mkTheme.pattern);
    expect(mkCard?.style.getPropertyValue('--lobby-accent')).toBe(mkTheme.primary);
    expect(mkCard?.style.getPropertyValue('--lobby-accent-2')).toBe(mkTheme.secondary);

    expect(splatCard).toBeDefined();
    expect(splatCard?.dataset.lobbyPattern).toBe(splatTheme.pattern);
    expect(splatCard?.style.getPropertyValue('--lobby-accent')).toBe(splatTheme.primary);
    expect(splatCard?.style.getPropertyValue('--lobby-accent-2')).toBe(splatTheme.secondary);

    expect(fallbackCard).toBeDefined();
    expect(fallbackCard?.dataset.lobbyPattern).toBe(fallbackTheme.pattern);
    expect(fallbackCard?.style.getPropertyValue('--lobby-accent')).toBe(fallbackTheme.primary);
    expect(fallbackCard?.style.getPropertyValue('--lobby-accent-2')).toBe(fallbackTheme.secondary);

    fireEvent.click(screen.getByRole('button', { name: /Mario Kart 8 Deluxe/ }));
    const bar = container.querySelector<HTMLElement>('.gm-room-bar');
    const barFill = container.querySelector<HTMLElement>('.gm-room-bar-fill');
    expect(bar).toBeInTheDocument();
    expect(barFill).toBeInTheDocument();
    expect(barFill?.style.width).toBe('75%');

    for (const el of Array.from(container.querySelectorAll<HTMLElement>('.gm-game-card-themed, .gm-room-row'))) {
      expect(el.getAttribute('style') ?? '').not.toMatch(/url\(/i);
    }
    const imgs = Array.from(container.querySelectorAll('img')).map((el) => el.getAttribute('src'));
    expect(imgs).toContain('https://openpak.org/titles/icon/01003B3F305EA000');
  });
});
