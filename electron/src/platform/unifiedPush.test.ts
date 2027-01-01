import { beforeEach, expect, it, vi } from 'vitest';
import { registerDistributor } from './unifiedPush';

const mocks = vi.hoisted(() => ({
  getSavedDistributor: vi.fn(),
  getDistributors: vi.fn(),
  saveDistributor: vi.fn(),
  register: vi.fn(),
}));
vi.mock('capacitor-unifiedpush', () => ({ UnifiedPush: mocks }));
vi.mock('@capacitor/core', () => ({
  CapacitorHttp: { get: async () => ({ status: 200, data: { publicKey: 'A'.repeat(87) } }) },
}));

const bundled = 'org.openpak.companion';
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ publicKey: 'A'.repeat(87) }) }));
  mocks.getDistributors.mockResolvedValue({ distributors: ['external', bundled] });
  mocks.getSavedDistributor.mockResolvedValue({ distributor: null });
});

it('prefers the embedded provider for a fresh registration', async () => {
  await registerDistributor();
  expect(mocks.saveDistributor).toHaveBeenCalledWith({ distributor: bundled });
  expect(mocks.register).toHaveBeenCalledOnce();
});
it('keeps a saved external provider', async () => {
  mocks.getSavedDistributor.mockResolvedValue({ distributor: 'external' });
  await registerDistributor();
  expect(mocks.saveDistributor).not.toHaveBeenCalled();
  expect(mocks.register).toHaveBeenCalledOnce();
});
it('uses normal distributor selection when the embedded service is absent', async () => {
  mocks.getDistributors.mockResolvedValue({ distributors: ['external'] });
  await registerDistributor();
  expect(mocks.saveDistributor).not.toHaveBeenCalled();
  expect(mocks.register).toHaveBeenCalledOnce();
});
