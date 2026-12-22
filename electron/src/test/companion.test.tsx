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
  render(<App clientOverride={new DemoOpenPakClient()} />);
  const nav = within(await screen.findByRole('navigation', { name: 'Companion navigation' }));
  expect(nav.getAllByRole('button')).toHaveLength(5);
  expect(screen.queryByRole('button', { name: 'Return to Community' })).toBeNull();
  fireEvent.click(await screen.findByText('Invitations'));
  expect(nav.getByText('Friends').closest('button')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(nav.getByText('Account'));
  expect(await screen.findByText('Parental controls')).toBeVisible();
  fireEvent.click(screen.getByText('Help & support'));
  expect(screen.queryByRole('complementary', { name: 'Primary navigation' })).toBeNull();
  expect(screen.getByRole('navigation', { name: 'Companion navigation' })).toBeVisible();
});

it('opens legacy links inside Companion across all supported help languages', () => {
  for (const channel of HELP_CHANNEL_SLUGS) {
    expect(companionDestination({ kind: 'channel', channel })).toEqual({ kind: 'guides' });
  }
  expect(companionDestination({ kind: 'channel', channel: 'bugs' })).toEqual({ kind: 'support' });
  expect(companionDestination({ kind: 'channel', channel: 'global' })).toEqual({ kind: 'companion', page: 'home' });
  expect(companionDestination({ kind: 'game', gameId: 7 })).toEqual({ kind: 'companion', page: 'titles', gameId: 7 });
});
