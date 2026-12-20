import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DemoOpenPakClient } from '../api/mock';
import { clearOutbox, useOutbox } from '../components/MessageOutbox';
import { createTextDrafts } from '../hooks/useSessionDraft';
import { swipeReply } from '../hooks/useMessageNavigation';
import { appendDmDraft, clearDmSessionCaches, sessionDrafts, syncDmHistory } from '../state/dmSession';
import { AppProvider, useApp } from '../state/AppContext';
import { readChatFiles } from '../utils/messageAttachments';

afterEach(() => {
  act(clearOutbox);
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

function Composer({ client }: { client: DemoOpenPakClient }) {
  const box = useOutbox(client, 'dm:marta', { kind: 'dm', peer: 'marta' }, () => {});
  return <>
    <button onClick={() => box.submit('first', null, 25)}>Submit</button>
    <button onClick={() => box.submit('second')}>Another</button>
    <button onClick={() => box.submit('later', null, undefined, Date.now() + 5000)}>Later</button>
    {box.feedback}
  </>;
}

it('keeps failed sends separate from new messages and retries the original reply and nonce', async () => {
  const demo = new DemoOpenPakClient();
  let reject!: () => void;
  const send = vi.spyOn(demo, 'sendDm').mockImplementationOnce(() => new Promise((_, fail) => {
    reject = () => fail(new Error('offline'));
  }));
  render(<Composer client={demo} />);
  fireEvent.click(screen.getByText('Submit'));
  expect(screen.getByText('Sending…')).toBeInTheDocument();
  expect(screen.queryByText('Retry')).toBeNull();
  await act(async () => reject());
  fireEvent.click(screen.getByText('Another'));
  await waitFor(() => expect(screen.queryByText('second')).toBeNull());
  fireEvent.click(screen.getByText('Retry'));
  await waitFor(() => expect(screen.queryByText('first')).toBeNull());
  expect(send.mock.calls[0][1]).toMatchObject({ body: 'first', reply_to: 25, nonce: expect.any(String) });
  expect(send.mock.calls[2]).toEqual(send.mock.calls[0]);
});

it('cancels delayed sends on dismissal, account replacement and sign-out', async () => {
  vi.useFakeTimers();
  const demo = new DemoOpenPakClient();
  const send = vi.spyOn(demo, 'sendDm');
  render(<Composer client={demo} />);
  fireEvent.click(screen.getByText('Later'));
  fireEvent.click(screen.getByLabelText('Cancel scheduled message'));
  fireEvent.click(screen.getByText('Later'));
  demo.setToken('next');
  await act(() => vi.advanceTimersByTimeAsync(5000));
  fireEvent.click(screen.getByText('Later'));
  act(() => clearDmSessionCaches('next'));
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Later'));
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(send).toHaveBeenCalledOnce();
});

it('removes drafts from a previous app instance on sign-out without opening a chat', async () => {
  const demo = new DemoOpenPakClient();
  const { result } = renderHook(useApp, {
    wrapper: ({ children }) => <AppProvider clientOverride={demo}>{children}</AppProvider>,
  });
  await waitFor(() => expect(result.current.booting).toBe(false));
  const account = result.current.account!.account_id;
  createTextDrafts('private').append(account, 'dm:marta', 'first');
  createTextDrafts('channel').append(account, 'general', 'second');
  createTextDrafts('private').append('another', 'dm:marta', 'third');
  expect(createTextDrafts('private').get(account, 'dm:marta')).toBe('first');
  await act(() => result.current.signOut());
  expect(createTextDrafts('private').get(account, 'dm:marta')).toBe('');
  expect(createTextDrafts('channel').get(account, 'general')).toBe('');
  expect(createTextDrafts('private').get('another', 'dm:marta')).toBe('third');
});

it('appends incoming shares to the correct account and recipient', () => {
  appendDmDraft('one', 'marta', 'original');
  appendDmDraft('one', 'marta', 'shared');
  expect(sessionDrafts.get('one', 'dm:marta')).toBe('original\nshared');
  expect(sessionDrafts.get('two', 'dm:marta')).toBe('');
  act(() => clearDmSessionCaches('one'));
});

it('reads past 200 messages using revisions and merges edits without duplicating messages', async () => {
  const page = Array.from({ length: 200 }, (_, id) => ({
    from_account: 'marta', id: id + 1, revision: id + 10, body: 'original', sent_at_unix: 1,
  }));
  const getDmMessages = vi.fn().mockResolvedValueOnce({ messages: page }).mockResolvedValueOnce({
    messages: [{ ...page[0], revision: 210, body: 'edited' }, { ...page[0], id: 201, revision: 211 }],
  });
  const result = await syncDmHistory({ getDmMessages }, 'marta', () => true);
  expect(result).toHaveLength(201);
  expect(result?.[0].body).toBe('edited');
  expect(getDmMessages).toHaveBeenLastCalledWith('marta', { sync: true, after: 209 });
});

it('reads multiple files in order and rejects invalid batches before sending', async () => {
  const files = ['first.txt', 'second.log'].map((name) => new File(['abc'], name));
  const result = await readChatFiles(files);
  expect(result.name).toBe('first.txt');
  expect(result.additional?.[0].name).toBe('second.log');
  await expect(readChatFiles([...files, new File(['abc'], 'other.exe')])).rejects.toThrow();
});

it('swipes right to reply without treating vertical scrolling as a reply', () => {
  const reply = vi.fn();
  render(<div {...swipeReply(reply)}>Text</div>);
  const el = screen.getByText('Text');
  for (const y of [100, 8]) {
    fireEvent.touchStart(el, { touches: [{ clientX: 12, clientY: 10 }] });
    fireEvent.touchEnd(el, { touches: [], changedTouches: [{ clientX: 95, clientY: y }] });
  }
  expect(reply).toHaveBeenCalledOnce();
});

it('restores a scrolled thread once and forgets its offset at the bottom', async () => {
  const { useMessageNavigation } = await import('../hooks/useMessageNavigation');
  const feed = document.createElement('div');
  const { result, rerender } = renderHook((id) => useMessageNavigation(id), { initialProps: 'dm:a' });
  feed.scrollTop = 241;
  result.current.remember(feed, false);
  rerender('dm:b');
  feed.scrollTop = 0;
  expect(result.current.restorePosition(feed)).toBe(false);
  rerender('dm:a');
  expect(result.current.restorePosition(feed)).toBe(true);
  expect(feed.scrollTop).toBe(241);
  result.current.remember(feed, true);
  rerender('dm:b');
  rerender('dm:a');
  expect(result.current.restorePosition(feed)).toBe(false);
});

it('postpones automatic image downloads until the attachment approaches the feed viewport', async () => {
  const { MessageAttachment } = await import('../components/MessageAttachment');
  let intersect!: () => void;
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      intersect = () => callback([{ isIntersecting: true }]);
    }
    observe() {}
    disconnect() {}
  });
  const download = vi.fn().mockRejectedValue(new Error('offline'));
  try {
    render(<MessageAttachment filename="game.png" onDownload={download} onOpenLightbox={vi.fn()} />);
    expect(download).not.toHaveBeenCalled();
    await act(async () => intersect());
    expect(download).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
