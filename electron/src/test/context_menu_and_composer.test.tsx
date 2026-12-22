import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { ContextMenuProvider } from '../components/ContextMenu';
import { useAutoResizeTextarea } from '../hooks/useAutoResizeTextarea';

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
});

afterEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
});

function AutoResizeFixture({ minHeight = 22, maxHeight = 92 }: { minHeight?: number; maxHeight?: number }) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const [val, setVal] = useState('');
  useAutoResizeTextarea(ref, val, { minHeight, maxHeight });
  return (
    <textarea
      ref={ref}
      aria-label="Composer fixture"
      value={val}
      onChange={(e) => setVal(e.target.value)}
    />
  );
}

describe('Context menu, auto-expanding composer, and moderation queue', () => {
  it('opens fallback context menus for inputs, links, and selections and supports keyboard nav + clamping', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 300, configurable: true });

    render(
      <ContextMenuProvider>
        <div>
          <input aria-label="Sample input" defaultValue="hello world" />
          <a href="https://openpak.org">OpenPak site</a>
        </div>
      </ContextMenuProvider>,
    );

    const input = screen.getByLabelText('Sample input') as HTMLInputElement;
    input.setSelectionRange(0, 5);
    fireEvent.contextMenu(input, { clientX: 390, clientY: 290 });

    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /Undo/i })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: /Cut/i })).toBeEnabled();
    expect(within(menu).getByRole('menuitem', { name: /Copy/i })).toBeEnabled();
    expect(within(menu).getByRole('menuitem', { name: /Paste/i })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: /Select all/i })).toBeInTheDocument();

    // Clamped inside viewport
    const left = Number.parseFloat(menu.style.left);
    const top = Number.parseFloat(menu.style.top);
    expect(left).toBeLessThanOrEqual(392);
    expect(top).toBeLessThanOrEqual(292);

    // Keyboard navigation and Escape close
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    // Link menu
    const link = screen.getByRole('link', { name: 'OpenPak site' });
    fireEvent.contextMenu(link, { clientX: 20, clientY: 20 });
    const linkMenu = await screen.findByRole('menu');
    expect(within(linkMenu).getByRole('menuitem', { name: /Open link/i })).toBeInTheDocument();
    expect(within(linkMenu).getByRole('menuitem', { name: /Copy link address/i })).toBeInTheDocument();

    // Outside click dismisses
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens domain-specific context menus on sidebar channels and members list', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const communityRegion = within(nav).getByRole('region', { name: 'Community channels' });
    const firstChannelBtn = within(communityRegion).getAllByRole('button').find((b) =>
      b.className.includes('app-nav-item'),
    )!;
    fireEvent.contextMenu(firstChannelBtn, { clientX: 80, clientY: 120 });

    const chMenu = await screen.findByRole('menu');
    expect(within(chMenu).getByRole('menuitem', { name: /Mute channel|Unmute channel/i })).toBeInTheDocument();
    expect(within(chMenu).getByRole('menuitem', { name: /Copy channel link/i })).toBeInTheDocument();

    // Close and right-click a member row
    fireEvent.keyDown(window, { key: 'Escape' });
    const membersPane = await screen.findByRole('complementary', { name: 'Members' });
    const firstMember = membersPane.querySelector('.app-member-row') as HTMLElement;
    expect(firstMember).toBeTruthy();
    fireEvent.contextMenu(firstMember, { clientX: 200, clientY: 100 });

    const memMenu = await screen.findByRole('menu');
    expect(within(memMenu).getByRole('menuitem', { name: /View profile/i })).toBeInTheDocument();
    expect(within(memMenu).getByRole('menuitem', { name: /Copy @/i })).toBeInTheDocument();
  });

  it('auto-resizes textarea up to maxHeight with scroll overflow and shrinks back on clear', () => {
    render(<AutoResizeFixture minHeight={22} maxHeight={92} />);
    const ta = screen.getByLabelText('Composer fixture') as HTMLTextAreaElement;

    let currentScrollHeight = 22;
    Object.defineProperty(ta, 'scrollHeight', {
      configurable: true,
      get: () => currentScrollHeight,
    });

    currentScrollHeight = 64;
    fireEvent.change(ta, { target: { value: 'line 1\nline 2\nline 3' } });
    expect(ta.style.height).toBe('64px');
    expect(ta.style.overflowY).toBe('hidden');

    currentScrollHeight = 160;
    fireEvent.change(ta, { target: { value: 'a\nb\nc\nd\ne\nf\ng' } });
    expect(ta.style.height).toBe('92px');
    expect(ta.style.overflowY).toBe('auto');

    currentScrollHeight = 22;
    fireEvent.change(ta, { target: { value: '' } });
    expect(ta.style.height).toBe('22px');
    expect(ta.style.overflowY).toBe('hidden');
  });

  it('legacy rollback: renders pending posts, report counts, appeal context, and syncs channel counts in Moderation Queue', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const demo = new DemoOpenPakClient();
    const origCommunity = demo.community.bind(demo);
    let queueCleared = false;

    vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
      const snap = await origCommunity(cmd);
      const baseChannels = snap.channels.map((c) => ({
        ...c,
        manage: c.manage,
        reports: 0,
        pending: 0,
        appeals: 0,
      }));
      const englishIdx = baseChannels.findIndex((c) => c.name === 'english');
      const englishCh = queueCleared
        ? { name: 'english', category: 'community', history: true, write: true, manage: true, reports: 0, pending: 0, appeals: 0 }
        : { name: 'english', category: 'community', history: true, write: true, manage: true, reports: 1, pending: 1, appeals: 1 };
      const mappedChannels =
        englishIdx >= 0
          ? baseChannels.map((c, idx) => (idx === englishIdx ? { ...c, ...englishCh } : c))
          : [...baseChannels, englishCh];
      if (cmd.action === 'queue' && cmd.channel === 'english') {
        if (queueCleared) {
          return { ...snap, channels: mappedChannels, posts: [], appeals: [] };
        }
        return {
          ...snap,
          channels: mappedChannels,
          posts: [
            {
              id: 65,
              channel: 'english',
              author: 'user-1',
              handle: 'alice',
              body: 'Awaiting Pakka message body',
              created: '2026-12-19T05:47:41Z',
              pending: true,
              reported: false,
            },
            {
              id: 66,
              channel: 'english',
              author: 'user-2',
              handle: 'bob',
              body: 'Reported message body',
              created: '2026-12-19T05:48:00Z',
              reported: true,
              report_count: 3,
              review: 'urgent',
            },
          ],
          appeals: [
            {
              id: 70,
              post: 70,
              author: 'user-3',
              category: 'spam',
              status: 'appealed',
              post_body: 'Original appealed post text',
              created: '2026-12-19T05:50:00Z',
              count: 2,
            },
          ],
        };
      }
      if (cmd.action === 'dismiss' && cmd.channel === 'english') {
        queueCleared = true;
      }
      return { ...snap, channels: mappedChannels };
    });

    vi.spyOn(demo, 'getPlayerCard').mockImplementation(async (id) => ({
      account_id: id,
      handle: id === 'user-3' ? 'carol' : id,
      relationship: 'none',
    }));

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const staffRegion = within(nav).getByRole('region', { name: 'Staff' });
    const modNavBtn = within(staffRegion).getByRole('button', { name: /Moderation/i });

    await waitFor(() => {
      expect(within(modNavBtn).getByText('3')).toBeInTheDocument();
    });

    fireEvent.click(modNavBtn);

    expect(await screen.findByText('Awaiting Pakka')).toBeInTheDocument();
    expect(screen.getByText('Awaiting Pakka message body')).toBeInTheDocument();
    expect(screen.getByText('Reported ×3')).toBeInTheDocument();
    expect(screen.getByText('Pakka: urgent')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Approve \/ Dismiss/i }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole('button', { name: /Open in #english/i }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole('button', { name: /Moderate author/i }).length).toBeGreaterThanOrEqual(2);
    expect(await screen.findByText('Original appealed post text')).toBeInTheDocument();
    expect(await screen.findByText('@carol')).toBeInTheDocument();
    expect(screen.getByText('Strike 2')).toBeInTheDocument();

    // Syncing cleared channels removes stale sidebar badge after refresh
    queueCleared = true;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh moderation' }));
    await waitFor(() => {
      expect(within(modNavBtn).queryByText('3')).not.toBeInTheDocument();
    });
  });
});
