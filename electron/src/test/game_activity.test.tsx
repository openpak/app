import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { OpenPakClient } from '../api/client';
import { calendarFile, sessionText } from '../components/GameSessionPlanner';
import { gameForFriend, gameStarts, publicSeats, friendRooms } from '../utils/gameActivity';
import type { CatalogueGame, Friend } from '../api/types';

const game: CatalogueGame = { id: 29, name: 'Mario Kart 8 Deluxe', console: 'Switch', kind: 'title', art_url: '', verse_url: '/game/29' };
const friend: Friend = { account_id: 'friend', online: true, namespace: 'nx', title_name: game.name };
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('ignores hidden activity and only alerts on new games matching the platform', () => {
  expect(gameForFriend(friend, [game])).toBe(game);
  expect(gameForFriend({ ...friend, status: 'invisible' }, [game])).toBeUndefined();
  expect(gameForFriend({ ...friend, namespace: 'ps3' }, [game])).toBeUndefined();
  const previous = new Map([['a', 1], ['b', 29]]);
  expect(gameStarts(previous, new Map([['a', 29], ['b', 29], ['c', 7]]), [29])).toEqual([['a', 29]]);
});

it('only counts seats and recent friends in eligible rooms', () => {
  const room = { players: ['self', 'friend', ''], capacity: 6 };
  expect(publicSeats(room)).toBe(3);
  for (const patch of [{ open: false }, { private: true }, { has_password: true }]) {
    expect(publicSeats({ ...room, ...patch })).toBe(0);
  }
  const rooms = (hidden: boolean) => friendRooms({ games: [{ title: 'Racing', available: true, rooms: [
    { ...room, private: hidden },
  ] }] }, 'me', [friend]);
  expect(rooms(false).get('friend')).toEqual({ title: 'Racing', seats: 3, together: true });
  expect(rooms(true).size).toBe(0);
});

it('formats a one-hour local session as UTC without injecting calendar fields', () => {
  const start = new Date('2027-01-03T19:00:00+02:00');
  const ics = calendarFile({ ...game, name: 'Game\r\nLOCATION:Unexpected' }, start);
  expect(ics).toContain('DTSTART:20270103T170000Z\r\nDURATION:PT1H');
  expect(ics).not.toContain('\nLOCATION:');
  expect(sessionText(game, start)).toContain('17:00:00 GMT');
});

it('shares overlapping lobby reads within one session only', async () => {
  const client = new OpenPakClient();
  const fetch = vi.fn(async () => new Response('{"games":[]}'));
  vi.stubGlobal('fetch', fetch);
  client.setToken('one');
  const first = client.getLobbies();
  expect(client.getLobbies()).toBe(first);
  client.setToken('two');
  await Promise.all([first, client.getLobbies()]);
  expect(fetch).toHaveBeenCalledTimes(4);
  await client.getLobbies();
  expect(fetch).toHaveBeenCalledTimes(6);
});

it('opens a friend’s game with the room list expanded', async () => {
  render(<App clientOverride={new DemoOpenPakClient()} />);
  const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
  fireEvent.click(within(nav).getByText('Friends'));
  fireEvent.click(await screen.findByRole('button', { name: /View marta’s lobbies/ }));
  expect(await screen.findByText(/in-game friends menu/)).toBeInTheDocument();
});

it('applies reading preferences and resets them when the app unmounts', async () => {
  const { unmount } = render(<App clientOverride={new DemoOpenPakClient()} />);
  const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Preferences' }));
  const dialog = await screen.findByRole('dialog', { name: 'Preferences' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Appearance & Notifications' }));
  fireEvent.click(within(dialog).getByLabelText('High contrast'));
  fireEvent.click(within(dialog).getByLabelText('Reduce motion'));
  fireEvent.click(within(dialog).getByLabelText('Compact messages'));
  fireEvent.change(within(dialog).getByLabelText('Message size'), { target: { value: 'large' } });
  await waitFor(() => expect(document.documentElement).toHaveClass('high-contrast', 'reduce-motion', 'compact-messages'));
  expect(document.documentElement.dataset.messageSize).toBe('large');
  unmount();
  expect(document.documentElement).not.toHaveClass('high-contrast');
});

it('merges older group search pages without duplicates and stops on a repeated cursor', async () => {
  const { fullGroupHistory } = await import('../components/InboxHistory');
  const page = (ids: number[], older?: number) => ({
    owner: 'self', title: 'Weekend', pending: [], members: [], older,
    messages: ids.map((id) => ({ id, author: 'self', body: 'test', at: '2026-01-01' })),
  });
  const getGroupHistory = vi.fn().mockResolvedValueOnce(page([3, 4], 3)).mockResolvedValueOnce(page([1, 2, 3]));
  const results = await fullGroupHistory({ getGroupHistory }, 'party', () => true);
  expect(results?.messages.map((m) => m.id)).toEqual([1, 2, 3, 4]);
  expect(getGroupHistory).toHaveBeenLastCalledWith('party', { before: 3 });
  getGroupHistory.mockResolvedValue(page([3], 3));
  await expect(fullGroupHistory({ getGroupHistory }, 'party', () => true)).rejects.toThrow('cursor');
});
