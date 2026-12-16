import { createAction } from './actions.mjs';

// A single trusted server instance owns its grants. Neither service keys nor
// device secrets are included in responses returned to the plugin UI.
export function createBridge({ origin, key, resolveSubject, fetcher = fetch }) {
  const devices = new Map();
  const pending = new Map();
  const configured = Boolean(origin && key?.length >= 32);
  let endpoint;
  if (configured) {
    const url = new URL(origin);
    if (
      url.href !== url.origin + '/' ||
      !(
        url.protocol === 'https:' ||
        url.origin === 'http://openpak-website:20010' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      )
    )
      throw Error('Invalid OpenPak server origin');
    endpoint = new URL('/internal/community/sharkord', url);
  }
  async function send(user, path, payload, device, subject) {
    const res = await fetcher(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ user, path, payload, device, subject }),
    });
    if (res.status === 401 && device && devices.get(user)?.device === device) {
      devices.delete(user);
      if (path === 'viewer' || path === 'disconnect') return {};
    }
    if (!res.ok) throw Error('OpenPak unavailable');
    return res.json();
  }
  async function execute({ userId: user }, args) {
    if (!Number.isSafeInteger(user) || user < 1) throw Error('Sign in to Sharkord');
    const { command } = args;
    if (!configured) {
      if (command === 'viewer') return { account_id: null, enabled: false };
      throw Error('OpenPak connection is disabled');
    }
    if (resolveSubject) {
      // The SDK supplies userId from its authenticated request context. No
      // payload field, display name or old approval code can select a user.
      if (command === 'connect' || command === 'disconnect') throw Error('Use Sharkord sign-in');
      const sub = resolveSubject(user);
      if (typeof sub !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(sub)) throw Error('Invalid identity');
      const request = (path, payload) => send(user, path, payload, undefined, sub);
      if (command === 'viewer') {
        const { account_id } = await request('viewer');
        if (!account_id) throw Error('Account unavailable');
        return { account_id, enabled: false };
      }
      return createAction(async () => ({ request, authenticated: true }))({ userId: user }, args);
    }
    let link = devices.get(user);
    if (link && Date.now() > link.until) {
      devices.delete(user);
      link = null;
    }
    if (command === 'connect' && !link) {
      if (!pending.has(user)) {
        pending.set(
          user,
          send(user, 'start')
            .then(({ device, code }) => {
              if (typeof device !== 'string' || !device || !/^[A-Z2-7]{8}$/.test(code))
                throw Error('Missing approval code');
              devices.set(user, { device, until: Date.now() + 5 * 60000 });
              return { enabled: true, code };
            })
            .finally(() => pending.delete(user)),
        );
      }
      return pending.get(user);
    }
    if (command === 'disconnect') {
      if (link) await send(user, 'disconnect', undefined, link.device);
      devices.delete(user);
      return { enabled: true };
    }
    if (!link) {
      if (command === 'viewer') return { enabled: true };
      throw Error('OpenPak account connection required');
    }
    const request = (path, payload) => send(user, path, payload, link.device);
    if (link.approved && command !== 'viewer' && command !== 'connect') {
      return createAction(async () => ({ accountId: link.accountId, request }))(
        { userId: user },
        args,
      );
    }
    const { account_id, code } = await request('viewer');
    if (!account_id) {
      if (command === 'viewer' || command === 'connect') return { enabled: true, code };
      throw Error('Approval required');
    }
    if (!link.approved) {
      link.approved = true;
      link.accountId = account_id;
      link.until = Date.now() + 8 * 3600000;
    }
    if (command === 'viewer' || command === 'connect') return { enabled: true, account_id };
    return createAction(async () => ({ accountId: account_id, request }))({ userId: user }, args);
  }
  return async (ctx, args) => {
    try {
      return await execute(ctx, args);
    } catch {
      throw Error('OpenPak request unavailable. Please try again.');
    }
  };
}
