import { platformBridge } from './bridge';

// The explicit switch also exercises the native layout in browser fixtures.
export const mobileCompanion = () =>
  import.meta.env.VITE_COMPANION_ONLY === 'true' || platformBridge.isMobile();
