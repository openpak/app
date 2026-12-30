import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import SharedMessages from '../views/SharedMessages';

const app = vi.hoisted(() => ({
  client: {
    token: 'current',
    communityThreads: vi.fn(),
    communityHistory: vi.fn(),
    readCommunityDM: vi.fn(async () => {}),
    sendCommunityDM: vi.fn(),
  },
  friends: [{ account_id: 'friend', display_name: 'Sam' }],
  setRoute: vi.fn(),
  subscribeLive: vi.fn((_fn: (event: { kind: string }) => void) => () => {}),
  refreshDmsAndGroups: vi.fn(),
}));
vi.mock('../state/AppContext', () => ({ useApp: () => app }));
vi.mock('../components/BrandIcons', () => ({ UserAvatar: () => null }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  app.client.token = 'current';
});

const id = '1582536474367098880';
const message = {
  id,
  body: 'From Switch',
  mine: false,
  attachment: false,
  timestamp: '2026-12-29T04:30:00Z',
};

it('opens an unread friend and retains access to older chats', async () => {
  app.client.communityThreads.mockResolvedValue({
    conversations: [{ peer: 'friend', last: id, unread: true }],
  });
  render(<SharedMessages />);
  fireEvent.click(await screen.findByText('Unread'));
  expect(app.setRoute).toHaveBeenCalledWith({ kind: 'dms', peer: 'friend' });
  fireEvent.click(screen.getByText('Groups and older chats'));
  expect(app.setRoute).toHaveBeenCalledWith({ kind: 'dms', legacy: true });
});

it('keeps exact IDs across history, read and send, and shows a reply only once', async () => {
  const sent = { ...message, id: '1582536474367098881', mine: true, body: 'Reply 👋' };
  app.client.communityHistory.mockResolvedValue({ messages: [message] });
  app.client.sendCommunityDM.mockImplementation(async () => {
    app.client.communityHistory.mockResolvedValue({ messages: [sent, message] });
    return { message: sent };
  });
  render(<SharedMessages peer="friend" />);
  await screen.findByText('From Switch');
  expect(app.client.readCommunityDM).toHaveBeenCalledWith('friend', id);
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: sent.body } });
  fireEvent.click(screen.getByLabelText('Send'));
  await waitFor(() =>
    expect(app.client.sendCommunityDM).toHaveBeenCalledWith(
      'friend',
      sent.body,
      expect.stringMatching(/^[0-9a-f]{32}$/),
    ),
  );
  await screen.findByText(sent.body);
  expect(screen.getAllByText(sent.body)).toHaveLength(1);
});

it('drops late history after a session change without acknowledging it', async () => {
  let finish!: (data: unknown) => void;
  app.client.communityHistory.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  render(<SharedMessages peer="friend" />);
  incoming();
  app.client.token = 'other';
  await act(async () => finish({ messages: [message] }));
  expect(screen.queryByText(message.body)).toBeNull();
  expect(app.client.readCommunityDM).not.toHaveBeenCalled();
});

it('keeps earlier messages reachable after missing a whole page while away', async () => {
  const page = Array.from({ length: 30 }, (_, index) => ({
    ...message,
    id: String(BigInt(id) + BigInt(index + 2)),
    body: 'New ' + index,
  }));
  const missed = { ...message, id: String(BigInt(id) + 1n), body: 'While away' };
  app.client.communityHistory
    .mockResolvedValueOnce({ messages: [message] })
    .mockResolvedValueOnce({ messages: [...page].reverse() })
    .mockResolvedValueOnce({ messages: [missed, message] });
  render(<SharedMessages peer="friend" />);
  await screen.findByText(message.body);
  fireEvent.click(screen.getByLabelText('Refresh messages'));
  await screen.findByText('New 29');
  fireEvent.click(screen.getByText('Earlier messages'));
  await screen.findByText(missed.body);
  expect(app.client.communityHistory).toHaveBeenLastCalledWith('friend', page[0].id);
  expect(screen.getAllByText(message.body)).toHaveLength(1);
  expect(screen.queryByText('Earlier messages')).toBeNull();
});

it('ignores a stale earlier page when a refresh replaces the history window', async () => {
  const page = (offset: number) => Array.from({ length: 30 }, (_, index) => ({
    ...message,
    id: String(BigInt(id) + BigInt(index + offset)),
    body: 'Row ' + (index + offset),
  }));
  let finish!: (data: unknown) => void;
  app.client.communityHistory
    .mockResolvedValueOnce({ messages: page(1) })
    .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValueOnce({ messages: page(40) });
  render(<SharedMessages peer="friend" />);
  fireEvent.click(await screen.findByText('Earlier messages'));
  fireEvent.click(screen.getByLabelText('Refresh messages'));
  await screen.findByText('Row 69');
  await act(async () => finish({ messages: [message] }));
  expect(screen.queryByText(message.body)).toBeNull();
  expect(screen.getByText('Earlier messages')).toBeTruthy();
});

function incoming() {
  app.subscribeLive.mock.calls.at(-1)![0]({ kind: 'community-dm' });
}

it('coalesces live events received while the inbox is loading', async () => {
  let finish!: (data: unknown) => void;
  app.client.communityThreads
    .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValue({ conversations: [{ peer: 'friend', last: id, unread: true }] });
  render(<SharedMessages />);
  incoming();
  incoming();
  expect(app.client.communityThreads).toHaveBeenCalledTimes(1);
  await act(async () => finish({ conversations: [] }));
  expect(app.client.communityThreads).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Unread')).toBeTruthy();
});

it('keeps new replies unread while reading history until jumping to the bottom', async () => {
  const reply = { ...message, id: String(BigInt(id) + 1n), body: 'Next reply' };
  app.client.communityHistory
    .mockResolvedValueOnce({ messages: [message] })
    .mockResolvedValue({ messages: [message, reply] });
  render(<SharedMessages peer="friend" />);
  await screen.findByText(message.body);
  const log = screen.getByRole('log');
  Object.defineProperties(log, { scrollHeight: { value: 800 }, clientHeight: { value: 200 } });
  fireEvent.scroll(log);
  await act(async () => incoming());
  await act(async () => incoming());
  expect(log.scrollTop).toBe(0);
  expect(app.client.readCommunityDM).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('New messages'));
  expect(log.scrollTop).toBe(800);
  expect(app.client.readCommunityDM).toHaveBeenLastCalledWith('friend', reply.id);
  expect(screen.queryByText('New messages')).toBeNull();
});

it('waits for visibility before refreshing or reading a background reply', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  try {
    let finish!: (data: unknown) => void;
    app.client.communityHistory
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue({ messages: [message] });
    render(<SharedMessages peer="friend" />);
    incoming();
    hidden.mockReturnValue(true);
    await act(async () => finish({ messages: [message] }));
    expect(app.client.communityHistory).toHaveBeenCalledTimes(1);
    expect(app.client.readCommunityDM).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(app.client.readCommunityDM).toHaveBeenCalledWith('friend', id));
    expect(app.client.communityHistory).toHaveBeenCalledTimes(2);
  } finally {
    hidden.mockRestore();
  }
});
