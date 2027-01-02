import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';

async function readSrc(rel: string): Promise<string> {
  const fsMod = 'node:' + 'fs';
  const fs = (await import(/* @vite-ignore */ fsMod)) as {
    readFileSync: (path: URL, encoding: string) => string;
  };
  return fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
}

const originalMatchMedia = window.matchMedia;
const originalWidth = window.innerWidth;

function mockDevice({ touch, width }: { touch: boolean; width: number }) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  window.matchMedia = vi.fn((query: string) => ({
    matches: touch && /(hover: none)|(pointer: coarse)/.test(query),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
  vi.useRealTimers();
});

describe('Phone layout (Discord-style)', () => {
  it('starts on the channel list with Home, Messages, Notifications and You tabs', async () => {
    mockDevice({ touch: true, width: 390 });
    const { container } = render(<App clientOverride={new DemoOpenPakClient()} />);
    const tabs = await screen.findByRole('navigation', { name: 'Primary mobile navigation' });
    for (const label of ['Home', 'Messages', 'Notifications', 'You']) {
      expect(within(tabs).getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }
    await waitFor(() => expect(container.querySelector('.app-root')).toHaveClass('m-mode-home'));
    expect(screen.getByRole('navigation', { name: 'Servers' })).toBeInTheDocument();
  });

  it('opens a channel full screen; the top bar menu button returns to the list', async () => {
    mockDevice({ touch: true, width: 390 });
    const { container } = render(<App clientOverride={new DemoOpenPakClient()} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(await within(nav).findByText('general'));
    await waitFor(() => expect(container.querySelector('.app-root')).toHaveClass('m-mode-detail'));
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    await waitFor(() => expect(container.querySelector('.app-root')).toHaveClass('m-mode-home'));
  });

  it('shows the You screen with profile actions', async () => {
    mockDevice({ touch: true, width: 390 });
    render(<App clientOverride={new DemoOpenPakClient()} />);
    const tabs = await screen.findByRole('navigation', { name: 'Primary mobile navigation' });
    fireEvent.click(within(tabs).getByRole('button', { name: /You/ }));
    const you = await screen.findByRole('region', { name: 'You' });
    expect(within(you).getByRole('button', { name: /Edit Profile/ })).toBeInTheDocument();
    expect(within(you).getByText('Sign out')).toBeInTheDocument();
    // The top bar stays: menu and members are reachable from You too.
    expect(screen.getByRole('button', { name: 'Open navigation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show members' })).toBeInTheDocument();
  });

  it('long-pressing a message opens the action sheet', async () => {
    mockDevice({ touch: true, width: 390 });
    render(<App clientOverride={new DemoOpenPakClient()} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(await within(nav).findByText('general'));
    const body = await screen.findByText(/Earlier chat archive snapshot/);
    vi.useFakeTimers();
    fireEvent.touchStart(body, { touches: [{ clientX: 40, clientY: 40 }] });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    vi.useRealTimers();
    const sheet = await screen.findByRole('dialog', { name: 'Message actions' });
    expect(sheet.querySelectorAll('ion-item, button').length).toBeGreaterThan(2);
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Message actions' })).not.toBeInTheDocument());
  });

  it('leaves desktop alone: no phone tabs, no long-press sheet', async () => {
    mockDevice({ touch: false, width: 1440 });
    const { container } = render(<App clientOverride={new DemoOpenPakClient()} />);
    await screen.findByRole('complementary', { name: 'Primary navigation' });
    expect(container.querySelector('.app-root')).not.toHaveClass('is-phone');
    expect(screen.queryByRole('navigation', { name: 'Primary mobile navigation' })).not.toBeInTheDocument();
  });

  it('keeps message actions out of flex flow on touch screens so message text never wraps per character', async () => {
    const messagingCss = await readSrc('../views/messaging.css');
    const blocks = [...messagingCss.matchAll(/\.msg-actions\s*\{([^}]*)\}/g)].map((m) => m[1]);
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) {
      expect(block).not.toMatch(/position\s*:\s*static/);
      expect(block).not.toMatch(/display\s*:\s*inline-flex/);
    }
  });
});

describe('Events', () => {
  it('lists events, opens an event page and the live Splatfest page', async () => {
    render(<App clientOverride={new DemoOpenPakClient()} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(within(nav).getByText('Events'));

    // Featured Splatfest card with the teams, then the upcoming calendar events.
    const feature = await screen.findByRole('button', { name: /Splatfest.*Snow.*Fire/s });
    const cup = await screen.findByRole('button', { name: /OpenKart Weekend Cup #48/ });

    fireEvent.click(cup);
    expect(await screen.findByText('Room code')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Remind me|Reminder on/ })).toBeInTheDocument();

    fireEvent.click(within(nav).getByText('Events'));
    fireEvent.click(await screen.findByRole('button', { name: /Splatfest.*Snow.*Fire/s }));
    expect(await screen.findByText('Team votes')).toBeInTheDocument();
    expect(screen.getByText('Urchin Underpass')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Splatoon 3/ }));
    expect(await screen.findByText('Timeline')).toBeInTheDocument();
    expect(screen.getByText('Team Charlie')).toBeInTheDocument();
    expect(feature).toBeTruthy();
  });
});
