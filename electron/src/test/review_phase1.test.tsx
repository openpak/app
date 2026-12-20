import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DemoOpenPakClient } from '../api/mock';
import { LiveSocket, type LiveEvent } from '../api/live';
import { MediaPicker } from '../components/MediaPicker';
import { FormattedText } from '../components/RichMessage';
import { AppProvider, useApp } from '../state/AppContext';
import { ChannelView } from '../views/ChannelView';
import { applyShopTheme, sanitizeCssColor } from '../styles/shopTheme';
import { platformBridge } from '../platform/bridge';
import { isAllowedDownloadUrl, isNewerVersion } from '../../electron/updater_utils';

describe('MediaPicker tab switching', () => {
  it('switches to GIFs and Stickers tabs on real mousedown+click without dismissing the popover', async () => {
    const demo = new DemoOpenPakClient();
    const onClose = vi.fn();

    render(
      <AppProvider clientOverride={demo}>
        <div className="msg-picker-anchor">
          <MediaPicker
            onSelectEmoji={vi.fn()}
            onSelectSticker={vi.fn()}
            onSelectGif={vi.fn()}
            onClose={onClose}
          />
        </div>
      </AppProvider>,
    );

    const gifsTab = await screen.findByRole('tab', { name: /GIFs/i });
    fireEvent.mouseDown(gifsTab);
    fireEvent.click(gifsTab);
    expect(gifsTab).toHaveAttribute('aria-selected', 'true');
    expect(onClose).not.toHaveBeenCalled();

    const stickersTab = screen.getByRole('tab', { name: /Stickers/i });
    fireEvent.mouseDown(stickersTab);
    fireEvent.click(stickersTab);
    expect(stickersTab).toHaveAttribute('aria-selected', 'true');
    expect(onClose).not.toHaveBeenCalled();

    // Outside click still dismisses the popover
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('LiveSocket stale handler guard (B1)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('ignores onclose and onmessage from superseded sockets', () => {
    vi.useFakeTimers();
    const instances: FakeWs[] = [];
    class FakeWs {
      static OPEN = 1;
      onopen: (() => void) | null = null;
      onmessage: ((ev: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      close = vi.fn();
      constructor(public url: string, public protocols?: string[]) {
        instances.push(this);
      }
    }
    vi.stubGlobal('WebSocket', FakeWs);

    const events: LiveEvent[] = [];
    const states: boolean[] = [];
    const sock = new LiveSocket();
    sock.subscribe((ev) => events.push(ev));
    sock.onState((s) => states.push(s));

    sock.start('wss://openpak.org/api/v1/me/live', 'tok-1');
    const ws1 = instances[0];
    const staleClose = ws1.onclose;
    const staleMsg = ws1.onmessage;

    // Restart creates ws2; stale callbacks captured from ws1 must be ignored.
    sock.start('wss://openpak.org/api/v1/me/live', 'tok-2');
    const ws2 = instances[1];
    ws2.onopen?.();
    expect(sock.connected).toBe(true);

    staleClose?.();
    staleMsg?.({ data: 'dm' });
    expect(sock.connected).toBe(true);
    expect(events).toEqual([]);

    ws2.onmessage?.({ data: 'dm' });
    expect(events).toEqual([{ kind: 'dm' }]);

    vi.advanceTimersByTime(60_000);
    expect(instances).toHaveLength(2);
    sock.stop();
    expect(ws2.close).toHaveBeenCalledTimes(1);
    expect(states).toContain(true);
  });
});

describe('Offline sign-out & eager subscribeLive (B2, B3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clears token and account state even when logout rejects offline', async () => {
    const demo = new DemoOpenPakClient();
    const clearSpy = vi.spyOn(platformBridge, 'clearToken').mockResolvedValue();
    vi.spyOn(demo, 'logout').mockRejectedValue(new Error('network offline'));

    function Probe() {
      const { account, signOut, subscribeLive } = useApp();
      // Eager subscribeLive must return an unsubscribe function (never throw/no-op when socket isn't ready)
      const unsub = subscribeLive(() => {});
      unsub();
      return (
        <div>
          <span data-testid="acct">{account ? account.handle : 'signed-out'}</span>
          <button type="button" onClick={() => void signOut()}>
            Sign out probe
          </button>
        </div>
      );
    }

    render(
      <AppProvider clientOverride={demo}>
        <Probe />
      </AppProvider>,
    );

    expect(await screen.findByTestId('acct')).not.toHaveTextContent('signed-out');
    fireEvent.click(screen.getByRole('button', { name: 'Sign out probe' }));
    await waitFor(() => {
      expect(screen.getByTestId('acct')).toHaveTextContent('signed-out');
    });
    expect(clearSpy).toHaveBeenCalled();
  });
});

describe('ChannelView preserves earlier history on background refresh (B4)', () => {
  it('keeps older loaded posts when a live background refresh returns only the latest page', async () => {
    const demo = new DemoOpenPakClient();
    const olderPost = { id: 10, author: 'acc-1', handle: 'nora', body: 'Older history post', created: '2026-12-01T10:00:00Z' };
    const latestPost = { id: 50, author: 'acc-2', handle: 'marta', body: 'Latest live post', created: '2026-12-18T10:00:00Z' };
    let callIdx = 0;

    vi.spyOn(demo, 'community').mockImplementation(async (cmd: Record<string, unknown>) => {
      if (cmd.action === 'list' && cmd.channel === 'general') {
        callIdx += 1;
        if (cmd.before) {
          return { channels: [], posts: [olderPost], older: 0 } as any;
        }
        return {
          channels: [{ name: 'general', category: 'community', history: true, write: true }],
          posts: [latestPost],
          older: 50,
        } as any;
      }
      return { channels: [], posts: [] } as any;
    });

    render(
      <AppProvider clientOverride={demo}>
        <ChannelView channelName="general" />
      </AppProvider>,
    );

    expect(await screen.findByText('Latest live post')).toBeInTheDocument();
    const loadEarlier = await screen.findByRole('button', { name: /Load earlier/i });
    fireEvent.click(loadEarlier);
    expect(await screen.findByText('Older history post')).toBeInTheDocument();

    // Background refresh returns only latestPost; olderPost must remain visible.
    window.dispatchEvent(new CustomEvent('openpak-refresh', { detail: { kind: 'channel' } }));
    await waitFor(() => expect(callIdx).toBeGreaterThanOrEqual(2));
    expect(screen.getByText('Older history post')).toBeInTheDocument();
    expect(screen.getByText('Latest live post')).toBeInTheDocument();
  });
});

describe('Updater helpers (B7, S1b)', () => {
  it('rejects unparseable versions and downgrades', () => {
    expect(isNewerVersion('0.42.0', '0.41.0')).toBe(true);
    expect(isNewerVersion('0.41.0', '0.41.0')).toBe(false);
    expect(isNewerVersion('0.40.9', '0.41.0')).toBe(false);
    expect(isNewerVersion('not-a-semver', '0.41.0')).toBe(false);
    expect(isNewerVersion('0.42.0', 'invalid')).toBe(false);
  });

  it('allows only exact GitHub release hosts over HTTPS', () => {
    expect(isAllowedDownloadUrl('https://github.com/openpak/app/releases/download/v0.42.0/app.AppImage')).toBe(true);
    expect(isAllowedDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset/1')).toBe(true);
    expect(isAllowedDownloadUrl('https://release-assets.githubusercontent.com/asset')).toBe(true);
    expect(isAllowedDownloadUrl('https://evil.githubusercontent.com/asset')).toBe(false);
    expect(isAllowedDownloadUrl('http://github.com/openpak/app/releases/download/v0.42.0/app.AppImage')).toBe(false);
  });
});

describe('Shop theme sanitization (S11)', () => {
  afterEach(() => {
    applyShopTheme(null, 'dark');
  });

  it('applies valid colors and drops injection payloads', () => {
    expect(sanitizeCssColor('#12abef')).toBe('#12abef');
    expect(sanitizeCssColor('rgba(10, 20, 30, 0.5)')).toBe('rgba(10, 20, 30, 0.5)');
    expect(sanitizeCssColor('red; background-image: url(https://evil.tld)')).toBeUndefined();
    expect(sanitizeCssColor('expression(alert(1))')).toBeUndefined();

    applyShopTheme(
      {
        id: 't1',
        name: 'Test',
        dark: {
          paper: '#111214',
          accent: 'url(https://evil.tld/x.png);',
        },
        light: {},
      },
      'dark',
    );
    expect(document.documentElement.style.getPropertyValue('--bg-sidebar')).toBe('#111214');
    expect(document.documentElement.style.getPropertyValue('--teal')).toBe('');
  });
});

describe('Spoofed markdown link disclosure (S10)', () => {
  it('appends the real target hostname when label mimics a different domain', () => {
    render(<FormattedText text="Visit [https://openpak.org](https://evil.tld/phish) now" />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', 'https://evil.tld/phish');
    expect(link).toHaveAttribute('title', 'https://evil.tld/phish');
    expect(link.textContent).toContain('(evil.tld)');
  });
});

describe('Composer auto-focus on channel open', () => {
  it('auto-focuses the channel composer when opening and switching writable channels', async () => {
    const demo = new DemoOpenPakClient();
    const { within } = await import('@testing-library/react');
    const { default: App } = await import('../App');

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });

    fireEvent.click(await within(nav).findByText('general'));
    const generalBox = await screen.findByPlaceholderText(/Message #general/i);
    await waitFor(() => {
      expect(generalBox).toHaveFocus();
    });

    fireEvent.click(await within(nav).findByText('Nintendo Switch'));
    const switchBox = await screen.findByPlaceholderText(/Message #switch/i);
    await waitFor(() => {
      expect(switchBox).toHaveFocus();
    });
  });
});
