import { afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { OpenPakClient } from '../api/client';
import { DemoOpenPakClient } from '../api/mock';
import { ContextMenuProvider } from '../components/ContextMenu';
import { platformBridge } from '../platform/bridge';
import { AppProvider, useApp } from '../state/AppContext';
import { VoiceProvider } from '../state/VoiceContext';
import { DirectMessagesView } from '../views/DirectMessagesView';
import { createDraftStore } from '../hooks/useSessionDraft';
import { clearChannelDrafts } from '../views/ChannelView';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

it('keeps new channel input while a previous send completes', async () => {
  const demo = new DemoOpenPakClient();
  render(<App clientOverride={demo} />);
  const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
  fireEvent.click(await within(nav).findByText('general'));
  const box = await screen.findByPlaceholderText(/Message #general/i);
  const original = demo.community.bind(demo);
  const gate = deferred<void>();
  const send = vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
    if (cmd.action === 'send') await gate.promise;
    return original(cmd);
  });
  fireEvent.change(box, { target: { value: 'first' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ action: 'send' }));
  fireEvent.change(box, { target: { value: 'second' } });
  await act(async () => gate.resolve());
  expect(screen.getByPlaceholderText(/Message #general/i)).toHaveValue('second');
});

it('keeps saved login through offline startup and retries on reconnect', async () => {
  vi.spyOn(platformBridge, 'getToken').mockResolvedValue('saved');
  const clear = vi.spyOn(platformBridge, 'clearToken').mockResolvedValue();
  const me = vi.spyOn(OpenPakClient.prototype, 'getMe').mockRejectedValue(new TypeError('offline'));
  render(<App />);
  await screen.findByText('Retry now');
  fireEvent(window, new Event('online'));
  await waitFor(() => expect(me).toHaveBeenCalledTimes(2));
  fireEvent.click(await screen.findByText('Retry now'));
  await waitFor(() => expect(me).toHaveBeenCalledTimes(3));
  expect(clear).not.toHaveBeenCalled();
});

it('ignores a previous login’s 401 and handles the current login’s 401', async () => {
  const onUnauthorized = vi.fn();
  const client = new OpenPakClient({ onUnauthorized });
  const gate = deferred<Response>();
  vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(gate.promise).mockResolvedValue(new Response('', { status: 401 })));
  client.setToken('old');
  const pending = client.getMe();
  client.setToken('new');
  gate.resolve(new Response('', { status: 401 }));
  await expect(pending).rejects.toMatchObject({ status: 401 });
  expect(client.token).toBe('new');
  expect(onUnauthorized).not.toHaveBeenCalled();
  await expect(client.getMe()).rejects.toMatchObject({ status: 401 });
  expect(onUnauthorized).toHaveBeenCalledOnce();
  expect(client.token).toBeNull();
});

it('keeps the selected DM history and draft when another thread finishes sending', async () => {
  const demo = new DemoOpenPakClient();
  const original = demo.sendDm.bind(demo);
  const gate = deferred<void>();
  const send = vi.spyOn(demo, 'sendDm').mockImplementation(async (peer, payload) => {
    await gate.promise;
    return original(peer, payload);
  });
  const view = (peer: string) => (
    <AppProvider clientOverride={demo}>
      <VoiceProvider>
        <ContextMenuProvider>
          <DirectMessagesView initialPeer={peer} />
        </ContextMenuProvider>
      </VoiceProvider>
    </AppProvider>
  );
  const { rerender, container } = render(view('acc-marta'));
  const box = await screen.findByPlaceholderText(/^Message /i);
  fireEvent.change(box, { target: { value: 'sent to Marta' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(send).toHaveBeenCalled();
  rerender(view('acc-kenji'));
  const next = await screen.findByPlaceholderText(/Message .*kenji/i);
  fireEvent.change(next, { target: { value: 'draft for Kenji' } });
  expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
  await act(async () => gate.resolve());
  expect(next).toHaveValue('draft for Kenji');
  expect(container.querySelector('.msg-feed')).toHaveTextContent('Turf War');
  expect(container.querySelector('.msg-feed')).not.toHaveTextContent('sent to Marta');
  rerender(view('acc-marta'));
  await waitFor(() => expect(container.querySelector('.msg-feed')).toHaveTextContent('sent to Marta'));
  expect(screen.getByPlaceholderText(/Message .*marta/i)).toHaveValue('');
});

it('retains failed inbox lists independently and accepts successful empty lists', async () => {
  const demo = new DemoOpenPakClient();
  const { result } = renderHook(useApp, {
    wrapper: ({ children }) => <AppProvider clientOverride={demo}>{children}</AppProvider>,
  });
  await waitFor(() => expect(result.current.booting).toBe(false));
  const { dmConversations, groups } = result.current;
  expect(dmConversations.length).toBeGreaterThan(0);
  expect(groups.length).toBeGreaterThan(0);
  vi.spyOn(demo, 'getDmConversations').mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ conversations: [] });
  vi.spyOn(demo, 'listGroups').mockRejectedValueOnce(new Error()).mockRejectedValueOnce(new Error());
  await act(() => result.current.refreshDmsAndGroups());
  expect(result.current.dmConversations).toEqual(dmConversations);
  expect(result.current.conversationsStale).toBe(true);
  await act(() => result.current.refreshDmsAndGroups());
  expect(result.current.dmConversations).toEqual([]);
  expect(result.current.groups).toEqual(groups);
  await act(() => result.current.refreshDmsAndGroups());
  expect(result.current.conversationsStale).toBe(false);
});

it('keeps replacement attachments and invalidates pending writes on sign-out', () => {
  const store = createDraftStore<File | null>(null);
  const { result } = renderHook(() => store.useDraft('dm:a'));
  const file = new File(['a'], 'a.txt');
  act(() => result.current[1](file));
  const [, set, clearSent] = result.current;
  act(() => set(file));
  act(clearSent);
  expect(result.current[0]).toBe(file);
  act(store.clear);
  act(() => set(file));
  expect(result.current[0]).toBeNull();
});

it('opens the changed chat from a background browser alert and stays quiet on startup', async () => {
  const demo = new DemoOpenPakClient();
  const shown: Array<{ title: string; body: string; onclick?: () => void }> = [];
  vi.stubGlobal('Notification', class {
    static permission = 'granted';
    body: string;
    constructor(public title: string, options: { body: string }) {
      this.body = options.body;
      shown.push(this);
    }
    close() {}
  });
  vi.spyOn(window, 'focus').mockImplementation(() => {});
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const { result } = renderHook(useApp, {
    wrapper: ({ children }) => <AppProvider clientOverride={demo}>{children}</AppProvider>,
  });
  await waitFor(() => expect(result.current.booting).toBe(false));
  expect(shown).toHaveLength(0);
  const dm = { peer: 'new-peer', display_name: 'Marta', unread: 2 };
  vi.spyOn(demo, 'getDmConversations').mockResolvedValue({ conversations: [dm] });
  await act(() => result.current.refreshDmsAndGroups());
  expect(shown).toHaveLength(1);
  expect(shown[0]).toMatchObject({ title: 'Message from Marta', body: '2 unread messages' });
  act(() => shown[0].onclick?.());
  expect(result.current.route).toEqual({ kind: 'dms', peer: 'new-peer' });
  await act(() => result.current.refreshDmsAndGroups());
  expect(shown).toHaveLength(1);
});

it('legacy rollback: finishes a private draft away from its ticket and clears only the sent reply', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
  const demo = new DemoOpenPakClient();
  const gate = deferred<void>();
  const original = demo.staffTickets.bind(demo);
  const calls = vi.spyOn(demo, 'staffTickets').mockImplementation(async (cmd) => {
    if (cmd.action === 'draft') await gate.promise;
    return original(cmd);
  });
  render(<App clientOverride={demo} />);
  const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
  const tickets = () => fireEvent.click(within(nav).getByText('Tickets'));
  tickets();
  fireEvent.click(await screen.findByText(/Wii U Mario Kart 8 connection drops/i));
  fireEvent.click(await screen.findByRole('button', { name: 'Draft with Pakka' }));
  fireEvent.click(within(nav).getByText('Calendar'));
  await screen.findByRole("button", {name: "Today"});
  tickets();
  fireEvent.click(await screen.findByText(/Recovery code confirmation/i));
  const other = await screen.findByPlaceholderText('Write a reply…');
  fireEvent.change(other, { target: { value: 'Separate reply' } });
  await act(async () => gate.resolve());
  expect(other).toHaveValue('Separate reply');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  fireEvent.click(await screen.findByText(/Wii U Mario Kart 8 connection drops/i));
  const box = await screen.findByPlaceholderText('Write a reply…');
  await waitFor(() => expect((box as HTMLTextAreaElement).value).toContain('118-0516'));
  expect(calls.mock.calls.filter(([cmd]) => cmd.action === 'draft')).toHaveLength(1);
  expect(calls.mock.calls.some(([cmd]) => cmd.action === 'reply')).toBe(false);
  fireEvent.click(screen.getByRole('tab', { name: /Internal note/i }));
  expect(screen.getByPlaceholderText(/private staff-only/)).toHaveValue('');
  fireEvent.click(screen.getByRole('tab', { name: 'Reply' }));
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(calls).toHaveBeenCalledWith(expect.objectContaining({ action: 'personal_reply', id: 1041 })));
  await waitFor(() => expect(screen.getByPlaceholderText('Write a reply…')).toHaveValue(''));
});

it('legacy rollback: drafts a channel reply against the chosen message and sends only on explicit approval', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
  const demo = new DemoOpenPakClient();
  clearChannelDrafts();
  const draft = vi.spyOn(demo, 'draftChannelReply').mockResolvedValue({result: '¡Claro!'});
  const calls = vi.spyOn(demo, 'community');
  render(<App clientOverride={demo} />);
  const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
  fireEvent.click(await within(nav).findByText('general'));
  fireEvent.contextMenu(await screen.findByText(/Earlier chat archive snapshot/));
  fireEvent.click(await screen.findByText('Draft reply with Pakka'));
  await waitFor(() => expect(draft).toHaveBeenCalledWith("general", 190));
  await waitFor(() => expect(screen.getByPlaceholderText(/Message #general/i)).toHaveValue('¡Claro!'));
  expect(calls.mock.calls.some(([cmd]) => cmd.action === 'send')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Send as Pakka' }));
  await waitFor(() => expect(calls).toHaveBeenCalledWith(expect.objectContaining({
    action: 'send', channel: 'general', post: 190, as_pakka: true, body: '¡Claro!',
  })));
});
