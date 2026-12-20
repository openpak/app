import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { PAKKA_OFFICIAL_ID } from '../components/BrandIcons';
import { GUIDES_CATALOG, GUIDE_LANGUAGES, resolveGuideLang } from '../data/guidesCatalog';

beforeEach(() => {
  localStorage.clear();
});

describe('Video guides view', () => {
  it('opens from the Troubleshooting sidebar, filters by error code, switches language, and plays video', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const guidesBtn = await within(nav).findByRole('button', { name: 'Video guides' });
    fireEvent.click(guidesBtn);

    const view = await screen.findByTestId('guides-view');
    expect(within(view).getAllByRole('button', { name: /#\d{2}/ })).toHaveLength(GUIDES_CATALOG.length);

    // Search by error code
    const search = within(view).getByRole('searchbox', { name: 'Search video guides' });
    fireEvent.change(search, { target: { value: '2123-0011' } });
    expect(within(view).getByTestId('guide-card-04-fix-2123-0011')).toBeInTheDocument();
    expect(within(view).queryByTestId('guide-card-01-install-switch-patcher')).not.toBeInTheDocument();

    // Switch video language to Japanese (Ionic select; native change is forwarded)
    const langSelect = within(view).getByLabelText('Video language');
    fireEvent.change(langSelect, { target: { value: 'ja' } });

    // Open video modal
    fireEvent.click(within(view).getByTestId('guide-card-04-fix-2123-0011'));
    const dialog = await screen.findByRole('dialog');
    const source = dialog.querySelector('video source');
    expect(source?.getAttribute('src')).toMatch(/\/media\/guides\/videos\/ja\/04-fix-2123-0011\.mp4$/);

    // Close modal with Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('resolves non-UI Community languages from browser locale when app UI is en', () => {
    expect(resolveGuideLang('en', 'ja-JP')).toBe('ja');
    expect(resolveGuideLang('en', 'ko-KR')).toBe('ko');
    expect(resolveGuideLang('en', 'pl-PL')).toBe('pl');
    expect(resolveGuideLang('en', 'nl-NL')).toBe('nl');
    expect(resolveGuideLang('es', 'ja-JP')).toBe('es');
    expect(resolveGuideLang('en', 'sv-SE')).toBe('en');
  });

  it('renders official Pakka Help forum guides and opens inline openpak://guides links', async () => {
    const demo = new DemoOpenPakClient();
    const origCommunity = demo.community.bind(demo);
    demo.community = async (cmd) => {
      const snap = await origCommunity(cmd);
      if (cmd.channel === 'help') {
        return {
          ...snap,
          posts: [
            {
              id: 9001,
              channel: 'help',
              author: PAKKA_OFFICIAL_ID,
              body: '**[Switch] Fix Error 2123-0011**\n\nWatch openpak://guides/04-fix-2123-0011 for the step-by-step fix.',
              created: '2026-12-20T12:00:00Z',
              pinned: true,
              likes: 3,
            },
            ...(snap.posts ?? []),
          ],
        };
      }
      return snap;
    };

    render(<App clientOverride={demo} />);
    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    const helpBtn = await within(nav).findByRole('button', { name: 'Help forum' });
    fireEvent.click(helpBtn);

    const topicBtn = await screen.findByRole('button', { name: /Fix Error 2123-0011/i });
    expect(within(topicBtn).getByTitle('Verified official Pakka service')).toBeInTheDocument();
    fireEvent.click(topicBtn);

    const guideLink = await screen.findByRole('link', { name: /Video guide: 04-fix-2123-0011/i });
    fireEvent.click(guideLink);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/04.*2123-0011/i)).toBeInTheDocument();
  });
});
