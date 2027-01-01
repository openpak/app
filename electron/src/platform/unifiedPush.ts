import { UnifiedPush } from 'capacitor-unifiedpush';
import type { PluginListenerHandle } from '@capacitor/core';

const base64url = (v: string) => v.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

export async function registerDistributor() {
  const response = await fetch('https://openpak.org/api/v1/push/key', {
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Push settings unavailable');
  const { publicKey } = await response.json();
  if (typeof publicKey !== 'string' || !/^[\w-]{87}$/.test(publicKey))
    throw new Error('Web Push unavailable');
  // Preserve the saved choice. Only fresh opt-ins prefer the bundled provider.
  const { distributor } = await UnifiedPush.getSavedDistributor();
  if (!distributor) {
    const embedded = 'org.openpak.companion';
    const { distributors } = await UnifiedPush.getDistributors();
    if (distributors.includes(embedded)) await UnifiedPush.saveDistributor({ distributor: embedded });
  }
  await UnifiedPush.register({ vapid: publicKey });
}

export function endpointToken(endpoint: string, keys: { auth: string; p256dh: string } | null) {
  if (!keys?.auth || !keys.p256dh || !endpoint.startsWith('https://')) return null;
  return (
    'wp1:' +
    JSON.stringify({
      endpoint,
      keys: { auth: base64url(keys.auth), p256dh: base64url(keys.p256dh) },
    })
  );
}

type Events = {
  registration: { value: string };
  registrationError: { error: string };
  pushNotificationActionPerformed: { notification: { data: Record<string, unknown> } };
};
async function addListener<K extends keyof Events>(
  name: K,
  callback: (e: Events[K]) => unknown,
): Promise<PluginListenerHandle> {
  const emit = (value: Events[keyof Events]) => callback(value as Events[K]);
  if (name === 'registration') {
    return UnifiedPush.addListener('endpoint', (e) => {
      const value = endpointToken(e.endpoint, e.pubKeySet);
      if (value) emit({ value });
    });
  }
  if (name === 'registrationError') {
    return UnifiedPush.addListener('registrationFailed', (e) => emit({ error: e.reason }));
  }
  // The distributor has already displayed the encrypted notification on Android.
  const handles = await Promise.all([
    UnifiedPush.addListener('message', (e) => void UnifiedPush.ackMessages({ ids: [e.id] })),
    UnifiedPush.addListener('notificationAction', async (e) => {
      await emit({ notification: { data: e.data } });
      await UnifiedPush.ackActions({ ids: [e.id] });
    }),
  ]);
  return {
    remove: async () => {
      await Promise.all(handles.map((h) => h.remove()));
    },
  };
}

export const PushNotifications = {
  addListener,
  onWithdrawal(callback: (token: string) => Promise<boolean>) {
    return UnifiedPush.addListener('unregistered', async (event) => {
      // Android replays these events until acknowledged, including after a restart.
      try {
        const token = event.endpoint && endpointToken(event.endpoint, event.pubKeySet);
        if (token) {
          const latest = await UnifiedPush.getLastEndpoint();
          const replacement = latest.endpoint && endpointToken(latest.endpoint, latest.pubKeySet);
          if (latest.instance === event.instance && replacement !== token && !(await callback(token))) return;
        }
        await UnifiedPush.ackUnregistrations({ ids: [event.id] });
      } catch {
        // Leave the native event queued for the next binding.
      }
    });
  },
  register: registerDistributor,
  unregister: () => UnifiedPush.unregister(),
  checkPermissions: async () => ({ receive: (await UnifiedPush.checkPermissions()).notifications }),
  requestPermissions: async () => ({ receive: (await UnifiedPush.requestPermissions()).notifications }),
};
