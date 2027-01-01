import { expect, it, vi } from 'vitest';
import { bindPush, enablePush, pushStatus } from '../platform/mobilePush';
import { endpointToken } from '../platform/unifiedPush';
import { OpenPakClient } from '../api/client';

const native = vi.hoisted(() => ({
  listeners: new Map<string, (event: unknown) => Promise<void>>(),
  read: vi.fn(async (): Promise<{value:string|null}> => ({value:null})),
  latest: vi.fn(),
  ack: vi.fn(),
  remove: vi.fn(),
}));
vi.mock('capacitor-unifiedpush', () => ({
  UnifiedPush: {
    addListener: async (name: string, handler: (event: unknown) => Promise<void>) => {
      native.listeners.set(name, handler);
      return {remove: async () => native.listeners.delete(name)};
    },
    checkPermissions: async () => ({notifications:'granted'}),
    requestPermissions: async () => ({notifications:'granted'}),
    getSavedDistributor: async () => ({distributor:null}),
    getDistributors: async () => ({distributors:['org.openpak.companion']}),
    saveDistributor: vi.fn(),
    getLastEndpoint: native.latest,
    ackUnregistrations: native.ack,
    register: vi.fn(),
  },
}));
vi.mock('@capacitor/push-notifications', async () => import('../platform/unifiedPush'));
vi.mock('@capacitor/preferences', () => ({
  Preferences: {get: native.read, set: vi.fn(), remove: native.remove},
}));
vi.mock('../platform/bridge', () => ({
  platformBridge: {platform: () => 'android'},
  AndroidAppDistribution: {
    getDistribution: async () => ({pushConfigured:true}),
    notificationSettings: async () => ({enabled:true}),
  },
}));

it('withdraws only the active UnifiedPush subscription, including replay after rotation', async () => {
  vi.stubGlobal('fetch', async () => ({ok:true,json:async () => ({publicKey:'A'.repeat(87)})}));
  const client = new OpenPakClient();
  client.setToken('session');
  const request = vi.spyOn(client, 'request').mockResolvedValue({});
  const stop = bindPush(client, 'owner', vi.fn());
  const first = {instance:'primary', endpoint:'https://example.org/a', pubKeySet:{auth:'a',p256dh:'b'}};
  const next = {...first,pubKeySet:{auth:'c',p256dh:'d'}};
  try {
    await vi.waitFor(() => expect(pushStatus()).toBe('off'));
    await enablePush();
    const update = native.listeners.get('endpoint')!;
    const revoke = native.listeners.get('unregistered')!;
    await update(first);
    await vi.waitFor(() => expect(pushStatus()).toBe('on'));
    await update(next);
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    request.mockClear();
    native.latest.mockResolvedValue(next);
    await revoke({...first,id:'old'});
    await revoke({...next,id:'reused'});
    native.latest.mockResolvedValue({instance:'primary',endpoint:null});
    await revoke({...first,id:'late'});
    await revoke({...next,instance:'other',id:'other'});
    expect(native.ack).toHaveBeenCalledTimes(4);
    expect(request).not.toHaveBeenCalled();
    expect(pushStatus()).toBe('on');
    client.setToken('different');
    await revoke({...next,id:'queued'});
    expect(native.ack).toHaveBeenCalledTimes(4);
    expect(request).not.toHaveBeenCalled();
    client.setToken('session');
    await revoke({...next,id:'queued'});
    await revoke({...next,id:'queued'});
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('DELETE','/api/v1/me/push',expect.objectContaining({
      body:{token:endpointToken(next.endpoint,next.pubKeySet)},
    }));
    expect(native.remove).toHaveBeenCalledOnce();
    expect(pushStatus()).toBe('error');
    expect(native.ack).toHaveBeenLastCalledWith({ids:['queued']});
  } finally {
    stop();
    vi.unstubAllGlobals();
  }
});

it('retries a queued withdrawal after a native read failure on cold start', async () => {
  const event = {id:'cold',instance:'primary',endpoint:'https://example.org/c',pubKeySet:{auth:'a',p256dh:'b'}};
  const token = endpointToken(event.endpoint,event.pubKeySet);
  native.ack.mockClear();
  native.read.mockResolvedValueOnce({value:JSON.stringify({owner:'owner',token})});
  native.latest.mockRejectedValueOnce(new Error('busy')).mockResolvedValue({instance:'primary',endpoint:null});
  vi.stubGlobal('fetch', async () => ({ok:true,json:async () => ({publicKey:'A'.repeat(87)})}));
  const client = new OpenPakClient();
  client.setToken('session');
  const request = vi.spyOn(client,'request').mockResolvedValue({});
  const stop = bindPush(client,'owner',vi.fn());
  try {
    await vi.waitFor(() => expect(pushStatus()).toBe('on'));
    const revoke = native.listeners.get('unregistered')!;
    await revoke(event);
    expect(native.ack).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    await revoke(event);
    expect(request).toHaveBeenCalledWith('DELETE','/api/v1/me/push',expect.objectContaining({body:{token}}));
    expect(native.ack).toHaveBeenCalledWith({ids:['cold']});
    expect(pushStatus()).toBe('error');
  } finally {
    stop();
    vi.unstubAllGlobals();
  }
});
