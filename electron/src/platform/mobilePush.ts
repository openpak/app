import { Preferences } from '@capacitor/preferences';
import { PushNotifications } from '@capacitor/push-notifications';
import type { OpenPakClient } from '../api/client';
import { AndroidAppDistribution, platformBridge } from './bridge';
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

// Android may rotate the token before the last POST or preference write
// finishes. Sign-out must drain those writes before ending the session.
let writes = Promise.resolve();
function enqueueWrite(run: () => Promise<void>) {
  const operation = writes.then(run);
  writes = operation.catch(() => {});
  return operation;
}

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
    const encrypted = token.startsWith('wp1:');
    await client.request('DELETE', encrypted ? '/api/v1/me/push' : '/api/v1/me/push?token=' + encodeURIComponent(token), {
      ...(encrypted ? {body: {token}} : {}),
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
  if ((state === 'unavailable' || state === 'off') && !previous) return writes;
  const session = client.token;
  publish('off');
  await enqueueWrite(async () => {
    await Promise.allSettled([
      previous && client.token === session && forget(client, previous.token),
      Preferences.remove({ key: storageKey }),
      PushNotifications.unregister(),
    ]);
  });
}

async function notificationPermission(prompt = false) {
  const grant = prompt ? await PushNotifications.requestPermissions() : await PushNotifications.checkPermissions();
  if (grant.receive !== 'granted') return false;
  const settings = await AndroidAppDistribution.notificationSettings();
  if (typeof settings?.enabled !== 'boolean') throw new Error('Notification settings unavailable');
  return settings.enabled;
}

export async function enablePush() {
  const started = ++generation;
  // A native callback can arrive while Android still has the prompt open.
  wanted = false;
  publish('pending');
  try {
    const permission = await notificationPermission(true);
    await writes;
    if (started !== generation) return;
    if (!permission) throw new Error('Permission denied');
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
  // Resume and a queued notification tap can arrive in either order. Share
  // only checks for the same permission generation and authenticated session.
  let checking: { generation: number; result: Promise<boolean> } | undefined;
  function recheck() {
    const started = generation;
    if (checking?.generation === started) return checking.result;
    const result = notificationPermission().catch(() => null).then(async permission => {
      if (!current() || !wanted || generation !== started) return false;
      if (permission === true) return true;
      if (permission === false) {
        await disablePush(client);
      } else {
        generation++;
        wanted = false;
        publish('error');
      }
      return false;
    }).finally(() => {
      if (checking?.generation === started) checking = undefined;
    });
    checking = { generation: started, result };
    return result;
  }

  function visible() {
    if (!document.hidden && current() && wanted) void recheck();
  }

  async function bind() {
    if (!(await AndroidAppDistribution.getDistribution()).pushConfigured || !current()) return;
    await writes;
    if (!current()) return;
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
      const permission = await notificationPermission().catch(() => null);
      if (!current() || restoring !== generation) return;
      if (permission === null) permissionUnavailable = true;
      else if (permission) wanted = true;
      else await disablePush(client);
    } else if (saved) {
      await Preferences.remove({ key: storageKey });
      await PushNotifications.unregister();
    }
    if (!current()) return;
    const binding = generation;
    // Only the F-Droid adapter reports withdrawals. Serialize them with
    // registration writes so a late event cannot erase a rotated endpoint.
    const transport: typeof PushNotifications & {
      onWithdrawal?: (callback: (token: string) => Promise<boolean>) => Promise<{remove(): Promise<void>}>;
    } = PushNotifications;
    const withdrawal = transport.onWithdrawal?.(async token => {
      let handled = false;
      await enqueueWrite(async () => {
        if (!current()) return;
        if (registration?.token === token && registration.owner === owner) {
          await forget(client, token);
          if (!current()) return;
          await Preferences.remove({ key: storageKey });
          if (!current()) return;
          registration = null;
          if (wanted) publish('error');
        }
        handled = true;
      });
      return handled;
    });
    const results = await Promise.all([
      ...(withdrawal ? [withdrawal] : []),
      PushNotifications.addListener('registration', async ({ value: token }) => {
        if (!token || !current() || !wanted) return;
        const request = generation;
        // Never start an upload while return-from-settings approval is pending.
        // Wait outside the write queue because a denial queues unregistration.
        if (checking?.generation === request && !(await checking.result)) return;
        return enqueueWrite(async () => {
          if (!current() || !wanted || request !== generation) return;
          const old = registration;
          const { signal, cleanup } = createTimeoutSignal(15000);
          try {
            await client.request('POST', '/api/v1/me/push', {
              body: { token, platform: token.startsWith('wp1:') ? 'webpush' : 'fcm' }, signal,
            });
            if (!current() || request !== generation) {
              // Never issue a late DELETE with another account's credentials.
              if (client.token === session && old?.token !== token) await forget(client, token);
              return;
            }
            registration = { owner, token };
            if (old && old.token !== token) await forget(client, old.token);
            if (!current() || request !== generation) return;
            await Preferences.set({ key: storageKey, value: JSON.stringify(registration) });
            if (current() && request === generation) publish('on');
          } catch {
            // The server may have committed the POST before the response
            // was lost. Keep a previously confirmed registration intact.
            if (client.token === session && old?.token !== token && registration?.token !== token) {
              await forget(client, token);
            }
            if (current() && request === generation) publish('error');
          } finally {
            cleanup();
          }
        });
      }),
      PushNotifications.addListener('registrationError', () => {
        if (current() && wanted) publish('error');
      }),
      PushNotifications.addListener('pushNotificationActionPerformed', async ({ notification }) => {
        const started = generation;
        if (!current() || !wanted || !(await recheck()) || started !== generation) return;
        if (!current() || !wanted) return;
        if (notification.data?.type === 'community_dm') {
          navigate({ kind: 'dms' });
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
    document.addEventListener('visibilitychange', visible);
    // A cold-start tap can finish a denial before listener setup completes.
    if (binding !== generation) return;
    publish(permissionUnavailable ? 'error' : wanted ? 'on' : 'off');
    if (wanted) await PushNotifications.register();
  }
  void bind().catch(() => { if (current() && wanted) publish('error'); });
  return () => {
    active = false;
    document.removeEventListener('visibilitychange', visible);
    handles.forEach((handle) => void handle.remove());
    registration = null;
    wanted = false;
    generation++;
    publish('unavailable');
  };
}
