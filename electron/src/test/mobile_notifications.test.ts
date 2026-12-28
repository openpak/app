import { describe, expect, it, vi } from 'vitest';
import { inboxSnapshot, mentionText, unreadNotification, localRoute, remoteRoute } from '../platform/notificationRoutes';
import { OpenPakClient } from '../api/client';
import { bindPush, disablePush, enablePush, pushStatus } from '../platform/mobilePush';

const mocks = vi.hoisted(() => ({
  configured: false,
  external: vi.fn(),
  register: vi.fn(),
  unregister: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  listeners: new Map<string, (data: unknown) => Promise<void>>(),
}));

vi.mock('../platform/bridge', () => ({
  platformBridge: { platform: () => 'android', openExternal: mocks.external },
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

const context = {
  owner: 'self', detail: 'names' as const, pushOn: false,
  person: (id: string) => id === 'sam' ? 'Sam' : undefined,
  game: (id: number) => id === 8 ? 'Racing' : undefined,
};

describe('mobile notification destinations', () => {
  it('uses the conversation that changed, never a previously unread conversation', () => {
    const maria = { peer: 'maria', unread: 2 };
    const previous = inboxSnapshot([maria], [], []);
    const current = inboxSnapshot([maria, { peer: 'sam', unread: 1 }], [], [
      { name: 'chat', category: 'general', muted: true, unread: true },
    ]);
    expect(unreadNotification(previous, current, context)?.route).toEqual({ kind: 'dms', peer: 'sam' });
    const batch = inboxSnapshot([{ peer: 'one', unread: 1 }, { peer: 'two', unread: 1 }], [], []);
    expect(unreadNotification(previous, batch, context)?.route).toEqual({ kind: 'dms' });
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
    const tap = mocks.listeners.get('pushNotificationActionPerformed')!;
    const event = { notification: { data: { type: 'community_dm', url: 'https://invalid.example', peer: 'bad' } } };
    await tap(event);
    expect(mocks.external).toHaveBeenCalledWith('https://community.openpak.org/channels/@me');
    expect(navigate).toHaveBeenCalledTimes(1);
    await token({ value: 'sample-2' });
    expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=sample-1', expect.anything());
    await disablePush(client);
    await tap(event);
    expect(mocks.external).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=sample-2', expect.anything());
    expect(mocks.unregister).toHaveBeenCalledOnce();
    request.mockClear();
    await token({ value: 'sample-3' });
    expect(request).not.toHaveBeenCalled();
    stop();
  });
});

describe('notification content', () => {
  const newest = { id: 8, from_account: 'sam', body: 'Hello\n||secret|| world', sent_at_unix: 1 };
  const dm = { peer: 'sam', unread: 2, newest };
  const group = { id: 'group', title: 'Weekend crew', mine: false, joined: true, owner: 'self',
    muted: false, unread: 1, latest: { id: 9, author: 'sam', body: 'Race tonight?' } };
  const previous = inboxSnapshot([{ peer: 'other', unread: 4 }], [], []);
  const current = inboxSnapshot([dm], [], []);
  const preview = { ...context, detail: 'preview' as const };

  it('identifies a new sender even if total unread fell, with text off by default', () => {
    expect(unreadNotification(previous, current, context)).toEqual({
      title: 'Message from Sam', body: '2 unread messages', route: { kind: 'dms', peer: 'sam' },
    });
    expect(unreadNotification(previous, current, preview)?.body).toBe('Hello [spoiler] world');
    expect(unreadNotification(previous, current, { ...context, detail: 'type' })?.title).toBe('New direct message');
    expect(unreadNotification(current, current, context)).toBeNull();
    expect(unreadNotification(previous, current, { ...context, pushOn: true })).toBeNull();
  });

  it('never previews deleted or outgoing messages, handles attachments and bounds long previews', () => {
    for (const change of [{ deleted: true }, { from_account: 'self' }]) {
      const next = inboxSnapshot([{ ...dm, newest: { ...newest, ...change } }], [], []);
      expect(unreadNotification(previous, next, preview)?.body).toBe('2 unread messages');
    }
    const file = inboxSnapshot([{ ...dm, newest: { ...newest, filename: 'private.jpg' } }], [], []);
    expect(unreadNotification(previous, file, context)?.body).toBe('Sent an attachment · 2 unread messages');
    const long = inboxSnapshot([{ ...dm, newest: { ...newest, body: 'x'.repeat(999) } }], [], []);
    expect(unreadNotification(previous, long, preview)?.body).toHaveLength(130);
  });

  it('distinguishes invitations, group senders and ID-only group summaries', async () => {
    const client = new OpenPakClient();
    vi.spyOn(client, 'request').mockResolvedValue({ groups: [{ ...group, latest: 42 }] });
    const result = await client.listGroups();
    expect(result.groups[0].latest).toEqual({ id: 42 });
    expect(unreadNotification(previous, inboxSnapshot([], result.groups, []), preview)?.body).toBe('1 unread message');
    expect(unreadNotification(previous, inboxSnapshot([], [group], []), preview)).toEqual({
      title: 'Group message in Weekend crew', body: 'Sam · Race tonight?', route: { kind: 'dms', groupId: 'group' },
    });
    const invite = inboxSnapshot([], [{ ...group, joined: false }], []);
    expect(unreadNotification(previous, invite, context)?.body).toBe('You’re invited to Weekend crew');
    expect(unreadNotification(previous, inboxSnapshot([], [{ ...group, muted: true }], []), context)).toBeNull();
  });

  it('labels games, channels and mixed batches, suppressing muted sources and push duplicates', () => {
    const channel = { name: 'help', category: 'general', unread_count: 2 };
    const next = inboxSnapshot([dm], [], [channel]);
    expect(unreadNotification(previous, next, context)?.body).toBe('Message from Sam · New posts in #help');
    expect(unreadNotification(previous, next, { ...context, pushOn: true })).toEqual({
      title: 'New posts in #help', body: '2 unread posts', route: { kind: 'channel', channel: 'help' },
    });
    expect(unreadNotification(previous, inboxSnapshot([], [], [], { 8: 1 }), context)).toEqual({
      title: 'Community posts · Racing', body: '1 unread post', route: { kind: 'game', gameId: 8 },
    });
    expect(unreadNotification(previous, inboxSnapshot([], [], [{ ...channel, app_muted: true }], { 8: 1 }), context)).toBeNull();
  });

  it('applies the same lock screen settings to mentions and hides spoilers', () => {
    const mention = { author: 'sam', post: '1', name: 'Help', preview: 'A secret', seen: false, source: 'channel', created: '' };
    expect(mentionText(mention, 'names')).toEqual({ title: '@sam mentioned you', body: 'In Help' });
    expect(mentionText(mention, 'type')).toEqual({ title: 'New mention', body: 'Open to view the mention' });
    expect(mentionText({ ...mention, spoiler: true }, 'preview').body).toBe('In Help');
    expect(mentionText(mention, 'preview').body).toBe('Help · A secret');
  });
});
