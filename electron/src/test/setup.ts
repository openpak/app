import '@testing-library/jest-dom/vitest';
import { beforeEach, afterEach, vi } from 'vitest';
import { configure } from '@testing-library/react';

// Route imports and the first render can exceed one second on shared runners.
configure({ asyncUtilTimeout: 3000 });

if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.scrollTo) {
  HTMLElement.prototype.scrollTo = function () {};
}

// Community tests exercise the opt-out layout. Companion tests also cover the build default.
beforeEach(() => { vi.stubEnv('VITE_COMPANION_DEFAULT', 'false'); });
afterEach(() => { vi.unstubAllEnvs(); });
