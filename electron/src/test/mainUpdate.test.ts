import { afterEach, expect, it, vi } from 'vitest';
import { mainUpdate } from '../platform/mainUpdate';

afterEach(() => { vi.unstubAllGlobals(); });
it('uses only newer direct builds and a fixed download endpoint', async () => {
  const sha256 = 'a'.repeat(64);
  vi.stubGlobal('fetch', async () => Response.json({ build: 123, sha256, url:'https://example.org' }));
  expect(await mainUpdate('122')).toMatchObject({ sha256, url:'https://staff.openpak.org/api/v1/mobile/app/apk' });
  expect(await mainUpdate('123')).toBeNull();
  expect(await mainUpdate('124')).toBeNull();
});
it('rejects invalid hashes and unavailable feeds', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ build: 124, sha256:'bad' }));
  await expect(mainUpdate('123')).rejects.toThrow('Invalid');
  vi.stubGlobal('fetch', async () => new Response(null, {status:503}));
  await expect(mainUpdate('123')).rejects.toThrow('unavailable');
});
