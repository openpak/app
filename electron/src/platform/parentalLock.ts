import { registerPlugin } from '@capacitor/core';
import { isMobileApp } from './bridge';

const lock = registerPlugin<{
  protect(opts: { enabled: boolean }): Promise<void>;
  verify(): Promise<void>;
}>('ParentalLock');

export async function protectParental(enabled: boolean) {
  if (isMobileApp()) await lock.protect({ enabled });
}

export async function verifyParental(password: string, unlock: (password: string) => Promise<unknown>) {
  if (isMobileApp()) {
    await protectParental(true);
    await lock.verify();
  } else {
    if (!password) throw new Error('Enter your account password.');
    await unlock(password);
  }
}
