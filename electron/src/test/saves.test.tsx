import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CloudSaveGame, SaveStorageStatus } from '../api/types';
import { DemoOpenPakClient } from '../api/mock';
import { platformBridge } from '../platform/bridge';
import { AppProvider } from '../state/AppContext';
import { SavesView } from '../views/SavesView';

function makeStorage(overrides?: Partial<SaveStorageStatus>): SaveStorageStatus {
  return {
    connected: true,
    kind: 'gdrive',
    account: 'hidden-email@example.com',
    usage: {
      allowance_used: 0,
      allowance: 0,
      total: 99_000_000,
    },
    ...overrides,
  };
}

function makeSaves(): CloudSaveGame[] {
  return [
    {
      platform: 'switch',
      title_id: '0100000000010000',
      name: 'Super Mario Odyssey',
      icon: '/titles/icon/0100000000010000',
      versions: [
        {
          id: 102,
          number: 2,
          size: 30_000,
          console: 'Harbor',
          backend: 'gdrive',
          parts: 1,
          sha256: 'abcdef1234567890',
          saved_at: '2026-10-09T20:48:00Z',
          created_at: '2026-10-09T20:48:00Z',
        },
        {
          id: 101,
          number: 1,
          size: 18_900,
          console: 'Harbor',
          backend: 'gdrive',
          parts: 1,
          saved_at: '2026-10-08T18:10:00Z',
          created_at: '2026-10-08T18:10:00Z',
        },
      ],
    },
    {
      platform: 'switch',
      title_id: '0100152000022000',
      name: 'Mario Kart 8 Deluxe',
      icon: '/titles/icon/0100152000022000',
      versions: [
        {
          id: 202,
          number: 2,
          conflict: true,
          size: 200_000,
          console: 'Switch',
          backend: 'gdrive',
          parts: 1,
          saved_at: '2026-10-23T13:04:00Z',
          created_at: '2026-10-23T13:04:00Z',
        },
      ],
    },
    {
      platform: 'wiiu',
      title_id: '000500001010ED00',
      name: 'A Hat in Backup Test',
      versions: [
        {
          id: 301,
          number: 1,
          size: 5_000,
          console: 'Quay',
          backend: 'gdrive',
          parts: 1,
          saved_at: '2026-10-01T10:00:00Z',
          created_at: '2026-10-01T10:00:00Z',
        },
      ],
    },
  ];
}

describe('SavesView layered grid and drawer UX/UI', () => {
  it('shows storage KPIs without exposing connected account email in hero or modal', async () => {
    const demo = new DemoOpenPakClient();
    const saves = makeSaves();
    const storage = makeStorage();
    vi.spyOn(demo, 'getSaves').mockResolvedValue({ saves, usage: storage.usage });
    vi.spyOn(demo, 'getSavesStorage').mockResolvedValue(storage);
    vi.spyOn(demo, 'getSavesStorageKinds').mockResolvedValue({ gdrive: true, nextcloud: true });

    render(
      <AppProvider clientOverride={demo}>
        <SavesView />
      </AppProvider>,
    );

    expect(await screen.findByText('Google Drive connected')).toBeInTheDocument();
    expect(screen.getByText('Games')).toBeInTheDocument();
    expect(screen.getByText('Backups')).toBeInTheDocument();
    expect(screen.getByText('Backed up')).toBeInTheDocument();
    expect(screen.getByText('Conflicts')).toBeInTheDocument();
    expect(screen.queryByText(/hidden-email@example\.com/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Google Drive/i }));
    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText('Cloud save storage')).toBeInTheDocument();
    expect(within(modal).getByText('Connected')).toBeInTheDocument();
    expect(screen.queryByText(/hidden-email@example\.com/i)).not.toBeInTheDocument();
  });

  it('opens layered Backup History drawer from grid card, supports restore and confirmed delete', async () => {
    const demo = new DemoOpenPakClient();
    const saves = makeSaves();
    const storage = makeStorage();
    vi.spyOn(demo, 'getSaves').mockResolvedValue({ saves, usage: storage.usage });
    vi.spyOn(demo, 'getSavesStorage').mockResolvedValue(storage);
    vi.spyOn(demo, 'getSavesStorageKinds').mockResolvedValue({ gdrive: true });
    const restoreSpy = vi.spyOn(demo, 'restoreSaveVersion').mockResolvedValue(undefined);
    const deleteVerSpy = vi.spyOn(demo, 'deleteSaveVersion').mockResolvedValue(undefined);

    render(
      <AppProvider clientOverride={demo}>
        <SavesView />
      </AppProvider>,
    );

    const card = await screen.findByRole('button', { name: /Super Mario Odyssey/i });
    fireEvent.click(card);

    const drawer = await screen.findByRole('dialog', { name: /Super Mario Odyssey backup history/i });
    expect(within(drawer).getByText('0100000000010000')).toBeInTheDocument();
    expect(within(drawer).getByText('Current')).toBeInTheDocument();
    expect(within(drawer).getByText('#abcdef12')).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: /Restore/i }));
    await waitFor(() => {
      expect(restoreSpy).toHaveBeenCalledWith(101);
    });

    fireEvent.click(within(drawer).getByRole('button', { name: 'Delete version 1' }));
    expect(await screen.findByText('Delete cloud backup?')).toBeInTheDocument();
    expect(screen.getByText(/Permanently delete Super Mario Odyssey v1/i)).toBeInTheDocument();

    const deleteButtons = screen.getAllByRole('button', { name: /^Delete$/i });
    fireEvent.click(deleteButtons[deleteButtons.length - 1]);
    await waitFor(() => {
      expect(deleteVerSpy).toHaveBeenCalledWith(101);
    });
  });

  it('filters by search & source device and sorts grid cards', async () => {
    const demo = new DemoOpenPakClient();
    const saves = makeSaves();
    const storage = makeStorage({ connected: false, kind: '', usage: { allowance_used: 25_000, allowance: 100_000, total: 253_900 } });
    vi.spyOn(demo, 'getSaves').mockResolvedValue({ saves, usage: storage.usage });
    vi.spyOn(demo, 'getSavesStorage').mockResolvedValue(storage);
    vi.spyOn(demo, 'getSavesStorageKinds').mockResolvedValue({ gdrive: true });

    const { container } = render(
      <AppProvider clientOverride={demo}>
        <SavesView />
      </AppProvider>,
    );

    expect(await screen.findByText('OpenPak Save Allowance')).toBeInTheDocument();

    const getCardTitles = () =>
      Array.from(container.querySelectorAll('.sv-card-title')).map((el) => el.textContent);

    // Default sort: recent -> Mario Kart (Oct 23), Odyssey (Oct 9), A Hat (Oct 1)
    expect(getCardTitles()).toEqual([
      'Mario Kart 8 Deluxe',
      'Super Mario Odyssey',
      'A Hat in Backup Test',
    ]);

    // Sort by name
    fireEvent.change(screen.getByLabelText('Sort saved games'), { target: { value: 'name' } });
    expect(getCardTitles()).toEqual([
      'A Hat in Backup Test',
      'Mario Kart 8 Deluxe',
      'Super Mario Odyssey',
    ]);

    // Sort by largest
    fireEvent.change(screen.getByLabelText('Sort saved games'), { target: { value: 'size' } });
    expect(getCardTitles()).toEqual([
      'Mario Kart 8 Deluxe',
      'Super Mario Odyssey',
      'A Hat in Backup Test',
    ]);

    // Filter by source chip: Harbor
    const sourceGroup = screen.getByRole('group', { name: 'Filter by source' });
    fireEvent.click(within(sourceGroup).getByRole('button', { name: 'Harbor' }));
    expect(getCardTitles()).toEqual(['Super Mario Odyssey']);

    // Clear source chip and search by title ID
    fireEvent.click(within(sourceGroup).getByRole('button', { name: 'All' }));
    fireEvent.change(screen.getByLabelText('Search saved games'), { target: { value: '000500001010ED00' } });
    expect(getCardTitles()).toEqual(['A Hat in Backup Test']);
  });

  it('shows pCloud and toggleable Nextcloud button while hiding the already-connected provider', async () => {
    const demo = new DemoOpenPakClient();
    const saves = makeSaves();
    const connectedStorage = makeStorage({ connected: true, kind: 'gdrive' });
    vi.spyOn(demo, 'getSaves').mockResolvedValue({ saves, usage: connectedStorage.usage });
    vi.spyOn(demo, 'getSavesStorage').mockResolvedValue(connectedStorage);
    vi.spyOn(demo, 'getSavesStorageKinds').mockResolvedValue({
      gdrive: true,
      onedrive: true,
      dropbox: true,
      pcloud: true,
      nextcloud: true,
    });
    const oauthSpy = vi
      .spyOn(demo, 'getSavesStorageOAuthUrl')
      .mockResolvedValue({ url: 'https://openpak.org/account/saves?connect=pcloud' });
    const nextcloudSpy = vi.spyOn(demo, 'startNextcloudStorage').mockResolvedValue({
      login_url: 'https://cloud.example.org/login/flow',
      flow_token: 'tok-123',
    });
    const openSpy = vi.spyOn(platformBridge, 'openExternal').mockResolvedValue(undefined);

    const view = render(
      <AppProvider clientOverride={demo}>
        <SavesView />
      </AppProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Google Drive/i }));
    const modal = await screen.findByRole('dialog');

    expect(within(modal).queryByRole('button', { name: /Connect Google Drive/i })).not.toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: /Connect OneDrive/i })).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: /Connect Dropbox/i })).toBeInTheDocument();
    const pcloudBtn = within(modal).getByRole('button', { name: /Connect pCloud/i });
    const nextcloudBtn = within(modal).getByRole('button', { name: /Connect Nextcloud/i });
    expect(pcloudBtn).toBeInTheDocument();
    expect(nextcloudBtn).toBeInTheDocument();
    expect(within(modal).queryByLabelText('Nextcloud server URL')).not.toBeInTheDocument();

    fireEvent.click(nextcloudBtn);
    const ncInput = within(modal).getByLabelText('Nextcloud server URL');
    expect(ncInput).toBeInTheDocument();
    fireEvent.change(ncInput, { target: { value: 'https://cloud.example.org' } });
    fireEvent.submit(ncInput.closest('form')!);
    await waitFor(() => {
      expect(nextcloudSpy).toHaveBeenCalledWith('https://cloud.example.org');
      expect(openSpy).toHaveBeenCalledWith('https://cloud.example.org/login/flow');
    });

    // Re-open modal and verify pCloud OAuth action
    fireEvent.click(screen.getByRole('button', { name: /Google Drive/i }));
    const modalAgain = await screen.findByRole('dialog');
    fireEvent.click(within(modalAgain).getByRole('button', { name: /Connect pCloud/i }));
    await waitFor(() => {
      expect(oauthSpy).toHaveBeenCalledWith('pcloud');
      expect(openSpy).toHaveBeenCalledWith('https://openpak.org/account/saves?connect=pcloud');
    });

    // When disconnected, Connect Google Drive is shown again
    view.unmount();
    const disconnectedDemo = new DemoOpenPakClient();
    const disconnectedStorage = makeStorage({ connected: false, kind: '' });
    vi.spyOn(disconnectedDemo, 'getSaves').mockResolvedValue({ saves, usage: disconnectedStorage.usage });
    vi.spyOn(disconnectedDemo, 'getSavesStorage').mockResolvedValue(disconnectedStorage);
    vi.spyOn(disconnectedDemo, 'getSavesStorageKinds').mockResolvedValue({
      gdrive: true,
      onedrive: true,
      dropbox: true,
      pcloud: true,
      nextcloud: true,
    });
    render(
      <AppProvider clientOverride={disconnectedDemo}>
        <SavesView />
      </AppProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Connect storage/i }));
    const disconnectedModal = await screen.findByRole('dialog');
    expect(within(disconnectedModal).getByRole('button', { name: /Connect Google Drive/i })).toBeInTheDocument();
  });
});
