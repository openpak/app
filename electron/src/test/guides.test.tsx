import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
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

    // Switch video language to Japanese
    const langGroup = within(view).getByRole('group', { name: 'Video language' });
    expect(within(langGroup).getAllByRole('button')).toHaveLength(GUIDE_LANGUAGES.length);
    fireEvent.click(within(langGroup).getByRole('button', { name: 'JA' }));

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
});
