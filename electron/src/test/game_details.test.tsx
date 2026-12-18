import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DemoOpenPakClient } from '../api/mock';
import type { CalendarEvent } from '../api/types';
import { AppProvider } from '../state/AppContext';
import {
  eventMatchesGame,
  formatEventCode,
  formatEventCountdown,
  selectChannelEvents,
} from '../utils/gameEvents';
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

  it('renders collapsible compact GameHeroCard starting retracted above OpenVerse feed when verse_url exists', async () => {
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

    const card = await screen.findByLabelText('Mario Kart 8 Deluxe details');
    expect(card).toHaveClass('is-collapsible');
    expect(card).not.toHaveClass('is-expanded');
    expect(screen.getByLabelText('75% complete')).toBeInTheDocument();
    expect(await screen.findByText('3 players online')).toBeInTheDocument();
    expect(await screen.findByText('Clean lobby tonight!')).toBeInTheDocument();
    expect(screen.queryByText(/^0$/)).not.toBeInTheDocument();
    // Retracted by default: expanded body content is hidden.
    expect(within(card).queryByText('Online matchmaking')).not.toBeInTheDocument();
    expect(within(card).queryByText('0100152000022000')).not.toBeInTheDocument();

    // Redundant toolbar Details button is removed; expand/retract via the compact card itself.
    expect(screen.queryByRole('button', { name: /^(Hide )?Details$/i })).not.toBeInTheDocument();

    // Expand via clicking the compact header trigger.
    const headerTrigger = within(card).getByRole('button', { name: /Mario Kart 8 Deluxe/i });
    fireEvent.click(headerTrigger);
    expect(card).toHaveClass('is-expanded');
    expect(within(card).getByText('Online matchmaking')).toBeInTheDocument();
    expect(within(card).getByText('0100152000022000')).toBeInTheDocument();

    // Retract via clicking the compact header trigger again.
    fireEvent.click(headerTrigger);
    expect(card).not.toHaveClass('is-expanded');
    expect(within(card).queryByText('Online matchmaking')).not.toBeInTheDocument();
    expect(screen.getByText('Clean lobby tonight!')).toBeInTheDocument();
  });

  it('displays live and soon-upcoming matching game events inside OpenVerse channel', async () => {
    const now = Date.now();
    const demo = new DemoOpenPakClient();
    const baseCommunity = demo.community.bind(demo);
    const liveCup: CalendarEvent = {
      id: 'mk8d-cup-live',
      game: 'Mario Kart 8 Deluxe · Switch',
      title: 'Weekend Grand Prix #51',
      detail: '150cc · Open tournament',
      code: '901110897879',
      channel: 'mario-kart',
      start: new Date(now - 30 * 60000).toISOString(),
      end: new Date(now + 2 * 3600000).toISOString(),
      remind: false,
    };
    const upcomingCup: CalendarEvent = {
      id: 'mk8d-cup-next',
      game: 'Mario Kart 8 Deluxe · Switch',
      title: 'Sunday Circuit Cup',
      channel: 'mario-kart',
      start: new Date(now + 6 * 3600000).toISOString(),
      end: new Date(now + 10 * 3600000).toISOString(),
      remind: false,
    };
    const wiiUCup: CalendarEvent = {
      id: 'mk8-wiiu-live',
      game: 'Mario Kart 8 · Wii U',
      title: 'Wii U Only Cup',
      channel: 'mario-kart',
      start: new Date(now - 30 * 60000).toISOString(),
      end: new Date(now + 2 * 3600000).toISOString(),
    };
    const endedCup: CalendarEvent = {
      id: 'mk8d-cup-ended',
      game: 'Mario Kart 8 Deluxe · Switch',
      title: 'Last Week Cup',
      channel: 'mario-kart',
      start: new Date(now - 5 * 3600000).toISOString(),
      end: new Date(now - 3600000).toISOString(),
    };
    const commSpy = vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
      const snap = await baseCommunity(cmd);
      return { ...snap, events: [liveCup, upcomingCup, wiiUCup, endedCup] };
    });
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
        },
      ],
    });
    vi.spyOn(demo, 'getLobbies').mockResolvedValue({
      staff_view: false,
      online: 0,
      networks: {},
      games: [],
    });
    vi.spyOn(demo, 'verse').mockResolvedValue({
      unavailable: 0,
      posts: [],
      writable: true,
      canReact: true,
    });

    render(
      <AppProvider clientOverride={demo}>
        <OpenVerseView gameId={29} />
      </AppProvider>,
    );

    const eventsBox = await screen.findByLabelText('Game events');
    const liveCard = within(eventsBox).getByText('Weekend Grand Prix #51').closest('article')!;
    const upcomingCard = within(eventsBox).getByText('Sunday Circuit Cup').closest('article')!;
    expect(within(liveCard).getByText('Live now')).toBeInTheDocument();
    expect(within(liveCard).getByText('9011-1089-7879')).toBeInTheDocument();
    expect(within(liveCard).queryByRole('button', { name: /Remind me/i })).not.toBeInTheDocument();
    expect(within(eventsBox).queryByText('Wii U Only Cup')).not.toBeInTheDocument();
    expect(within(eventsBox).queryByText('Last Week Cup')).not.toBeInTheDocument();

    fireEvent.click(within(liveCard).getByRole('button', { name: /Copy code 9011-1089-7879/i }));
    expect(await within(liveCard).findByRole('button', { name: /Copied 9011-1089-7879/i })).toBeInTheDocument();

    fireEvent.click(within(upcomingCard).getByRole('button', { name: /Remind me/i }));
    await waitFor(() => {
      expect(commSpy).toHaveBeenCalledWith({ action: 'remind', event: 'mk8d-cup-next' });
    });
    expect(within(liveCard).getByRole('button', { name: /Calendar/i })).toBeInTheDocument();
  });

  it('matches events accurately by title, console, dual edition, and upcoming window', () => {
    expect(formatEventCode('901110897879')).toBe('9011-1089-7879');
    expect(formatEventCode('4821-9034-1122')).toBe('4821-9034-1122');
    const now = Date.parse('2026-12-18T19:00:00Z');
    const mk8dGame = { name: 'Mario Kart 8 Deluxe', console: 'Switch' };
    const mk8WiiUGame = { name: 'Mario Kart 8', console: 'Wii U' };
    const pokemonViolet = { name: 'Pokémon Violet', console: 'Switch' };
    const splat3 = { name: 'Splatoon 3', console: 'Switch' };

    expect(
      eventMatchesGame(
        {
          id: '1',
          game: 'Mario Kart 8 Deluxe · Switch',
          title: 'Cup',
          start: '2026-12-18T18:00:00Z',
          end: '2026-12-18T21:00:00Z',
        },
        mk8dGame,
      ),
    ).toBe(true);
    expect(
      eventMatchesGame(
        {
          id: '2',
          game: 'Mario Kart 8 · Wii U',
          title: 'Cup',
          start: '2026-12-18T18:00:00Z',
          end: '2026-12-18T21:00:00Z',
        },
        mk8dGame,
      ),
    ).toBe(false);
    expect(
      eventMatchesGame(
        {
          id: '3',
          game: 'Mario Kart 8 · Wii U',
          title: 'Cup',
          start: '2026-12-18T18:00:00Z',
          end: '2026-12-18T21:00:00Z',
        },
        mk8WiiUGame,
      ),
    ).toBe(true);
    expect(
      eventMatchesGame(
        {
          id: '4',
          game: 'Pokémon Scarlet & Violet',
          title: 'Tera Raid',
          start: '2026-12-18T18:00:00Z',
          end: '2026-12-18T21:00:00Z',
        },
        pokemonViolet,
      ),
    ).toBe(true);

    const splatSelected = selectChannelEvents(
      [
        {
          id: 'rot-live',
          game: 'Splatoon 3',
          title: 'Stage rotation',
          start: '2026-12-18T18:00:00Z',
          end: '2026-12-18T20:00:00Z',
        },
        {
          id: 'rot-upcoming',
          game: 'Splatoon 3',
          title: 'Stage rotation',
          start: '2026-12-18T20:00:00Z',
          end: '2026-12-18T22:00:00Z',
        },
        {
          id: 'fest-live',
          game: 'Splatoon 3',
          title: 'Winter Fest',
          start: '2026-12-18T12:00:00Z',
          end: '2026-12-19T12:00:00Z',
        },
        {
          id: 'too-far',
          game: 'Splatoon 3',
          title: 'Next Week Cup',
          start: '2026-12-23T12:00:00Z',
          end: '2026-12-23T18:00:00Z',
        },
      ],
      splat3,
      now,
    );
    expect(splatSelected.map((e) => e.event.id)).toEqual(['fest-live', 'rot-live']);
    expect(formatEventCountdown(splatSelected[0], now)).toBe('Ends in 17h');
    expect(
      formatEventCountdown(
        {
          isLive: false,
          startMs: Date.parse('2026-12-19T20:00:00Z'),
          endMs: Date.parse('2026-12-19T22:00:00Z'),
        },
        now,
      ),
    ).toBe('Starts tomorrow');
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
