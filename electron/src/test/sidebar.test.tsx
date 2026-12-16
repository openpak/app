import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';

describe('Sidebar collapsing, non-duplicate pickers, and removal flows', () => {
  it('collapses and expands all non-MAIN sidebar sections', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('general');

    const cases: Array<{ region: string; label: string; sampleItem: string }> = [
      { region: 'Community channels', label: 'Community', sampleItem: 'general' },
      { region: 'Games', label: 'Games', sampleItem: 'Mario Kart 8 Deluxe' },
      { region: 'Platforms', label: 'Platforms', sampleItem: 'Nintendo Switch' },
      { region: 'Voice channels', label: 'Voice channels', sampleItem: 'Voice lobby' },
      { region: 'Troubleshooting', label: 'Troubleshooting', sampleItem: 'help' },
      { region: 'Development', label: 'Development', sampleItem: 'development' },
      { region: 'Staff', label: 'Staff', sampleItem: 'Tickets' },
    ];

    for (const { region, label, sampleItem } of cases) {
      const section = within(nav).getByRole('region', { name: region });
      const toggle = within(section).getByRole('button', { name: label });
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(within(section).getByText(sampleItem)).toBeInTheDocument();

      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(within(section).queryByText(sampleItem)).not.toBeInTheDocument();

      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(within(section).getByText(sampleItem)).toBeInTheDocument();
    }
  });

  it('excludes already-added games and platforms from Add pickers and updates live when added', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('Nintendo Switch');

    // Open Platforms picker: Switch & Wii U are already subscribed in demo defaults
    fireEvent.click(within(nav).getByRole('button', { name: 'Add platforms' }));
    const platDialog = await screen.findByRole('dialog', { name: 'Add platforms to sidebar' });
    expect(within(platDialog).queryByText('Nintendo Switch')).not.toBeInTheDocument();
    expect(within(platDialog).queryByText('Wii U')).not.toBeInTheDocument();
    expect(within(platDialog).getByText('Nintendo 3DS')).toBeInTheDocument();

    const ps3Row = within(platDialog).getByText('PlayStation 3').closest('.surface-card') as HTMLElement;
    fireEvent.click(within(ps3Row).getByRole('button', { name: /^Add$/i }));
    expect(within(platDialog).queryByText('PlayStation 3')).not.toBeInTheDocument();
    expect(within(nav).getByText('PlayStation 3')).toBeInTheDocument();
    fireEvent.click(within(platDialog).getByRole('button', { name: 'Done' }));

    // Open Games picker: Mario Kart 8 Deluxe (id 29) & Splatoon 3 (id 42) are already subscribed
    fireEvent.click(within(nav).getByRole('button', { name: 'Add game communities' }));
    const gameDialog = await screen.findByRole('dialog', { name: 'Add games to sidebar' });
    expect(within(gameDialog).queryByText('Mario Kart 8 Deluxe')).not.toBeInTheDocument();
    expect(within(gameDialog).getByText('Super Smash Bros. Ultimate')).toBeInTheDocument();

    const smashRow = within(gameDialog).getByText('Super Smash Bros. Ultimate').closest('.surface-card') as HTMLElement;
    fireEvent.click(within(smashRow).getByRole('button', { name: /^Add$/i }));
    expect(within(gameDialog).queryByText('Super Smash Bros. Ultimate')).not.toBeInTheDocument();
    expect(within(nav).getByText('Super Smash Bros. Ultimate')).toBeInTheDocument();
  });

  it('removes games and platforms via both sidebar X buttons and open channel/game toolbars', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    await within(nav).findByText('Nintendo Switch');
    await within(nav).findByText('Mario Kart 8 Deluxe');

    // Remove Wii U directly from sidebar button
    fireEvent.click(within(nav).getByRole('button', { name: 'Remove Wii U from sidebar' }));
    expect(within(nav).queryByText('Wii U')).not.toBeInTheDocument();

    // Open Nintendo Switch channel and toggle Remove/Add from its toolbar
    fireEvent.click(within(nav).getByText('Nintendo Switch'));
    const removeSwitchBtn = await screen.findByRole('button', { name: /Remove from sidebar/i });
    fireEvent.click(removeSwitchBtn);
    expect(within(nav).queryByText('Nintendo Switch')).not.toBeInTheDocument();
    const addSwitchBtn = await screen.findByRole('button', { name: /Add to sidebar/i });
    fireEvent.click(addSwitchBtn);
    expect(within(nav).getByText('Nintendo Switch')).toBeInTheDocument();

    // Remove game via open game view toolbar (Mario Kart 8 Deluxe)
    fireEvent.click(within(nav).getByText('Mario Kart 8 Deluxe'));
    const removeGameBtn = await screen.findByRole('button', { name: /Remove from sidebar/i });
    fireEvent.click(removeGameBtn);
    expect(within(nav).queryByText('Mario Kart 8 Deluxe')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Add to sidebar/i })).toBeInTheDocument();
  });
});
