import { createAction } from './actions.mjs';
import { resolveSession } from './sessions.js';

export function onLoad(ctx) {
  ctx.actions.register({ name: 'community', executes: createAction(resolveSession) });
  ctx.ui.enable();
}

export function onUnload() {}
