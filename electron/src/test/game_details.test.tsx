import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DemoOpenPakClient } from '../api/mock';
import { AppProvider } from '../state/AppContext';
import { GameReportsView } from '../views/GameReportsView';
import { OpenVerseView } from '../views/OpenVerseView';

describe('Detailed game progress & OpenVerse game views', () => {
  it('renders Supported games KPIs, Featured Hero, progress ring, feature checklist, and non-votable No multiplayer cards', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getGameReports').mockResolvedValue({ options: [] });
    vi.spyOn(demo, 'getCatalogue').mockResolvedValue({
      items: [
        {
          id: 29,
          kind: 'title',
          name: 'Mario Kart 8 Deluxe',
          console: 'Switch',
          status: 'live',
          votable: false,
          verse_url: '/game/29',
          art_url: '/titles/icon/0100152000022000',
          title_id: '0100152000022000',
          backend: 'NEX',
          features_done: 5,
          features_total: 7,
          progress: 71,
          features: [
            { label: 'Online matchmaking', supported: true },
            { label: 'Friend lobbies', supported: true },
            { label: 'Worldwide VS races', supported: true },
            { label: 'Regional VS races', supported: true },
            { label: 'Battle mode', supported: true },
            { label: 'Tournaments', supported: false },
            { label: 'Time Trial ghosts', supported: false },
          ],
        },
        {
          id: 99,
          kind: 'title',
          name: 'Super Mario Party Jamboree',
          console: 'Switch',
          status: 'requestable',
          votable: true,
          votes: 12,
          voted: false,
          verse_url: '',
          art_url: '/titles/icon/0100965017338000',
          title_id: '0100965017338000',
          features_done: 0,
          features_total: 2,
          progress: 0,
          features: [
            { label: 'Online matchmaking', supported: false },
            { label: 'Koopathlon mode', supported: false },
          ],
        },
        {
          id: 901,
          kind: 'title',
          name: 'YouTube',
          console: 'Switch',
          status: 'no-multiplayer',
          votable: false,
          verse_url: '',
          art_url: '/titles/icon/01003A400C3DA000',
          title_id: '01003A400C3DA000',
          title_ids: ['01003A400C3DA000', '05003A400C3DA000'],
          notes: 'Media app tracked for Switch presence only.',
        },
      ],
    });
    vi.spyOn(demo, 'getLobbies').mockResolvedValue({
      staff_view: false,
      online: 4,
      networks: { switch: 4 },
      games: [],
      status_titles: [{ title_id: '0100152000022000', namespace: 'switch', players: 4 }],
    });

    render(
      <AppProvider clientOverride={demo}>
        <GameReportsView />
      </AppProvider>,
    );

    const tabs = await screen.findAllByRole('tab');
    fireEvent.click(tabs[1]);

    expect(await screen.findByLabelText('Featured game')).toBeInTheDocument();
    expect(screen.getByText('Online now')).toBeInTheDocument();
    expect(screen.getByText('4 players online')).toBeInTheDocument();
    expect(screen.getByLabelText('Players online')).toBeInTheDocument();
    expect(screen.getAllByLabelText('71% complete').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Online matchmaking').length).toBeGreaterThan(0);
    expect(screen.getAllByText('No multiplayer').length).toBeGreaterThan(0);

    const voteButtons = screen.getAllByRole('button', { name: /Vote · 12/i });
    expect(voteButtons).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Vote · 0/i })).not.toBeInTheDocument();
  });

  it('renders toggleable compact GameHeroCard above OpenVerse feed when verse_url exists', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getCatalogue').mockResolvedValue({
      items: [
        {
          id: 29,
          kind: 'title',
          name: 'Mario Kart 8 Deluxe',
          console: 'Switch',
          status: 'live',
          votable: false,
          verse_url: '/game/29',
          art_url: '/titles/icon/0100152000022000',
          title_id: '0100152000022000',
          backend: 'NEX',
          features_done: 3,
          features_total: 4,
          progress: 75,
          features: [
            { label: 'Online matchmaking', supported: true },
            { label: 'Friend lobbies', supported: true },
            { label: 'Worldwide VS races', supported: true },
            { label: 'Tournaments', supported: false },
          ],
        },
      ],
    });
    vi.spyOn(demo, 'getLobbies').mockResolvedValue({
      staff_view: false,
      online: 3,
      networks: { switch: 3 },
      games: [],
      status_titles: [{ title_id: '0100152000022000', namespace: 'switch', players: 3 }],
    });
    vi.spyOn(demo, 'verse').mockResolvedValue({
      unavailable: 0,
      posts: [
        {
          id: 'p1',
          author: 'marta',
          created: '2026-12-16T12:00:00Z',
          yeahs: 2,
          yeahed: false,
          body: 'Clean lobby tonight!',
          replies: 0,
        },
      ],
      writable: true,
      canReact: true,
    });

    render(
      <AppProvider clientOverride={demo}>
        <OpenVerseView gameId={29} />
      </AppProvider>,
    );

    expect(await screen.findByLabelText('Mario Kart 8 Deluxe details')).toBeInTheDocument();
    expect(screen.getByLabelText('75% complete')).toBeInTheDocument();
    expect(await screen.findByText('3 players online')).toBeInTheDocument();
    expect(screen.getByText('Online matchmaking')).toBeInTheDocument();
    expect(await screen.findByText('Clean lobby tonight!')).toBeInTheDocument();
    expect(screen.queryByText(/^0$/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Hide details/i }));
    expect(screen.queryByLabelText('Mario Kart 8 Deluxe details')).not.toBeInTheDocument();
    expect(screen.getByText('Clean lobby tonight!')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Details/i }));
    expect(screen.getByLabelText('Mario Kart 8 Deluxe details')).toBeInTheDocument();
  });

  it('renders full GameHeroCard without calling verse feed when verse_url is absent', async () => {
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
          art_url: '/titles/icon/01003A400C3DA000',
          title_id: '01003A400C3DA000',
          title_ids: ['01003A400C3DA000', '05003A400C3DA000'],
          notes: 'Media app tracked in the Switch library catalog.',
        },
      ],
    });
    vi.spyOn(demo, 'getLobbies').mockResolvedValue({
      staff_view: false,
      online: 0,
      networks: {},
      games: [],
    });
    const verseSpy = vi.spyOn(demo, 'verse');

    render(
      <AppProvider clientOverride={demo}>
        <OpenVerseView gameId={901} />
      </AppProvider>,
    );

    expect(await screen.findByLabelText('YouTube details')).toBeInTheDocument();
    expect(screen.getByText('01003A400C3DA000 · 05003A400C3DA000')).toBeInTheDocument();
    expect(screen.getAllByText('No multiplayer').length).toBeGreaterThan(0);
    expect(screen.getByText('OpenVerse community posts open once a game reaches beta or live.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All games/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(verseSpy).not.toHaveBeenCalled();
    });
    expect(screen.queryByRole('tab', { name: /Latest/i })).not.toBeInTheDocument();
  });
});
