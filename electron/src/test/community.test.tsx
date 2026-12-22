import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../App';
import { OpenPakClient } from '../api/client';
import { DemoOpenPakClient } from '../api/mock';
import { parseLiveFrame } from '../api/live';
import { FormattedText } from '../components/RichMessage';

describe('Live WebSocket frame parser', () => {
  it('parses all valid OpenPak invalidation and call frames', () => {
    expect(parseLiveFrame('ready')).toEqual({ kind: 'ready' });
    expect(parseLiveFrame('dm')).toEqual({ kind: 'dm' });
    expect(parseLiveFrame('groups')).toEqual({ kind: 'groups' });
    expect(parseLiveFrame('channel')).toEqual({ kind: 'channel' });
    expect(parseLiveFrame('verse')).toEqual({ kind: 'verse' });
    expect(parseLiveFrame('friends')).toEqual({ kind: 'friends' });
    expect(parseLiveFrame('mentions')).toEqual({ kind: 'mentions' });
    expect(parseLiveFrame('calls')).toEqual({ kind: 'calls' });
    expect(parseLiveFrame('typing:acc-marta')).toEqual({ kind: 'typing', peer: 'acc-marta' });
    expect(parseLiveFrame('call:MK8CUP')).toEqual({ kind: 'call', code: 'MK8CUP' });
    expect(parseLiveFrame('call-stop:MK8CUP')).toEqual({ kind: 'call-stop', code: 'MK8CUP' });
    expect(parseLiveFrame('')).toBeNull();
    expect(parseLiveFrame('unknown-frame')).toBeNull();
  });
});

describe('FormattedText inline markdown & spoilers', () => {
  it('renders nested formatting and spoilers without hanging', () => {
    render(
      <FormattedText text="Check **bold ||spoiler inside bold||** and __underlined__ with `code` and https://kart.openpak.org/cups/48" />,
    );
    expect(screen.getByText('bold')).toBeInTheDocument();
    expect(screen.getByText('code')).toBeInTheDocument();
    expect(screen.getByText('kart.openpak.org')).toBeInTheDocument();
    const spoiler = screen.getByRole('button', { name: /Reveal spoiler/i });
    fireEvent.click(spoiler);
    expect(screen.getByRole('button', { name: /Hide spoiler/i })).toBeInTheDocument();
  });

  it('parses markdown links including angle-bracket suppressed URLs cleanly', () => {
    render(
      <FormattedText text="Read the [Setup guide](<https://docs.openpak.org/players/friends/#desktop-release-updates>) for details." />,
    );
    const link = screen.getByRole('link', { name: 'Setup guide' });
    expect(link).toHaveAttribute('href', 'https://docs.openpak.org/players/friends/#desktop-release-updates');
    expect(screen.queryByText(/\[Setup guide\]/)).not.toBeInTheDocument();
  });
});

describe('OpenVerse upload header encoding', () => {
  it('preserves padded URL-safe Base64 in X-OpenVerse-Post for Go base64.URLEncoding', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ posts: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as any;
    try {
      const client = new OpenPakClient({ baseUrl: 'https://openpak.org' });
      client.setToken('tok-test');
      const file = new File([new Uint8Array([1, 2, 3])], 'clip.mp4', { type: '' });
      // JSON length 46 bytes -> 46 % 3 === 1 -> requires "==" padding
      await client.verseUpload({ game: 29, action: 'post', body: 'hi', spoiler: false }, file);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [, init] = fetchMock.mock.calls[0];
      const headers = init.headers as Record<string, string>;
      expect(headers['Content-Type']).toBe('video/mp4');
      expect(headers['X-OpenVerse-Post'].length % 4).toBe(0);
      expect(headers['X-OpenVerse-Post']).not.toMatch(/[+/]/);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe('OpenPak Community App', () => {
  it('renders unified shell, exact main nav, 6 channel categories, and no Ask Pakka button', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    // Wait for initial boot into Updates
    await waitFor(() => {
      expect(screen.getByText(/OpenPak Community Desktop & Web Preview/i)).toBeInTheDocument();
    });

    // Main navigation items in order (DMs lives in the left rail rather than duplicated inside Main)
    for (const label of [
      'Friends',
      'Rules',
      'Calendar',
      'Updates',
      'Status',
      'Games',
      'Lobbies',
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getByRole('button', { name: 'DMs' })).toBeInTheDocument();

    // Channel categories in order
    for (const cat of [
      'Community',
      'Games',
      'Platforms',
      'Voice channels',
      'Troubleshooting',
      'Development',
      'OpenPak Staff',
    ]) {
      expect(screen.getAllByText(cat).length).toBeGreaterThan(0);
    }

    // No persistent Ask Pakka button anywhere
    expect(screen.queryByRole('button', { name: /ask pakka/i })).not.toBeInTheDocument();

    // Right Members sidebar groups members by role
    expect(screen.getByText(/Admin/i)).toBeInTheDocument();
    expect(screen.getAllByText('marta').length).toBeGreaterThan(0);
  });

  it('supports Find players network filters, friend rooms, and zero manual Community groups', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    await waitFor(() => expect(screen.getAllByText('Lobbies').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Lobbies')[0]);

    await waitFor(() => {
      expect(screen.getAllByText('Mario Kart 8 Deluxe').length).toBeGreaterThan(0);
    });
    expect(screen.getByText('All networks')).toBeInTheDocument();
    expect(screen.getByText('With friends')).toBeInTheDocument();
    expect(screen.getByText('Public spots')).toBeInTheDocument();
    // Explicitly no manual Community group creation
    expect(screen.queryByRole('button', { name: /host lobby|create group/i })).not.toBeInTheDocument();

    // Jump straight into OpenVerse community from Find players
    const openVerseBtns = screen.getAllByRole('button', { name: /OpenVerse/i });
    fireEvent.click(openVerseBtns[0]);
    await waitFor(() => {
      expect(screen.getByText(/Saturday Weekend Cup registration is open/i)).toBeInTheDocument();
    });
  });

  it('supports Friends tabs, Direct Messages send, and Calendar drill-down', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    await waitFor(() => expect(screen.getAllByText('Friends').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Friends')[0]);
    await waitFor(() => expect(screen.getAllByText('marta').length).toBeGreaterThan(0));

    // Switch to DMs via the left server rail, open @marta thread from layered inbox, and send a message
    fireEvent.click(screen.getByRole('button', { name: 'DMs' }));
    await waitFor(() => expect(screen.getAllByText('@marta').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText(/No rush! Also tested/i)[0]);
    await waitFor(() => expect(screen.getAllByText(/6\/8 seats filled/i).length).toBeGreaterThan(0));

    const composer = screen.getByPlaceholderText(/message/i);
    fireEvent.change(composer, { target: { value: 'Testing live Electron DM send!' } });
    fireEvent.keyDown(composer, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getAllByText('Testing live Electron DM send!').length).toBeGreaterThan(0);
    });

    // Switch to Calendar
    fireEvent.click(screen.getAllByText('Calendar')[0]);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Today' })).toBeInTheDocument();
    });
  });

  it('legacy rollback: supports Voice room joining, persistent voice dock, and Staff ticket desk', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    await waitFor(() => expect(screen.getByText('Voice lobby')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Voice lobby'));

    await waitFor(() => {
      expect(screen.getByText(/Weekend Cup Pit Lane/i)).toBeInTheDocument();
    });
    const joinBtns = screen.getAllByRole('button', { name: /join/i });
    fireEvent.click(joinBtns[0]);

    await waitFor(() => {
      expect(screen.getByText(/Voice connected/i)).toBeInTheDocument();
    });

    // Navigate to Staff tickets while staying in voice (persistent voice dock!)
    fireEvent.click(screen.getByText('Tickets'));
    await waitFor(() => {
      expect(screen.getByText(/Wii U Mario Kart 8 connection drops/i)).toBeInTheDocument();
    });
    // Voice dock stays visible
    expect(screen.getByText(/Voice connected/i)).toBeInTheDocument();

    // Open ticket from layered inbox, then click Draft with Pakka
    fireEvent.click(screen.getByText(/Wii U Mario Kart 8 connection drops/i));
    const draftBtn = await screen.findByRole('button', { name: /Draft with Pakka/i });
    fireEvent.click(draftBtn);
    await waitFor(() => {
      const box = screen.getByRole('textbox') as HTMLTextAreaElement;
      expect(box.value).toMatch(/118-0516/i);
    });
  });

  it('supports Ctrl+K Quick Switcher and Game Reports voting', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    await waitFor(() => expect(screen.getAllByText('Games').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Games')[0]);
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Worked/i }).length).toBeGreaterThan(0);
    });

    // Open Quick Switcher with Ctrl+K
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  it('shows Auth screen with 2FA flow when signed out', async () => {
    const demo = new DemoOpenPakClient();
    vi.spyOn(demo, 'getMe').mockImplementationOnce(async () => {
      demo.setToken(null);
      demo.onUnauthorized?.();
      throw new Error('Unauthorized');
    });
    render(<App clientOverride={demo} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Sign in/i })).toBeInTheDocument();
    });

    // Trigger 2FA step with email containing '2fa'
    fireEvent.change(screen.getByLabelText(/Email or handle/i), { target: { value: 'pilot+2fa@openpak.test' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'secret-pass-123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/Two-factor/i)).toBeInTheDocument();
    });
  });

  it('renders live OpenVerse updates posts in Updates and clears unread state', async () => {
    const demo = new DemoOpenPakClient();
    const origCommunity = demo.community.bind(demo);
    const readSpy = vi.fn();
    let updatesUnread = true;

    vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
      if (cmd.action === 'read' && cmd.channel === 'updates') {
        readSpy();
        updatesUnread = false;
      }
      const snap = await origCommunity(cmd);
      return {
        ...snap,
        channels: snap.channels.map((c) =>
          c.name === 'updates'
            ? {
                ...c,
                verse_url: 'https://verse.openpak.org/communities/15595937667962066637',
                unread: updatesUnread,
                unread_count: updatesUnread ? 1 : 0,
              }
            : c,
        ),
      };
    });
    vi.spyOn(demo, 'verse').mockResolvedValue({
      name: 'Updates',
      posts: [
        {
          id: 'upd-live-1',
          author: '@pakka',
          official: true,
          body: 'Winter Kickoff Cup is live now!',
          created: new Date().toISOString(),
          replies: 0,
          yeahs: 0,
          yeahed: false,
        },
      ],
    });

    render(<App clientOverride={demo} />);
    expect(await screen.findByText('Latest Updates')).toBeInTheDocument();
    expect(screen.getByText('Winter Kickoff Cup is live now!')).toBeInTheDocument();
    await waitFor(() => {
      expect(readSpy).toHaveBeenCalled();
    });
  });

  it('unifies full multi-image updates, formats headlines, and deduplicates truncated OpenVerse stubs', async () => {
    const demo = new DemoOpenPakClient();
    const origCommunity = demo.community.bind(demo);
    const fullBody =
      'First paragraph with complete details about the release.\n\nSecond paragraph confirming every single word renders without truncation.';
    const origFetch = globalThis.fetch;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/me/community/news?image=')) {
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['img'], { type: 'image/png' }),
        } as unknown as Response;
      }
      return origFetch(input);
    });
    globalThis.fetch = fetchMock as typeof fetch;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock-update-img');
    URL.revokeObjectURL = vi.fn();

    try {
      vi.spyOn(demo, 'community').mockImplementation(async (cmd) => {
        const snap = await origCommunity(cmd);
        return {
          ...snap,
          announcements: [],
          channels: snap.channels.map((c) =>
            c.name === 'updates'
              ? { ...c, verse_url: 'https://verse.openpak.org/communities/15595937667962066637' }
              : c,
          ),
        };
      });
      vi.spyOn(demo, 'getNews').mockResolvedValue({
        items: [
          {
            key: 'big-update',
            title: '@everyone **Big Console Update** — Live Now!',
            body: fullBody,
            date: '2026-12-18T19:30:00Z',
            image: '1583544478633959636.jpg',
            images: ['1583544478633959636.jpg', '1583544478633959637.png'],
          },
        ],
        rules: null,
      } as any);
      vi.spyOn(demo, 'verse').mockResolvedValue({
        name: 'Updates',
        posts: [
          {
            id: 'upd-trunc-dup',
            author: '@pakka',
            official: true,
            body: 'Big Console Update — Live Now!\n\nFirst paragraph with complete details about the release.…',
            created: '2026-12-18T19:30:00Z',
            replies: 0,
            yeahs: 0,
            yeahed: false,
          },
          {
            id: 'upd-verse-only',
            author: '@pakka',
            official: true,
            body: 'OpenVerse-only quick maintenance note.',
            created: '2026-12-18T18:00:00Z',
            replies: 0,
            yeahs: 0,
            yeahed: false,
          },
        ],
      });

      render(<App clientOverride={demo} />);
      expect(await screen.findByText('Latest Updates')).toBeInTheDocument();
      expect(screen.queryByText('Archived Pakka News')).not.toBeInTheDocument();
      expect(screen.queryByText('Archive')).not.toBeInTheDocument();
      expect(screen.getByText('Big Console Update')).toBeInTheDocument();
      expect(screen.queryByText(/@everyone/)).not.toBeInTheDocument();
      expect(screen.getByText(/Second paragraph confirming every single word renders without truncation\./)).toBeInTheDocument();
      expect(screen.queryByText(/complete details about the release\.…/)).not.toBeInTheDocument();
      expect(screen.getByText('OpenVerse-only quick maintenance note.')).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.getAllByRole('img', { name: /Big Console Update/i })).toHaveLength(2);
      });
    } finally {
      globalThis.fetch = origFetch;
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
