import { Database } from 'bun:sqlite';
import { createBridge } from './sessions.mjs';

let identityDB;

export function onLoad(ctx) {
  let resolveSubject;
  if (process.env.COMMUNITY_SHARKORD_AUTO === '1') {
    // The public profile SDK intentionally omits OIDC metadata. Read only
    // the authenticated caller's binding from the local Sharkord 0.0.34 DB.
    identityDB = new Database(process.env.COMMUNITY_SHARKORD_DB, {
      readonly: true,
      create: false,
    });
    const binding = identityDB.query(
      "SELECT oidc_sub FROM users WHERE id = ? AND banned = 0 AND oidc_issuer = 'https://openpak.org/sharkord'",
    );
    resolveSubject = (id) => binding.get(id)?.oidc_sub;
  }
  ctx.actions.register({
    name: 'community',
    executes: createBridge({
      origin: process.env.COMMUNITY_SHARKORD_ORIGIN,
      key: process.env.COMMUNITY_SHARKORD_KEY,
      resolveSubject,
    }),
  });
  ctx.ui.enable();
}

export function onUnload() {
  identityDB?.close();
  identityDB = undefined;
}
