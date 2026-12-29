import { Preferences } from '@capacitor/preferences';
import { PushNotifications } from '@capacitor/push-notifications';
import type { OpenPakClient } from '../api/client';
import { AndroidAppDistribution, platformBridge } from './bridge';
import { openCommunityInbox } from './communityInbox';
import { remoteRoute } from './notificationRoutes';
import type { AppRoute } from '../api/types';
import { createTimeoutSignal } from '../utils/compat';

const storageKey = 'openpak.community.push';
type Registration = { owner: string; token: string };
type Status = 'unavailable' | 'off' | 'pending' | 'on' | 'error';
let registration: Registration | null = null;
let generation = 0;
let state: Status = 'unavailable';
let wanted = false;
let timeout: number | undefined;
const listeners = new Set<() => void>();

export function subscribePush(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function pushStatus() { return state; }

function publish(status: Status) {
  window.clearTimeout(timeout);
  state = status;
  listeners.forEach((listener) => listener());
}

async function forget(client: OpenPakClient, token: string) {
  if (!client.token) return;
  const { signal, cleanup } = createTimeoutSignal(2500);
  try {
    await client.request('DELETE', '/api/v1/me/push?token=' + encodeURIComponent(token), {
      signal, signOutOn401: false,
    }).catch(() => {});
  } finally {
    cleanup();
  }
}

export async function disablePush(client: OpenPakClient) {
  generation++;
  wanted = false;
  const previous = registration;
  registration = null;
  if (state === 'unavailable' && !previous) return;
  if (state === 'off' && !previous) return;
  publish('off');
  await Promise.allSettled([
    previous && forget(client, previous.token),
    Preferences.remove({ key: storageKey }),
    PushNotifications.unregister(),
  ]);
}

export async function enablePush() {
  const started = ++generation;
  // A native callback can arrive while Android still has the prompt open.
  wanted = false;
  publish('pending');
  try {
    const permission = await PushNotifications.requestPermissions();
    if (started !== generation) return;
    if (permission.receive !== 'granted') throw new Error('Permission denied');
    wanted = true;
    timeout = window.setTimeout(() => publish('error'), 20000);
    await PushNotifications.register();
  } catch {
    if (started === generation) publish('error');
  }
}

// Only configured Android builds expose this control. The server accepts FCM tokens,
// so an Apple device token cannot be registered directly.
export function bindPush(client: OpenPakClient, owner: string, navigate: (route: AppRoute) => void) {
  if (platformBridge.platform() !== 'android') return () => {};
  const session = client.token;
  let active = true;
  const current = () => active && !!session && session === client.token;
  const handles: Array<{ remove(): Promise<void> }> = [];
  async function bind() {
    if (!(await AndroidAppDistribution.getDistribution()).pushConfigured || !current()) return;
    const { value } = await Preferences.get({ key: storageKey });
    if (!current()) return;
    const saved: Registration | null = value ? JSON.parse(value) : null;
    registration = saved?.owner === owner && saved.token ? saved : null;
    wanted = false;
    let permissionUnavailable = false;
    if (registration) {
      // Check before attaching listeners. Capacitor can replay a cold-start tap
      // immediately when the action listener is installed.
      const restoring = generation;
      const permission = await PushNotifications.checkPermissions().catch(() => null);
      if (!current() || restoring !== generation) return;
      if (!permission) permissionUnavailable = true;
      else if (permission.receive === 'granted') wanted = true;
      else await disablePush(client);
    } else if (saved) {
      await Preferences.remove({ key: storageKey });
      await PushNotifications.unregister();
    }
    if (!current()) return;
    const results = await Promise.all([
      PushNotifications.addListener('registration', async ({ value: token }) => {
        if (!token || !current() || !wanted) return;
        const request = ++generation;
        const old = registration;
        const { signal, cleanup } = createTimeoutSignal(15000);
        try {
          await client.request('POST', '/api/v1/me/push', {
            body: { token, platform: 'fcm' }, signal,
          });
          if (!current() || request !== generation) return;
          registration = { owner, token };
          await Preferences.set({ key: storageKey, value: JSON.stringify(registration) });
          if (!current() || request !== generation) return;
          publish('on');
          if (old && old.token !== token) void forget(client, old.token);
        } catch {
          if (current() && request === generation) publish('error');
        } finally {
          cleanup();
        }
      }),
      PushNotifications.addListener('registrationError', () => {
        if (current() && wanted) publish('error');
      }),
      PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
        if (!current() || !wanted) return;
        if (notification.data?.type === 'community_dm') {
          void openCommunityInbox();
          return;
        }
        const route = remoteRoute(notification.data?.type);
        if (route) navigate(route);
      }),
    ]);
    if (!current()) {
      results.forEach((handle) => void handle.remove());
      return;
    }
    handles.push(...results);
    publish(permissionUnavailable ? 'error' : wanted ? 'on' : 'off');
    if (wanted) await PushNotifications.register();
  }
  void bind().catch(() => { if (current() && wanted) publish('error'); });
  return () => {
    active = false;
    handles.forEach((handle) => void handle.remove());
    registration = null;
    wanted = false;
    generation++;
    publish('unavailable');
  };
}
