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
  subscribeLive: vi.fn(() => () => {}),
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
  app.client.token = 'other';
  await act(async () => finish({ messages: [message] }));
  expect(screen.queryByText(message.body)).toBeNull();
  expect(app.client.readCommunityDM).not.toHaveBeenCalled();
});
