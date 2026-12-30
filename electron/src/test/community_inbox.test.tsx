import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { parseLiveFrame, type LiveEvent } from '../api/live';
import { CommunityInbox } from '../components/CommunityInbox';

const app = vi.hoisted(() => ({
  account: { account_id: 'player' },
  client: { token: 'session' },
  prefs: { desktopNotifications: true },
  presenceMode: 'online',
  route: { kind: 'companion' },
  setRoute: vi.fn(),
  subscribeLive: vi.fn(),
}));
const external = vi.hoisted(() => vi.fn());
vi.mock('../state/AppContext', () => ({ useApp: () => app }));
vi.mock('../platform/bridge', () => ({ platformBridge: { platform: () => 'web', openExternal: external } }));

it('only shows a generic hint while signed in and opens Companion messages after a tap', () => {
  let receive!: (event: LiveEvent) => void;
  const stop = vi.fn();
  app.subscribeLive.mockImplementation((fn) => { receive = fn; return stop; });
  const { rerender } = render(<CommunityInbox />);
  expect(parseLiveFrame('community-dm:peer')).toBeNull();
  act(() => receive(parseLiveFrame('dm')!));
  expect(screen.queryByRole('status')).toBeNull();
  act(() => receive(parseLiveFrame('community-dm')!));
  expect(external).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText(/New Community message/));
  expect(app.setRoute).toHaveBeenCalledWith({kind:'dms'});
  expect(screen.queryByRole('status')).toBeNull();
  act(() => receive({ kind: 'community-dm' }));
  fireEvent.click(screen.getByLabelText('Dismiss Community alert'));
  expect(external).not.toHaveBeenCalled();
  app.client.token = 'other';
  act(() => receive({ kind: 'community-dm' }));
  expect(screen.queryByRole('status')).toBeNull();
  app.presenceMode = 'dnd';
  rerender(<CommunityInbox />);
  expect(stop).toHaveBeenCalledOnce();
  app.route.kind = 'dms';
  rerender(<CommunityInbox />);
  fireEvent.click(screen.getByText('Open full Community app'));
  expect(external).toHaveBeenCalledWith('https://community.openpak.org/channels/@me');
});
