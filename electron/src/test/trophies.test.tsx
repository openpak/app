import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';

describe('Trophies view overhaul', () => {
  it('renders linked PS3 stats with human labels, metallic grade breakdown, and formatted game cards', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getTrophies').mockResolvedValue({
      linked: true,
      heading: 'tobagin_psn',
      stats: [
        { key: 'trophies.total', value: '84', n: 84 },
        { key: 'trophies.points', value: '2460', n: 2460 },
        { key: 'trophies.platinum', value: '2', n: 2 },
        { key: 'trophies.gold', value: '9', n: 9 },
        { key: 'trophies.silver', value: '21', n: 21 },
        { key: 'trophies.bronze', value: '52', n: 52 },
      ],
      rows: [
        { title: 'NPWR00123_00', sub: '2026-12-15', value: '1', percent: -1 },
        { title: 'Demon’s Souls', sub: '2026-12-10', value: '14', percent: 37 },
      ],
    });

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(await within(nav).findByText('Rewards'));
    fireEvent.click(await screen.findByRole('tab', { name: /Trophies/i }));

    expect(await screen.findByText('PSN · tobagin_psn')).toBeInTheDocument();
    expect(screen.getByText('PlayStation 3')).toBeInTheDocument();
    expect(screen.getByText('Total trophies')).toBeInTheDocument();
    expect(screen.getByText('Trophy score')).toBeInTheDocument();
    expect(screen.getByText('Platinum')).toBeInTheDocument();
    expect(screen.getByText('Gold')).toBeInTheDocument();
    expect(screen.getByText('Silver')).toBeInTheDocument();
    expect(screen.getByText('Bronze')).toBeInTheDocument();
    expect(screen.getByText('2460')).toBeInTheDocument();
    expect(screen.getByText('Synced games · 2')).toBeInTheDocument();
    expect(screen.getByText('Last earned Dec 15, 2026')).toBeInTheDocument();
    expect(screen.getByText('1 trophy')).toBeInTheDocument();
    expect(screen.getByText('14 trophies')).toBeInTheDocument();
  });

  it('shows a helpful empty state when PS3 is linked with zero trophies', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getTrophies').mockResolvedValue({
      linked: true,
      heading: 'fresh_psn',
      stats: [
        { key: 'trophies.total', value: '0', n: 0 },
        { key: 'trophies.points', value: '0', n: 0 },
        { key: 'trophies.platinum', value: '0', n: 0 },
        { key: 'trophies.gold', value: '0', n: 0 },
        { key: 'trophies.silver', value: '0', n: 0 },
        { key: 'trophies.bronze', value: '0', n: 0 },
      ],
      rows: [],
    });

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(await within(nav).findByText('Rewards'));
    fireEvent.click(await screen.findByRole('tab', { name: /Trophies/i }));

    expect(await screen.findByText('No trophies synced yet')).toBeInTheDocument();
    expect(screen.getByText(/sync from the XMB/i)).toBeInTheDocument();
  });

  it('shows an unlinked state with a button that opens Account Preferences', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getTrophies').mockResolvedValue({
      linked: false,
      stats: [],
      rows: [],
    });

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(await within(nav).findByText('Rewards'));
    fireEvent.click(await screen.findByRole('tab', { name: /Trophies/i }));

    const linkBtn = await screen.findByRole('button', { name: /Link PS3 in Preferences/i });
    fireEvent.click(linkBtn);

    await waitFor(() => {
      expect(screen.getByText('Account & Profile')).toBeInTheDocument();
    });
  });
});
