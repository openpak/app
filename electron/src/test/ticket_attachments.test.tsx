import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DemoOpenPakClient } from '../api/mock';
import { OpenPakClient } from '../api/client';
import { AppProvider } from '../state/AppContext';
import { StaffView } from '../views/StaffView';
import { SupportTicketsView } from '../views/SupportTicketsView';
import { platformBridge } from '../platform/bridge';

describe('OpenPakClient.fetchAuthorizedBlob', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refuses cross-origin URLs so Bearer tokens are never sent off-origin', async () => {
    const client = new OpenPakClient({ baseUrl: 'https://openpak.org' });
    client.setToken('secret-tok');
    await expect(client.fetchAuthorizedBlob('https://evil.example/a.png')).rejects.toThrow(
      /another origin/i,
    );
  });

  it('sends Authorization header for same-origin relative attachment paths', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'Content-Type': 'application/octet-stream' }),
      blob: async () => new Blob(['hello'], { type: 'application/octet-stream' }),
    });
    vi.stubGlobal('fetch', fetchSpy);
    const client = new OpenPakClient({ baseUrl: 'https://openpak.org' });
    client.setToken('tok-123');
    const res = await client.fetchAuthorizedBlob('/api/v1/me/community/staff/tickets/5/attachments/9');
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://openpak.org/api/v1/me/community/staff/tickets/5/attachments/9',
      expect.objectContaining({
        headers: { Authorization: 'Bearer tok-123' },
      }),
    );
    expect(await res.blob.text()).toBe('hello');
  });
});

describe('TicketAttachmentPreview in Staff and Player Ticket views', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:mock-object-url');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('renders image preview, opens lightbox, previews text logs, downloads, and lists public attachments in T3 dialog', async () => {
    const demo = new DemoOpenPakClient();
    const fetchSpy = vi.spyOn(demo, 'fetchAuthorizedBlob');
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <AppProvider clientOverride={demo}>
        <StaffView tool="tickets" />
      </AppProvider>,
    );

    const ticketRow = await screen.findByText(/Wii U Mario Kart 8 connection drops/i);
    fireEvent.click(ticketRow);

    // Inline image preview loads via fetchAuthorizedBlob with ?inline=1
    const thumbBtn = await screen.findByRole('button', { name: 'Preview error-118-0516.png' });
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/me/community/staff/tickets/1041/attachments/1?inline=1',
      expect.any(AbortSignal),
    );

    // Clicking opens lightbox modal, Escape closes it
    fireEvent.click(thumbBtn);
    const dialog = await screen.findByRole('dialog', { name: 'error-118-0516.png' });
    expect(within(dialog).getByRole('img', { name: 'error-118-0516.png' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'error-118-0516.png' })).not.toBeInTheDocument();
    });

    // Text/log attachment preview toggles inline content
    const previewBtn = screen.getByRole('button', { name: 'Preview' });
    fireEvent.click(previewBtn);
    expect(await screen.findByText(/symmetric CGNAT detected/i)).toBeInTheDocument();

    // Authenticated download works without openExternal
    const downloadBtns = screen.getAllByRole('button', { name: 'Download' });
    fireEvent.click(downloadBtns[0]);
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());

    // T3 dialog lists only public attachments (excludes internal staff note attachment)
    fireEvent.click(screen.getByRole('button', { name: /Create T3 Code thread/i }));
    const t3Dialog = await screen.findByText(/Create T3 Code thread for ticket #1041\?/i);
    const modal = t3Dialog.closest('.modal-dialog') as HTMLElement;
    expect(within(modal).getByText(/their attachments, and your optional note are included/i)).toBeInTheDocument();
    expect(within(modal).getByText(/Attachments to forward \(1\):/i)).toBeInTheDocument();
    expect(within(modal).getByText('error-118-0516.png')).toBeInTheDocument();
    expect(within(modal).queryByText('internal-cgnat-trace.log')).not.toBeInTheDocument();
  });

  it('reopens a closed request using the same ticket ID', async () => {
    const demo = new DemoOpenPakClient();
    const list = await demo.getPlayerTickets();
    const ticket = list.tickets.find((t) => t.id === 1039)!;
    ticket.status = 'closed';
    const reply = vi.spyOn(demo, 'replyPlayerTicket');
    render(
      <AppProvider clientOverride={demo}>
        <SupportTicketsView mode="support" />
      </AppProvider>,
    );
    fireEvent.click(await screen.findByText(/Harbor Linux controller rumble question/i));
    fireEvent.change(await screen.findByPlaceholderText(/Reply to OpenPak support/), {
      target: { value: 'I tried the guide and still need help.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reply and reopen' }));
    await waitFor(() => expect(reply).toHaveBeenCalledWith(1039, 'I tried the guide and still need help.', undefined));
    expect(await screen.findByRole('button', { name: 'Send reply' })).toBeInTheDocument();
  });

  it('uses authenticated blob preview/download on player tickets instead of openExternal', async () => {
    const demo = new DemoOpenPakClient();
    const fetchSpy = vi.spyOn(demo, 'fetchAuthorizedBlob');
    const openExtSpy = vi.spyOn(platformBridge, 'openExternal').mockResolvedValue();

    render(
      <AppProvider clientOverride={demo}>
        <SupportTicketsView mode="support" />
      </AppProvider>,
    );

    const row = await screen.findByText(/Harbor Linux controller rumble question/i);
    fireEvent.click(row);

    const previewBtn = await screen.findByRole('button', { name: 'Preview' });
    fireEvent.click(previewBtn);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/api/v1/me/tickets/1039/attachments/1');
    });
    expect(await screen.findByText(/\[mock\] Attachment content/i)).toBeInTheDocument();
    expect(openExtSpy).not.toHaveBeenCalled();
  });
  it('checks a draft without sending and keeps the text for staff', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'suggestTicket').mockResolvedValue({answer: 'Try the guide', guide: 'faq'});
    const send = vi.spyOn(demo, 'createPlayerTicket');
    render(<AppProvider clientOverride={demo}><SupportTicketsView mode="support" /></AppProvider>);
    fireEvent.click(await screen.findByText('New ticket'));
    fireEvent.change(screen.getByLabelText('Subject'), {target:{value:'Help'}});
    fireEvent.change(screen.getByLabelText('Description'), {target:{value:'Game needs update'}});
    fireEvent.click(screen.getByText('Check for a guide before sending'));
    fireEvent.click(await screen.findByText(/Still need help/));
    expect((screen.getByLabelText('Description') as HTMLTextAreaElement).value).toContain('Game needs update\n\nWhat I tried');
    expect(send).not.toHaveBeenCalled();
  });
});
