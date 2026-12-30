import { companionDestination } from '../state/mobileCompanion';
import { HELP_CHANNEL_SLUGS } from '../utils/channels';
import { ParentalSchedule } from '../components/ParentalSchedule';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';

beforeEach(() => localStorage.clear());

it('opens Companion, previews the profile without private settings and returns to Community', async () => {
  render(<App clientOverride={new DemoOpenPakClient()} />);
  const sidebar = await screen.findByRole('complementary', { name: 'Primary navigation' });
  fireEvent.click(within(sidebar).getByRole('button', { name: 'Companion' }));
  const nav = within(await screen.findByRole('navigation', { name: 'Companion navigation' }));
  expect(await screen.findByText('Recently played')).toBeInTheDocument();
  fireEvent.click(nav.getByText('Account'));
  expect(await screen.findByText('Parental controls')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Preview profile'));
  expect(screen.queryByText('Parental controls')).not.toBeInTheDocument();
  expect(screen.queryByText(/Friend code ·/)).not.toBeInTheDocument();
  fireEvent.click(nav.getByText('Titles'));
  expect(await screen.findByRole('searchbox', { name: 'Search titles' })).toBeInTheDocument();
  fireEvent.click(nav.getByText('Invitations'));
  expect(nav.getByText('Invitations').closest('button')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(screen.getByRole('button', { name: 'Return to Community' }));
  expect(await screen.findByRole('complementary', { name: 'Primary navigation' })).toBeInTheDocument();
});

it('requires a new password for PIN access and discards late results after locking', async () => {
  const demo = new DemoOpenPakClient();
  let resolve!: (value: { unlock_code: string }) => void;
  demo.getParentalPin = () =>
    new Promise((done) => {
      resolve = done;
    });
  render(<App clientOverride={demo} />);
  const sidebar = await screen.findByRole('complementary', { name: 'Primary navigation' });
  fireEvent.click(within(sidebar).getByRole('button', { name: 'Companion' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Open profile' }));
  fireEvent.click(await screen.findByText('Parental controls'));
  const unlock = async () => {
    fireEvent.change(await screen.findByPlaceholderText('Account password'), { target: { value: 'test' } });
    fireEvent.click(screen.getByText('Unlock'));
    await screen.findByText('Lock parental controls');
  };
  await unlock();
  fireEvent.change(screen.getByLabelText(/Confirm your password before/), { target: { value: 'test' } });
  fireEvent.click(screen.getAllByText('View PIN')[0]);
  await waitFor(() => expect(resolve).toBeTypeOf('function'));
  fireEvent.click(screen.getByText('Lock parental controls'));
  resolve({ unlock_code: '7654' });
  await unlock();
  expect(screen.queryByText(/7654/)).not.toBeInTheDocument();
});

it('keeps weekday changes independent of daily limits and other days', () => {
  const change = vi.fn();
  const rules = {
    timerMode: 'EACH_DAY_OF_THE_WEEK',
    dailyRegulations: { bedtime: { enabled: true } },
    eachDayOfTheWeekRegulations: {
      monday: { timeToPlayInOneDay: { enabled: true, limitTime: 30 } },
      tuesday: { bedtime: { enabled: false } },
    },
  };
  render(<ParentalSchedule rules={rules} change={change} />);
  fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '75' } });
  expect(change).toHaveBeenCalledWith({
    ...rules,
    eachDayOfTheWeekRegulations: {
      ...rules.eachDayOfTheWeekRegulations,
      monday: { timeToPlayInOneDay: { enabled: true, limitTime: 75 } },
    },
  });
});

it('starts in Companion by default and remembers a return to Community', async () => {
  vi.stubEnv('VITE_COMPANION_DEFAULT', undefined);
  const demo = new DemoOpenPakClient();
  const first = render(<App clientOverride={demo} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Return to Community' }));
  await screen.findByRole('complementary', { name: 'Primary navigation' });
  first.unmount();
  render(<App clientOverride={new DemoOpenPakClient()} />);
  expect(await screen.findByRole('complementary', { name: 'Primary navigation' })).toBeVisible();
  expect(screen.queryByRole('navigation', { name: 'Companion navigation' })).toBeNull();
});

it('keeps mobile on Companion even with the legacy preference and preserves account tools', async () => {
  vi.stubEnv('VITE_COMPANION_ONLY', 'true');
  vi.stubEnv('VITE_COMPANION_ENABLED', 'false');
  const client = new DemoOpenPakClient();
  const rewards = vi.spyOn(client, 'getRewards');
  const theme = vi.spyOn(client, 'getEquippedTheme');
  render(<App clientOverride={client} />);
  const nav = within(await screen.findByRole('navigation', { name: 'Companion navigation' }));
  expect(nav.getAllByRole('button')).toHaveLength(5);
  expect(screen.queryByRole('button', { name: 'Return to Community' })).toBeNull();
  fireEvent.click(await screen.findByText('Invitations'));
  expect(nav.getByText('Friends').closest('button')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(nav.getByText('Account'));
  expect(await screen.findByText('Parental controls')).toBeVisible();
  expect(screen.queryByRole('button', { name: /rewards|my items/i })).toBeNull();
  expect(rewards).not.toHaveBeenCalled();
  expect(theme).not.toHaveBeenCalled();
  expect(companionDestination({ kind: 'rewards', tab: 'shop' })).toEqual({ kind: 'companion', page: 'home' });
  fireEvent.click(screen.getByText('Help & support'));
  expect(screen.queryByRole('complementary', { name: 'Primary navigation' })).toBeNull();
  expect(screen.getByRole('navigation', { name: 'Companion navigation' })).toBeVisible();
});

it('opens legacy links inside Companion across all supported help languages', () => {
  for (const channel of HELP_CHANNEL_SLUGS) {
    expect(companionDestination({ kind: 'channel', channel })).toEqual({ kind: 'guides' });
  }
  expect(companionDestination({ kind: 'channel', channel: 'bugs' })).toEqual({ kind: 'support' });
  expect(companionDestination({ kind: 'channel', channel: 'global' })).toEqual({
    kind: 'companion',
    page: 'home',
  });
  expect(companionDestination({ kind: 'game', gameId: 7 })).toEqual({
    kind: 'companion',
    page: 'titles',
    gameId: 7,
  });
});

it('conceals live account fields, removes duplicate handles and hides again on backgrounding', async () => {
  vi.stubEnv('VITE_COMPANION_ONLY', 'true');
  const demo = new DemoOpenPakClient();
  const me = await demo.getMe();
  vi.spyOn(demo, 'getMe').mockResolvedValue({
    ...me,
    friend_codes: [
      { kind: 'handle', label: 'Handle', code: me.handle },
      { kind: 'email', label: 'Email', code: me.email! },
      { kind: 'switch', label: 'Switch', code: 'SW-0000-0000-0000' },
    ],
  });
  render(<App clientOverride={demo} />);
  const tabs = within(await screen.findByRole('navigation', { name: 'Companion navigation' }));
  fireEvent.click(tabs.getByText('Account'));
  const details = await screen.findByRole('button', { name: 'Private details' });
  fireEvent.click(details);
  expect(screen.queryByText(me.email!)).toBeNull();
  expect(screen.queryByText('SW-0000-0000-0000')).toBeNull();
  expect(screen.queryByText('Handle')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show Email' }));
  expect(screen.getByText(me.email!)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Show Switch friend code' }));
  expect(screen.queryByText(me.email!)).toBeNull();
  expect(screen.getByText('SW-0000-0000-0000')).toBeVisible();
  fireEvent(window, new Event('blur'));
  expect(screen.queryByText(me.email!)).toBeNull();
  expect(details).toHaveAttribute('aria-expanded', 'false');
});

it('applies the equipped theme in Companion and clears it in the legacy layout', async () => {
  vi.stubEnv('VITE_COMPANION_DEFAULT', 'true');
  const demo = new DemoOpenPakClient();
  vi.spyOn(demo, 'getEquippedTheme').mockResolvedValue({
    id: 'rose',
    name: 'Rose',
    dark: { accent: '#ee7788' },
    light: { accent: '#ee7788' },
  });
  render(<App clientOverride={demo} />);
  const back = await screen.findByRole('button', { name: 'Return to Community' });
  await waitFor(() => expect(document.documentElement.dataset.shopTheme).toBe('rose'));
  fireEvent.click(back);
  await waitFor(() => expect(document.documentElement.dataset.shopTheme).toBeUndefined());
});

it('opens achievements and live lobbies from a title and returns to the game', async () => {
  vi.stubEnv('VITE_COMPANION_ONLY', 'true');
  render(<App clientOverride={new DemoOpenPakClient()} />);
  const tabs = within(await screen.findByRole('navigation', { name: 'Companion navigation' }));
  fireEvent.click(tabs.getByText('Titles'));
  fireEvent.click(await screen.findByText('Mario Kart 8 Deluxe'));
  fireEvent.click(await screen.findByRole('button', { name: 'Achievements' }));
  expect(await screen.findByText('First finish')).toBeVisible();
  expect(screen.getByText('60% complete')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Lobbies' }));
  expect(await screen.findByRole('heading', { name: 'Lobbies' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('heading', { name: 'Mario Kart 8 Deluxe' })).toBeVisible();
});

it('merges synced PS3 summaries without repeating a detailed game', async () => {
  vi.stubEnv('VITE_COMPANION_ONLY', 'true');
  const demo = new DemoOpenPakClient();
  vi.spyOn(demo, 'getAchievements').mockResolvedValue({
    games: [
      {
        network: 'np',
        name: 'Demon’s Souls',
        title_ids: ['NPWR00001'],
        items: [{ name: 'Victory', progress: 100, unlocked_at: '2026-01-02T00:00:00Z' }],
      },
    ],
  });
  render(<App clientOverride={demo} />);
  const tabs = within(await screen.findByRole('navigation', { name: 'Companion navigation' }));
  fireEvent.click(tabs.getByText('Account'));
  fireEvent.click(await screen.findByText('Achievements'));
  expect(await screen.findByText('Victory')).toBeVisible();
  expect(await screen.findByText('WipEout HD')).toBeInTheDocument();
  expect(screen.getAllByText(/Demon’s Souls/)).toHaveLength(1);
});

it('matches cross-network Xbox Live achievements to their Switch title page by mapped title ID', async () => {
  vi.stubEnv('VITE_COMPANION_ONLY', 'true');
  const demo = new DemoOpenPakClient();
  vi.spyOn(demo, 'getCatalogue').mockResolvedValue({
    items: [
      {
        id: 8,
        name: 'Minecraft',
        console: 'Switch',
        status: 'live',
        title_id: '0100D71004694000',
        features: [],
        kind: 'title',
        art_url: '',
        verse_url: '',
      },
    ],
  });
  vi.spyOn(demo, 'getAchievements').mockResolvedValue({
    games: [
      {
        network: 'xbox',
        name: 'Minecraft',
        title_ids: ['0100D71004694000', '2047319603'],
        items: [{ name: 'Taking Inventory', progress: 100, unlocked_at: '2026-12-22T15:00:00Z' }],
      },
    ],
  });
  render(<App clientOverride={demo} />);
  const tabs = within(await screen.findByRole('navigation', { name: 'Companion navigation' }));
  fireEvent.click(tabs.getByText('Titles'));
  fireEvent.click(await screen.findByText('Minecraft'));
  fireEvent.click(await screen.findByRole('button', { name: 'Achievements' }));
  expect(await screen.findByText('Taking Inventory')).toBeVisible();
});

it('keeps demo shared messages local and separate from the live inbox', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network request'));
  try {
    const demo = new DemoOpenPakClient();
    const { message } = await demo.sendCommunityDM('friend', 'Local reply', 'demo');
    expect((await demo.communityThreads()).conversations).toEqual([
      { peer: 'friend', last: message.id, unread: false },
    ]);
    expect((await demo.communityHistory('friend')).messages).toEqual([message]);
    expect((await demo.communityHistory('friend', message.id)).messages).toEqual([]);
    await demo.readCommunityDM('friend', message.id);
    expect(request).not.toHaveBeenCalled();
  } finally {
    request.mockRestore();
  }
});
