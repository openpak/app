import test from 'node:test';
import assert from 'node:assert/strict';
import { createAction } from './actions.mjs';
import { catalogue } from './catalogue.mjs';

test('only allow public game fields and community links', () => {
  const game = {
    id: 1011,
    kind: 'title',
    name: 'Mario Kart 8',
    console: 'Wii U',
    art_url: '/static/art/titles/wii-u-mario-kart-8.jpg?v=1c70a439a9',
    verse_url: 'https://verse.openpak.org/communities/15978639002408142580',
  };
  const { items } = catalogue({
    items: [
      { ...game, notes: 'omit', votes: 10 },
      {
        ...game,
        id: 2,
        art_url: '//other.invalid/image',
        verse_url: 'https://other.invalid/communities/12',
      },
    ],
  });
  assert.deepEqual(items[0], game);
  assert.equal(items[1].art_url, '');
  assert.equal(items[1].verse_url, '');
});

test('resolve each action from the invoking session, including after revocation', async () => {
  let linked = true;
  const run = createAction(async (id) =>
    id === 3 && linked ? { accountId: 'racer', request: (...args) => args } : null,
  );
  const viewer = { userId: 3 };
  assert.deepEqual(await run(viewer, { command: 'viewer' }), { account_id: 'racer' });
  assert.deepEqual(
    await run(viewer, {
      command: 'community',
      data: { action: 'join', post: '123', channel: 'wii-u', account_id: 'other' },
    }),
    ['/me/community', { action: 'join', channel: 'wii-u', post: 123 }],
  );
  await assert.rejects(run({ userId: 4 }, { command: 'lobbies', userId: 3 }));
  linked = false;
  await assert.rejects(run(viewer, { command: 'lobbies' }));
});

test('reject unsupported operations and prevent upstream detail leaks', async () => {
  const run = createAction(async () => ({
    accountId: 'racer',
    request: () => {
      throw Error('internal detail');
    },
  }));
  const viewer = { userId: 4 };
  for (const [command, data] of [
    ['community', { action: 'remove' }],
    ['community', { action: 'join', channel: 'wii-u', post: 'invalid' }],
    ['verse', { action: 'post', channel: 'staff' }],
    ['player', { peer: '../other' }],
    ['staff', {}],
  ]) {
    await assert.rejects(run(viewer, { command, data }), /Unknown OpenPak action/);
  }
  await assert.rejects(run(viewer, { command: 'lobbies' }), { message: 'OpenPak request failed' });
});

test('calendar is a scoped read and never forwards injected actions', async () => {
  const run = createAction(async (id) =>
    id === 8
      ? {
          accountId: 'player',
          request: (path, body) => ({ path, body }),
        }
      : null,
  );
  const payload = { command: 'calendar', data: { action: 'send', channel: 'staff' } };
  await assert.rejects(run({ userId: 7 }, payload));
  assert.deepEqual(await run({ userId: 8 }, payload), { path: '/me/community/calendar', body: {} });
});
