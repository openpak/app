const feeds = new Set([
  'fresh',
  'popular',
  'thread',
  'profile',
  'post',
  'reply',
  'delete',
  'report',
  'yeah',
  'unyeah',
  'react',
  'unreact',
]);

function route(command, data) {
  const { action, channel, post, body, nonce, capacity, game, page, reason, emoji, spoiler, peer } =
    data;
  switch (command) {
    case 'friends':
      return ['/me/friends'];
    case 'player':
      if (typeof peer === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(peer))
        return ['/me/community/players/' + peer];
      break;
    case 'calendar':
      return ['/me/community/calendar', {}];
    case 'lobbies':
      return ['/me/community/lobbies', {}];
    case 'community':
      if (action === 'lobbies') return ['/me/community', { action }];
      if (typeof channel !== 'string' || !/^[a-z0-9-]{1,64}$/.test(channel)) break;
      if (action === 'host_lobby')
        return ['/me/community', { action, channel, body, nonce, capacity }];
      if (
        (action === 'join' || action === 'leave') &&
        /^[1-9]\d*$/.test(String(post)) &&
        Number.isSafeInteger(Number(post))
      )
        return ['/me/community', { action, channel, post: Number(post) }];
      break;
    case 'verse':
      if (feeds.has(action) && Number.isSafeInteger(game) && game > 0)
        return ['/me/community/verse', { action, game, post, body, page, reason, emoji, spoiler }];
  }
  throw Error('Unknown OpenPak action');
}

export function createAction(resolveSession) {
  return async ({ userId }, { command, data = {} }) => {
    if (!Number.isSafeInteger(userId) || userId < 1) throw Error('Sign in to Sharkord');
    let session;
    try {
      session = await resolveSession(userId);
    } catch {
      throw Error('OpenPak account connection unavailable');
    }
    if (command === 'viewer') return { account_id: session?.accountId || null };
    if (!session?.accountId && !session?.authenticated) throw Error('OpenPak account connection required');
    const [path, payload] = route(command, data);
    try {
      return await session.request(path, payload);
    } catch {
      throw Error('OpenPak request failed');
    }
  };
}
