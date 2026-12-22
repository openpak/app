import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FormattedText } from '../components/RichMessage';
import { OpenPakClient } from '../api/client';
import { applyShopTheme } from '../styles/shopTheme';
import { cloneValue, createTimeoutSignal, mixHexColors } from '../utils/compat';

async function readSrc(rel: string): Promise<string> {
  const fsMod = 'node:' + 'fs';
  const fs = (await import(/* @vite-ignore */ fsMod)) as {
    readFileSync: (path: URL, encoding: string) => string;
  };
  return fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
}

const clientSources = import.meta.glob<string>(
  ['../**/*.{ts,tsx,js,jsx,mjs}', '!../test/**'],
  { query: '?raw', import: 'default', eager: true },
);

describe('iOS 15.8.8 / WebKit 15.6 compatibility', () => {
  it('renders italic markdown identically without regex lookbehinds', () => {
    const { container } = render(
      <FormattedText text="Try *a*, *two words*, **bold**, * not italic *, *trailing *, and 2 * 3 * 4." />,
    );
    const italics = Array.from(container.querySelectorAll('em')).map((el) => el.textContent);
    expect(italics).toEqual(['a', 'two words']);
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(container.textContent).toContain('* not italic *');
    expect(container.textContent).toContain('*trailing *');
    expect(container.textContent).toContain('2 * 3 * 4');
  });

  it('creates an aborting timeout signal without AbortSignal.timeout', () => {
    vi.useFakeTimers();
    const origTimeout = (AbortSignal as unknown as { timeout?: unknown }).timeout;
    try {
      (AbortSignal as unknown as { timeout?: unknown }).timeout = undefined;
      const { signal, cleanup } = createTimeoutSignal(150);
      expect(signal.aborted).toBe(false);
      vi.advanceTimersByTime(149);
      expect(signal.aborted).toBe(false);
      vi.advanceTimersByTime(1);
      expect(signal.aborted).toBe(true);
      cleanup();

      const second = createTimeoutSignal(150);
      second.cleanup();
      vi.advanceTimersByTime(500);
      expect(second.signal.aborted).toBe(false);
    } finally {
      (AbortSignal as unknown as { timeout?: unknown }).timeout = origTimeout;
      vi.useRealTimers();
    }
  });

  it('fetches network status when AbortSignal.timeout is absent', async () => {
    const origTimeout = (AbortSignal as unknown as { timeout?: unknown }).timeout;
    const origFetch = globalThis.fetch;
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', services: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    try {
      (AbortSignal as unknown as { timeout?: unknown }).timeout = undefined;
      globalThis.fetch = fetchMock as unknown as typeof fetch;
      const client = new OpenPakClient({ baseUrl: 'https://openpak.org' });
      const data = await client.getNetworkStatus();
      expect(data).toEqual({ status: 'ok', services: [] });
      expect(fetchMock).toHaveBeenCalledWith(
        'https://status.openpak.org/api/status',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    } finally {
      (AbortSignal as unknown as { timeout?: unknown }).timeout = origTimeout;
      globalThis.fetch = origFetch;
    }
  });

  it('clones plain objects when structuredClone is unavailable', () => {
    const origClone = globalThis.structuredClone;
    try {
      (globalThis as unknown as { structuredClone?: unknown }).structuredClone = undefined;
      const src = { nested: { enabled: true, limit: 45 } };
      const copy = cloneValue(src);
      expect(copy).toEqual(src);
      copy.nested.limit = 90;
      expect(src.nested.limit).toBe(45);
    } finally {
      globalThis.structuredClone = origClone;
    }
  });

  it('computes plain hex --bg-hover values for hex shop themes instead of color-mix()', () => {
    expect(mixHexColors('#101010', '#ffffff', 0.84)).toBe('#363636');
    applyShopTheme(
      {
        id: 'test-theme',
        name: 'Test Theme',
        dark: { paper: '#0c0d10', raised: '#181a20', ink: '#f2f4f8', accent: '#14b8a6' },
        light: {},
      },
      'dark',
    );
    const hover = document.documentElement.style.getPropertyValue('--bg-hover').trim();
    expect(hover).toMatch(/^#[0-9a-f]{6}$/i);
    expect(hover).not.toContain('color-mix');
    applyShopTheme(null, 'dark');
  });

  it('keeps client source free of regex lookbehinds and AbortSignal.timeout/any', () => {
    const files = Object.entries(clientSources);
    expect(files.length).toBeGreaterThan(20);
    const bad: string[] = [];
    for (const [file, raw] of files) {
      const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      if (/\(\?<[=!]/.test(code)) bad.push(`${file}: regex lookbehind`);
      if (/\bAbortSignal\.(timeout|any)\b/.test(code)) bad.push(`${file}: AbortSignal.timeout/any`);
    }
    expect(bad).toEqual([]);
  });

  it('ships Preferences layout and iOS 15 scroll rules in eager core CSS instead of lazy views', async () => {
    const appCss = await readSrc('../styles/app.css');
    const mobileCss = await readSrc('../styles/mobile.css');
    const staffVoiceCss = await readSrc('../views/staff_voice.css');
    const preferencesModalSource = await readSrc('../components/PreferencesModal.tsx');

    // Regression for iOS 15.8.8 Preferences modal unable to scroll when opened
    // before lazy views (Voice/Staff/Support) loaded staff_voice.css.
    expect(appCss).toMatch(/\.prefs-layout\s*\{[^}]*display:\s*flex[^}]*flex:\s*1[^}]*min-height:\s*0/s);
    expect(appCss).toMatch(/\.prefs-pane-stack\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column/s);
    expect(appCss).toMatch(/\.modal-body\s*\{[^}]*overflow-y:\s*auto[^}]*-webkit-overflow-scrolling:\s*touch/s);
    expect(appCss).toMatch(/\.modal-head\s*\{[^}]*flex-shrink:\s*0/s);
    expect(staffVoiceCss).not.toMatch(/\.prefs-layout\b/);
    expect(staffVoiceCss).not.toMatch(/\.prefs-nav\b/);

    // Mobile full-screen dialogs size against the fixed backdrop (100%) instead of 100dvh.
    expect(mobileCss).toMatch(/\.modal-dialog\.is-wide\s*\{[^}]*height:\s*100%\s*!important/s);
    expect(mobileCss).not.toMatch(/\.modal-dialog\.is-wide\s*\{[^}]*100dvh/s);

    // PreferencesModal keeps .modal-body as a block scroll container wrapping .prefs-pane-stack.
    expect(preferencesModalSource).toContain('<div className="prefs-pane-stack">');
    expect(preferencesModalSource).not.toMatch(/className="modal-body"\s+style=\{\{\s*display:\s*'flex'/);
  });
});
