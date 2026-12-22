import { beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ verify: vi.fn(), protect: vi.fn() }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => native }));
vi.mock('../platform/bridge', () => ({ isMobileApp: () => true }));

import { verifyParental } from '../platform/parentalLock';

beforeEach(() => vi.resetAllMocks());

it('enables protection before asking the device to verify identity', async () => {
  const password = vi.fn();
  await verifyParental('', password);
  expect(native.protect).toHaveBeenCalledWith({ enabled: true });
  expect(native.protect).toHaveBeenCalledBefore(native.verify);
  expect(password).not.toHaveBeenCalled();
});

it('stays locked when the device declines verification', async () => {
  const password = vi.fn();
  native.verify.mockRejectedValue(new Error('Cancelled'));
  await expect(verifyParental('ignored', password)).rejects.toThrow('Cancelled');
  expect(password).not.toHaveBeenCalled();
});

it('fails closed if window protection cannot be enabled', async () => {
  native.protect.mockRejectedValue(new Error('Unavailable'));
  await expect(verifyParental('', vi.fn())).rejects.toThrow('Unavailable');
  expect(native.verify).not.toHaveBeenCalled();
});
