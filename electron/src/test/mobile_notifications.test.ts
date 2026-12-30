import { describe, expect, it, vi } from 'vitest';
import { inboxSnapshot, mentionText, unreadNotification, localRoute, remoteRoute } from '../platform/notificationRoutes';
import { OpenPakClient } from '../api/client';
import { bindPush, disablePush, enablePush, pushStatus } from '../platform/mobilePush';

const mocks = vi.hoisted(() => ({
  configured: false,
  settings: vi.fn(async () => ({ enabled: true })),
  requestPermission: vi.fn(async () => ({ receive: 'granted' })),
  read: vi.fn(async (): Promise<{ value: string | null }> => ({ value: null })),
  check: vi.fn(async () => ({ receive: 'granted' })),
  external: vi.fn(),
  inbox: vi.fn(async () => {}),
  register: vi.fn(),
  unregister: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  listeners: new Map<string, (data: unknown) => Promise<void>>(),
}));

vi.mock('../platform/bridge', () => ({
  platformBridge: { platform: () => 'android', openExternal: mocks.external },
  AndroidAppDistribution: { notificationSettings: mocks.settings, openCommunityInbox: vi.fn(), getDistribution: async () => ({ pushConfigured: mocks.configured }) },
}));
vi.mock('@capacitor/preferences', () => ({
  Preferences: { get: mocks.read, set: mocks.save, remove: mocks.remove },
}));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    register: mocks.register,
    unregister: mocks.unregister,
    requestPermissions: mocks.requestPermission,
    checkPermissions: mocks.check,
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
    expect(localRoute({ ...target, route: { kind: 'dms', peer: 'sam' } }, 'owner', true)).toEqual({ kind: 'dms', peer: 'sam', legacy: true });
    expect(remoteRoute('message')).toEqual({ kind: 'dms', legacy: true });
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
    expect(navigate).toHaveBeenCalledWith({ kind: 'dms', legacy: true });
    const tap = mocks.listeners.get('pushNotificationActionPerformed')!;
    const event = { notification: { data: { type: 'community_dm', url: 'https://invalid.example', peer: 'bad' } } };
    await tap(event);
    expect(navigate).toHaveBeenLastCalledWith({kind:'dms'});
    expect(mocks.external).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledTimes(2);
    await token({ value: 'sample-2' });
    expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=sample-1', expect.anything());
    await disablePush(client);
    await tap(event);
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(mocks.external).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=sample-2', expect.anything());
    expect(mocks.unregister).toHaveBeenCalledOnce();
    request.mockClear();
    await token({ value: 'sample-3' });
    expect(request).not.toHaveBeenCalled();
    stop();
  });
  it('waits for a late registration and removes it before sign-out finishes', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    let complete!: () => void;
    const request = vi.spyOn(client, 'request').mockResolvedValue({})
      .mockImplementationOnce(() => new Promise<void>(resolve => { complete = resolve; }));
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('off'));
      await enablePush();
      mocks.save.mockClear();
      const pending = mocks.listeners.get('registration')!({ value: 'late/phone' });
      await vi.waitFor(() => expect(complete).toBeDefined());
      const signOut = disablePush(client).then(() => client.setToken(null));
      expect(pushStatus()).toBe('off');
      await new Promise(resolve => setTimeout(resolve, 0));
      complete();
      await Promise.all([pending, signOut]);
      expect(request).toHaveBeenLastCalledWith('DELETE', '/api/v1/me/push?token=late%2Fphone', expect.anything());
      expect(mocks.save).not.toHaveBeenCalled();
      expect(pushStatus()).toBe('off');
    } finally { stop(); }
  });

  it('keeps only the latest registration when Android rotates during an upload', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    let complete!: () => void;
    const request = vi.spyOn(client, 'request').mockResolvedValue({})
      .mockImplementationOnce(() => new Promise<void>(resolve => { complete = resolve; }));
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('off'));
      await enablePush();
      const register = mocks.listeners.get('registration')!;
      const first = register({ value: 'one' });
      await vi.waitFor(() => expect(complete).toBeDefined());
      const second = register({ value: 'two' });
      complete();
      await Promise.all([first, second]);
      expect(pushStatus()).toBe('on');
      expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=one', expect.anything());
      expect(mocks.save).toHaveBeenLastCalledWith({
        key: 'openpak.community.push', value: JSON.stringify({ owner: 'owner', token: 'two' }),
      });
      await disablePush(client);
      expect(request).toHaveBeenLastCalledWith('DELETE', '/api/v1/me/push?token=two', expect.anything());
    } finally { stop(); }
  });

  it('never sends queued writes or cleanup using the next player’s session', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    let complete!: () => void;
    const request = vi.spyOn(client, 'request').mockResolvedValue({})
      .mockImplementationOnce(() => new Promise<void>(resolve => { complete = resolve; }));
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('off'));
      await enablePush();
      const register = mocks.listeners.get('registration')!;
      const first = register({ value: 'one' });
      await vi.waitFor(() => expect(complete).toBeDefined());
      const second = register({ value: 'two' });
      client.setToken('next');
      complete();
      await Promise.all([first, second]);
      expect(request).toHaveBeenCalledOnce();
    } finally { stop(); }
  });

  it('cleans up an unconfirmed token after a lost response and allows retry', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    const request = vi.spyOn(client, 'request').mockResolvedValue({})
      .mockRejectedValueOnce(new Error('response lost'));
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('off'));
      await enablePush();
      const register = mocks.listeners.get('registration')!;
      await register({ value: 'unknown' });
      expect(pushStatus()).toBe('error');
      expect(request).toHaveBeenLastCalledWith('DELETE', '/api/v1/me/push?token=unknown', expect.anything());
      await enablePush();
      await register({ value: 'retry' });
      expect(pushStatus()).toBe('on');
      await disablePush(client);
    } finally { stop(); }
  });

  it('ignores callbacks during a permission prompt and after denial until a successful retry', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    const request = vi.spyOn(client, 'request').mockResolvedValue({});
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('off'));
      let deny!: () => void;
      mocks.requestPermission.mockImplementationOnce(() => new Promise(resolve => {
        deny = () => resolve({ receive: 'denied' });
      }));
      mocks.external.mockClear();
      mocks.inbox.mockClear();
      const pending = enablePush();
      const token = mocks.listeners.get('registration')!;
      const tap = mocks.listeners.get('pushNotificationActionPerformed')!;
      const event = { notification: { data: { type: 'community_dm' } } };
      await token({ value: 'early' });
      await tap(event);
      deny();
      await pending;
      await tap(event);
      await token({ value: 'late' });
      expect(request).not.toHaveBeenCalled();
      expect(mocks.external).not.toHaveBeenCalled();
      expect(mocks.inbox).not.toHaveBeenCalled();
      expect(pushStatus()).toBe('error');
      await enablePush();
      await token({ value: 'approved' });
      expect(pushStatus()).toBe('on');
      expect(request).toHaveBeenCalledOnce();
    } finally { stop(); }
  });

  it('checks restored permissions before exposing a saved registration to callbacks', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    const request = vi.spyOn(client, 'request').mockResolvedValue({});
    mocks.read.mockResolvedValueOnce({ value: JSON.stringify({ owner: 'owner', token: 'saved' }) });
    let deny!: () => void;
    mocks.check.mockImplementationOnce(() => new Promise(resolve => {
      deny = () => resolve({ receive: 'denied' });
    }));
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(deny).toBeDefined());
      const status = pushStatus();
      await mocks.listeners.get('registration')?.({ value: 'early' });
      deny();
      await vi.waitFor(() => expect(pushStatus()).toBe('off'));
      expect(status).not.toBe('on');
      expect(request).toHaveBeenCalledOnce();
      expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=saved', expect.anything());
    } finally { stop(); }
  });

  it('restores approved Community taps and drops them when the account changes', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    mocks.read.mockResolvedValueOnce({ value: JSON.stringify({ owner: 'owner', token: 'saved' }) });
    mocks.external.mockClear();
    mocks.inbox.mockClear();
    mocks.register.mockClear();
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('on'));
      expect(mocks.register).toHaveBeenCalledOnce();
      const tap = mocks.listeners.get('pushNotificationActionPerformed')!;
      const event = { notification: { data: { type: 'community_dm' } } };
      await tap(event);
      expect(mocks.inbox).toHaveBeenCalledWith({kind:'dms'});
      client.setToken('other');
      await tap(event);
      expect(mocks.external).not.toHaveBeenCalled();
      expect(mocks.inbox).toHaveBeenCalledOnce();
    } finally { stop(); }
  });

  it('respects disabled app notifications even when Android reports runtime permission granted', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    mocks.read.mockResolvedValueOnce({ value: JSON.stringify({ owner: 'owner', token: 'saved' }) });
    mocks.settings.mockResolvedValueOnce({ enabled: false });
    mocks.register.mockClear();
    const request = vi.spyOn(client, 'request').mockResolvedValue({});
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('off'));
      await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
      mocks.settings.mockResolvedValueOnce({ enabled: false });
      await enablePush();
      expect(pushStatus()).toBe('error');
      expect(mocks.register).not.toHaveBeenCalled();
      await enablePush();
      await mocks.listeners.get('registration')!({ value: 'approved' });
      expect(pushStatus()).toBe('on');
      mocks.settings.mockResolvedValueOnce({ enabled: false });
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.waitFor(() => expect(pushStatus()).toBe('off'));
      expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=approved', expect.anything());
    } finally { stop(); }
  });

  it('drops Community taps and removes the registration after Android permission is revoked while away', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    const request = vi.spyOn(client, 'request').mockResolvedValue({});
    mocks.read.mockResolvedValueOnce({ value: JSON.stringify({ owner: 'owner', token: 'saved' }) });
    mocks.inbox.mockClear();
    mocks.unregister.mockClear();
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('on'));
      mocks.check.mockClear();
      let deny!: () => void;
      mocks.check.mockImplementationOnce(() => new Promise(resolve => {
        deny = () => resolve({ receive: 'denied' });
      }));
      document.dispatchEvent(new Event('visibilitychange'));
      const tap = mocks.listeners.get('pushNotificationActionPerformed')!;
      const pending = tap({ notification: { data: { type: 'community_dm' } } });
      const rotation = mocks.listeners.get('registration')!({ value: 'during-check' });
      expect(mocks.check).toHaveBeenCalledOnce();
      await Promise.resolve();
      expect(request).not.toHaveBeenCalled();
      deny();
      await Promise.all([pending, rotation]);
      await vi.waitFor(() => expect(mocks.unregister).toHaveBeenCalledOnce());
      expect(pushStatus()).toBe('off');
      expect(mocks.inbox).not.toHaveBeenCalled();
      expect(request).toHaveBeenCalledWith('DELETE', '/api/v1/me/push?token=saved', expect.anything());
      await mocks.listeners.get('registration')!({ value: 'later' });
      expect(request).toHaveBeenCalledOnce();
    } finally { stop(); }
  });

  it('ignores a tap whose Android permission result arrives under a new account', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    mocks.read.mockResolvedValueOnce({ value: JSON.stringify({ owner: 'owner', token: 'saved' }) });
    mocks.inbox.mockClear();
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('on'));
      let approve!: () => void;
      mocks.check.mockImplementationOnce(() => new Promise(resolve => {
        approve = () => resolve({ receive: 'granted' });
      }));
      const pending = mocks.listeners.get('pushNotificationActionPerformed')!({
        notification: { data: { type: 'community_dm' } },
      });
      client.setToken('next');
      approve();
      await pending;
      expect(mocks.inbox).not.toHaveBeenCalled();
    } finally { stop(); }
  });

  it('keeps a saved registration on failed tap checks but waits for approval before opening Community', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    const request = vi.spyOn(client, 'request').mockResolvedValue({});
    mocks.read.mockResolvedValueOnce({ value: JSON.stringify({ owner: 'owner', token: 'saved' }) });
    mocks.remove.mockClear();
    mocks.inbox.mockClear();
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('on'));
      mocks.check.mockRejectedValueOnce(new Error('Android unavailable'));
      const tap = mocks.listeners.get('pushNotificationActionPerformed')!;
      const event = { notification: { data: { type: 'community_dm' } } };
      await tap(event);
      await tap(event);
      expect(pushStatus()).toBe('error');
      expect(mocks.remove).not.toHaveBeenCalled();
      expect(mocks.inbox).not.toHaveBeenCalled();
      expect(request).not.toHaveBeenCalled();
      await enablePush();
      await mocks.listeners.get('registration')!({ value: 'saved' });
      await tap(event);
      expect(mocks.inbox).toHaveBeenCalledOnce();
    } finally { stop(); }
  });

  it('keeps saved preferences but rejects callbacks if permission lookup fails', async () => {
    mocks.configured = true;
    const client = new OpenPakClient();
    client.setToken('current');
    const request = vi.spyOn(client, 'request').mockResolvedValue({});
    mocks.read.mockResolvedValueOnce({ value: JSON.stringify({ owner: 'owner', token: 'saved' }) });
    mocks.check.mockRejectedValueOnce(new Error('Android unavailable'));
    mocks.remove.mockClear();
    const stop = bindPush(client, 'owner', mocks.inbox);
    try {
      await vi.waitFor(() => expect(pushStatus()).toBe('error'));
      await mocks.listeners.get('registration')!({ value: 'late' });
      expect(request).not.toHaveBeenCalled();
      expect(mocks.remove).not.toHaveBeenCalled();
      await enablePush();
      await mocks.listeners.get('registration')!({ value: 'saved' });
      expect(pushStatus()).toBe('on');
    } finally { stop(); }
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
