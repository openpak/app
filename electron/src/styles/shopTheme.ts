import type { ShopThemeTokens } from '../api/types';

const MANAGED_VARS = [
  '--bg-base',
  '--bg-sidebar',
  '--bg-panel',
  '--bg-surface',
  '--bg-raised',
  '--bg-hover',
  '--bg-active',
  '--bg-input',
  '--border-subtle',
  '--border-default',
  '--border-strong',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--text-faint',
  '--teal',
  '--teal-strong',
  '--teal-soft',
  '--teal-border',
  '--teal-on',
  '--status-online',
  '--danger',
  '--danger-soft',
  '--warn',
  '--warn-soft',
] as const;

export function applyShopTheme(theme: ShopThemeTokens | null, mode: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!theme) {
    for (const v of MANAGED_VARS) {
      root.style.removeProperty(v);
    }
    root.removeAttribute('data-shop-theme');
    return;
  }

  const p = mode === 'light' ? theme.light : theme.dark;
  if (!p || Object.keys(p).length === 0) {
    for (const v of MANAGED_VARS) {
      root.style.removeProperty(v);
    }
    root.removeAttribute('data-shop-theme');
    return;
  }

  const set = (name: (typeof MANAGED_VARS)[number], val?: string) => {
    if (val && typeof val === 'string') {
      root.style.setProperty(name, val);
    } else {
      root.style.removeProperty(name);
    }
  };

  // Surface hierarchy mapped from OpenPak's validated theme palette
  set('--bg-base', p['sunk'] || p['paper']);
  set('--bg-sidebar', p['paper']);
  set('--bg-panel', p['paper-2'] || p['paper']);
  set('--bg-surface', p['raised'] || p['paper-2']);
  set('--bg-raised', p['raised']);
  set('--bg-hover', p['raised'] ? `color-mix(in srgb, ${p['raised']} 84%, ${p['ink'] || '#fff'} 16%)` : undefined);
  set('--bg-active', p['accent-weak'] || p['raised']);
  set('--bg-input', p['sunk']);

  // Borders
  set('--border-subtle', p['line']);
  set('--border-default', p['line-2'] || p['line']);
  set('--border-strong', p['faint'] || p['line-2']);

  // Typography
  set('--text-primary', p['ink']);
  set('--text-secondary', p['ink-2'] || p['ink']);
  set('--text-muted', p['muted']);
  set('--text-faint', p['faint'] || p['muted']);

  // Brand / accent
  set('--teal', p['accent']);
  set('--teal-strong', p['accent-2'] || p['accent']);
  set('--teal-soft', p['accent-weak']);
  set('--teal-border', p['accent-line']);
  set('--teal-on', p['on-accent']);

  // Semantic states
  set('--status-online', p['ok']);
  set('--danger', p['bad']);
  set('--danger-soft', p['bad-weak']);
  set('--warn', p['warn']);
  set('--warn-soft', p['warn-weak']);

  root.setAttribute('data-shop-theme', theme.id);
}
