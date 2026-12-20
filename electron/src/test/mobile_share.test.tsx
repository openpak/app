import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MobileIntegration } from '../components/MobileIntegration';
import { sessionDrafts } from '../state/dmSession';

const app = vi.hoisted(() => ({
  account: { account_id: 'owner' },
  client: {},
  friends: [{ account_id: 'bob', handle: 'Bob' }],
  dmConversations: [],
  setRoute: vi.fn(),
  setPreferencesOpen: vi.fn(),
  t: (key: string) => key,
}));
const listener = vi.hoisted(() => vi.fn());
vi.mock('../state/AppContext', () => ({ useApp: () => app }));
vi.mock('../platform/mobilePush', () => ({ bindPush: () => vi.fn() }));
vi.mock('../platform/bridge', () => ({
  platformBridge: { platform: () => 'android', hapticTap: vi.fn() },
  AndroidAppDistribution: { addListener: listener },
}));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: { addListener: async () => ({ remove: vi.fn() }) } }));
vi.mock('@capacitor/keyboard', () => ({ Keyboard: { addListener: async () => ({ remove: vi.fn() }) } }));

it('requires a recipient and appends shared text without replacing an unsent DM', async () => {
  const remove = vi.fn();
  listener.mockResolvedValue({ remove });
  const original = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  try {
    sessionDrafts.append('owner', 'dm:bob', 'previous draft');
    const { unmount } = render(<MobileIntegration setYouOpen={vi.fn()} />);
    const share = listener.mock.calls[0][1];
    act(() => share({ text: 'https://openpak.org' }));
    expect(app.setRoute).not.toHaveBeenCalled();
    expect(sessionDrafts.get('owner', 'dm:bob')).toBe('previous draft');
    fireEvent.click(screen.getByText('Bob'));
    expect(app.setRoute).toHaveBeenCalledWith({ kind: 'dms', peer: 'bob' });
    expect(sessionDrafts.get('owner', 'dm:bob')).toBe('previous draft\nhttps://openpak.org');
    expect(sessionDrafts.get('someone-else', 'dm:bob')).toBe('');
    unmount();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
  } finally {
    HTMLDialogElement.prototype.showModal = original;
    sessionDrafts.clear('owner');
  }
});
