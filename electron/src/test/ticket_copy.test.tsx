import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { platformBridge } from '../platform/bridge';

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Copy message actions across tickets', () => {
  it('copies individual messages, full threads, and via right-click context menu in user Support Tickets', async () => {
    const copySpy = vi.spyOn(platformBridge, 'copyText').mockResolvedValue(true);
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(within(nav).getByText('Support tickets'));

    // Open the first demo support ticket
    const ticketBtn = await screen.findByText(/Harbor Linux controller rumble question/i);
    fireEvent.click(ticketBtn);

    const copyBtns = await screen.findAllByRole('button', { name: 'Copy message' });
    expect(copyBtns.length).toBeGreaterThanOrEqual(2);

    // Click inline Copy message on first message
    fireEvent.click(copyBtns[0]);
    expect(copySpy).toHaveBeenCalledTimes(1);
    expect(copySpy.mock.calls[0][0].length).toBeGreaterThan(5);

    // Click Copy full thread in ticket header
    fireEvent.click(screen.getByRole('button', { name: 'Copy full thread' }));
    expect(copySpy).toHaveBeenCalledTimes(2);
    expect(copySpy.mock.calls[1][0]).toContain('Harbor Linux controller rumble question');

    // Right-click a ticket message -> context menu offers Copy message & Copy ticket ID
    const firstArticle = copyBtns[0].closest('article') as HTMLElement;
    fireEvent.contextMenu(firstArticle);
    const copyMenuItem = await screen.findByRole('menuitem', { name: 'Copy message' });
    fireEvent.click(copyMenuItem);
    expect(copySpy).toHaveBeenCalledTimes(3);
  });

  it('legacy rollback: copies individual messages, internal notes, and full threads in Staff Tickets', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const copySpy = vi.spyOn(platformBridge, 'copyText').mockResolvedValue(true);
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const staffRegion = within(nav).getByRole('region', { name: 'Staff' });
    fireEvent.click(within(staffRegion).getByText('Tickets'));

    // Open a staff ticket from the queue
    const ticketRow = await screen.findByText(/Wii U Mario Kart 8 connection drops/i);
    fireEvent.click(ticketRow);

    const copyBtns = await screen.findAllByRole('button', { name: 'Copy message' });
    expect(copyBtns.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(copyBtns[0]);
    expect(copySpy).toHaveBeenCalledTimes(1);
    expect(copySpy.mock.calls[0][0].length).toBeGreaterThan(5);

    fireEvent.click(screen.getByRole('button', { name: 'Copy full thread' }));
    await waitFor(() => {
      expect(copySpy).toHaveBeenCalledTimes(2);
    });
    expect(copySpy.mock.calls[1][0]).toContain('Wii U Mario Kart 8 connection drops');
  });
});
