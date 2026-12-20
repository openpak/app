import { describe, expect, it, vi } from 'vitest';
import { inboxSnapshot, increasedUnread, localRoute, remoteRoute } from '../platform/notificationRoutes';
import { OpenPakClient } from '../api/client';
import { bindPush, disablePush, enablePush, pushStatus } from '../platform/mobilePush';

const mocks = vi.hoisted(() => ({
  configured: false,
  register: vi.fn(),
  unregister: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  listeners: new Map<string, (data: unknown) => Promise<void>>(),
}));

vi.mock('../platform/bridge', () => ({
  platformBridge: { platform: () => 'android' },
  AndroidAppDistribution: { getDistribution: async () => ({ pushConfigured: mocks.configured }) },
}));
vi.mock('@capacitor/preferences', () => ({
  Preferences: { get: async () => ({ value: null }), set: mocks.save, remove: mocks.remove },
}));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    register: mocks.register,
    unregister: mocks.unregister,
    requestPermissions: async () => ({ receive: 'granted' }),
    addListener: async (name: string, handler: (data: unknown) => Promise<void>) => {
      mocks.listeners.set(name, handler);
      return { remove: () => mocks.listeners.delete(name) };
    },
  },
}));

describe('mobile notification destinations', () => {
  it('uses the conversation that changed, never a previously unread conversation', () => {
    const maria = { peer: 'maria', unread: 2 };
    const previous = inboxSnapshot([maria], [], []);
    const current = inboxSnapshot([maria, { peer: 'sam', unread: 1 }], [], [
      { name: 'chat', category: 'general', muted: true, unread: true },
    ]);
    expect(increasedUnread(previous, current)).toEqual({ kind: 'dms', peer: 'sam' });
    const batch = inboxSnapshot([{ peer: 'one', unread: 1 }, { peer: 'two', unread: 1 }], [], []);
    expect(increasedUnread(previous, batch)).toEqual({ kind: 'dms' });
  });

  it('rejects stale accounts, malformed IDs and privileged routes', () => {
    const target = { accountId: 'owner', route: { kind: 'game', gameId: 7 } };
    expect(localRoute(target, 'owner')).toEqual(target.route);
    expect(localRoute(target, 'another')).toBeNull();
    expect(localRoute({ ...target, route: { kind: 'game', gameId: -1 } }, 'owner')).toBeNull();
    expect(localRoute({ ...target, route: { kind: 'staff' } }, 'owner')).toBeNull();
    expect(localRoute({ ...target, route: { kind: 'dms', groupId: 'room' } }, 'owner')).toEqual({ kind: 'dms', groupId: 'room' });
    expect(remoteRoute('call')).toEqual({ kind: 'voice' });
    expect(remoteRoute('message')).toEqual({ kind: 'dms' });
    expect(remoteRoute('invitation')).toEqual({ kind: 'friends' });
    expect(remoteRoute('join')).toBeNull();
  });

  it('registers only on explicit opt-in, rotates and forgets the device, ignores late events', async () => {
    const client = new OpenPakClient();
    client.setToken('session');
    const request = vi.spyOn(client, 'request').mockResolvedValue({});
    const navigate = vi.fn();
    const unbind = bindPush(client, 'owner', navigate);
    await Promise.resolve();
    expect(pushStatus()).toBe('unavailable');
    unbind();
    mocks.configured = true;
    const stop = bindPush(client, 'owner', navigate);
    await vi.waitFor(() => expect(pushStatus()).toBe('off'));
    expect(mocks.register).not.toHaveBeenCalled();
    await enablePush();
    expect(mocks.register).toHaveBeenCalledOnce();
    const token = mocks.listeners.get('registration')!;
    await token({ value: 'sample-1' });
    expect(pushStatus()).toBe('on');
    expect(request).toHaveBeenCalledWith('POST', '/api/v1/me/push', expect.objectContaining({ body: { token: 'sample-1', platform: 'fcm' } }));
    await mocks.listeners.get('pushNotificationActionPerformed')!({ notification: { data: { type: 'message' } } });
    expect(navigate).toHaveBeenCalledWith({ kind: 'dms' });
    await token({ value: 'sample-2' });
    expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=sample-1', expect.anything());
    await disablePush(client);
    expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=sample-2', expect.anything());
    expect(mocks.unregister).toHaveBeenCalledOnce();
    request.mockClear();
    await token({ value: 'sample-3' });
    expect(request).not.toHaveBeenCalled();
    stop();
  });
});
