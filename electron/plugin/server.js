import { createBridge } from './sessions.mjs';

export function onLoad(ctx) {
  ctx.actions.register({
    name: 'community',
    executes: createBridge({
      origin: process.env.COMMUNITY_SHARKORD_ORIGIN,
      key: process.env.COMMUNITY_SHARKORD_KEY,
    }),
  });
  ctx.ui.enable();
}

export function onUnload() {}
