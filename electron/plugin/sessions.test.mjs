import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBridge } from './sessions.mjs';

test('unconfigured servers expose only the public directory', async () => {
  const run = createBridge({});
  assert.deepEqual(await run({ userId: 1 }, { command: 'viewer' }), {
    account_id: null,
    enabled: false,
  });
  await assert.rejects(run({ userId: 1 }, { command: 'connect' }));
  assert.throws(() => createBridge({ key: 'x'.repeat(32), origin: 'http://example.org' }));
});

test('one grant per invoker, no browser credentials, explicit disconnect and revocation', async () => {
  const key = 'x'.repeat(32);
  let approved = false,
    starts = 0,
    revoked = false;
  const origin = 'http://127.0.0.1:4996';
  const run = createBridge({
    origin,
    key,
    fetcher: async (url, init) => {
      assert.equal(url.href, origin + '/internal/community/sharkord');
      assert.equal(init.redirect, 'error');
      assert.equal(init.headers.Authorization, 'Bearer ' + key);
      const { user, path, device } = JSON.parse(init.body);
      assert.equal(user, 42);
      if (path === 'start') {
        starts++;
        return Response.json({ device: 'only-for-server', code: 'ABCDEFG2' });
      }
      assert.equal(device, 'only-for-server');
      if (revoked) return new Response('', { status: 401 });
      if (path === 'viewer')
        return Response.json(approved ? { account_id: 'a' } : { code: 'ABCDEFG2' });
      if (path === '/me/community/lobbies') return Response.json({ games: [] });
      assert.equal(path, 'disconnect');
      return Response.json({});
    },
  });
  const invoke = (command) => run({ userId: 42 }, { command });
  const result = await Promise.all([invoke('connect'), invoke('connect')]);
  assert.equal(starts, 1);
  for (const value of result) assert.deepEqual(value, { enabled: true, code: 'ABCDEFG2' });
  await assert.rejects(invoke('lobbies'));
  approved = true;
  assert.deepEqual(await invoke('viewer'), { enabled: true, account_id: 'a' });
  await assert.rejects(run({ userId: 9 }, { command: 'lobbies', user: 42 }));
  assert.deepEqual(await invoke('lobbies'), { games: [] });
  await invoke('disconnect');
  await assert.rejects(invoke('lobbies'));
  await invoke('connect');
  await invoke('viewer');
  revoked = true;
  await assert.rejects(invoke('lobbies'));
  assert.deepEqual(await invoke('viewer'), { enabled: true });
});
