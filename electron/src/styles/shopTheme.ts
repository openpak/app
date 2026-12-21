import type { ShopThemeTokens } from '../api/types';
import { mixHexColors } from '../utils/compat';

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

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNC_COLOR_RE = /^(?:rgb|rgba|hsl|hsla|oklch|oklab)\([0-9a-zA-Z.,%\s/+\-]+\)$/;

export function sanitizeCssColor(val?: string): string | undefined {
  if (!val || typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 96) return undefined;
  if (/[;{}<>\\]|url\(|expression\(|var\(/i.test(trimmed)) return undefined;
  if (HEX_COLOR_RE.test(trimmed) || FUNC_COLOR_RE.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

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

  const safeColor = (key: string): string | undefined => sanitizeCssColor(p[key]);

  const set = (name: (typeof MANAGED_VARS)[number], val?: string) => {
    if (val && typeof val === 'string') {
      root.style.setProperty(name, val);
    } else {
      root.style.removeProperty(name);
    }
  };

  const raised = safeColor('raised');
  const ink = safeColor('ink');

  // Surface hierarchy mapped from OpenPak's validated theme palette
  set('--bg-base', safeColor('sunk') || safeColor('paper'));
  set('--bg-sidebar', safeColor('paper'));
  set('--bg-panel', safeColor('paper-2') || safeColor('paper'));
  set('--bg-surface', raised || safeColor('paper-2'));
  set('--bg-raised', raised);
  set(
    '--bg-hover',
    raised
      ? mixHexColors(raised, ink || '#ffffff', 0.84) || `color-mix(in srgb, ${raised} 84%, ${ink || '#fff'} 16%)`
      : undefined,
  );
  set('--bg-active', safeColor('accent-weak') || raised);
  set('--bg-input', safeColor('sunk'));

  // Borders
  set('--border-subtle', safeColor('line'));
  set('--border-default', safeColor('line-2') || safeColor('line'));
  set('--border-strong', safeColor('faint') || safeColor('line-2'));

  // Typography
  set('--text-primary', ink);
  set('--text-secondary', safeColor('ink-2') || ink);
  set('--text-muted', safeColor('muted'));
  set('--text-faint', safeColor('faint') || safeColor('muted'));

  // Brand / accent
  set('--teal', safeColor('accent'));
  set('--teal-strong', safeColor('accent-2') || safeColor('accent'));
  set('--teal-soft', safeColor('accent-weak'));
  set('--teal-border', safeColor('accent-line'));
  set('--teal-on', safeColor('on-accent'));

  // Semantic states
  set('--status-online', safeColor('ok'));
  set('--danger', safeColor('bad'));
  set('--danger-soft', safeColor('bad-weak'));
  set('--warn', p['warn']);
  set('--warn-soft', p['warn-weak']);

  root.setAttribute('data-shop-theme', theme.id);
}
