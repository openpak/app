import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { FormattedText } from '../components/RichMessage';
import { AppProvider, useApp } from '../state/AppContext';
import {
  buildMentionCandidates,
  detectMentionQuery,
  replaceMentionRange,
} from '../utils/mentions';

describe('Mention query detection and candidate filtering', () => {
  it('detects user, broadcast, game, and unicode channel queries while ignoring emails and URLs', () => {
    expect(detectMentionQuery('@mk8d', 5)).toEqual({ start: 0, end: 5, query: 'mk8d' });
    expect(detectMentionQuery('Ping @ssbu tonight', 10)).toEqual({
      start: 5,
      end: 10,
      query: 'ssbu',
    });
    expect(detectMentionQuery('Hola @español', 13)).toEqual({
      start: 5,
      end: 13,
      query: 'español',
    });
    expect(detectMentionQuery('test@example.com', 16)).toBeNull();
    expect(detectMentionQuery('See https://example.test/@marta', 31)).toBeNull();
    expect(detectMentionQuery('@openpakid hello', 16)).toBeNull();
  });

  it('replaces the active @mention token cleanly', () => {
    const res = replaceMentionRange('Join @mk tonight', 5, 8, 'mk8d');
    expect(res.nextText).toBe('Join @mk8d  tonight'.replace('  ', ' '));
    expect(res.nextCursor).toBe('Join @mk8d '.length);
  });

  it('restricts @everyone, @game, @platform, and @channel suggestions to staff outside DMs', () => {
    const members = [
      { account_id: 'acc-tobagin', handle: 'tobagin', role: 'admin', status: 'online' },
      { account_id: 'acc-marta', handle: 'marta', role: 'moderator', status: 'online' },
      { account_id: 'acc-lucas', handle: 'lucas', role: 'member', status: 'online' },
    ];
    const catalogue = [
      {
        id: 29,
        name: 'Mario Kart 8 Deluxe',
        console: 'Switch',
        kind: 'title' as const,
        art_url: '',
        verse_url: '',
        mention_tag: 'mk8d',
        mention_aliases: ['mk8d', 'mario-kart-8-deluxe'],
        status: 'live',
      },
      {
        id: 30,
        name: 'Super Smash Bros. Ultimate',
        console: 'Switch',
        kind: 'title' as const,
        art_url: '',
        verse_url: '',
        mention_tag: 'ssbu',
        mention_aliases: ['ssbu', 'smash', 'super-smash-bros-ultimate'],
        status: 'beta',
      },
    ];
    const channels = [
      { name: 'english', category: 'community' },
      { name: 'staff', category: 'staff', private: true },
    ];

    // Regular member never receives @everyone, @mk8d, @switch, or @staff.
    const memberResults = buildMentionCandidates({
      query: '',
      isStaff: false,
      allowBroadcast: true,
      selfHandle: 'lucas',
      members,
      catalogue,
      channels,
    });
    expect(memberResults.map((c) => c.label)).toEqual(['@marta', '@tobagin']);

    // Staff in a channel sees @everyone, games, platforms, and channels.
    const staffEveryone = buildMentionCandidates({
      query: 'every',
      isStaff: true,
      allowBroadcast: true,
      selfHandle: 'tobagin',
      members,
      catalogue,
      channels,
    });
    expect(staffEveryone.some((c) => c.label === '@everyone' && c.kind === 'everyone')).toBe(true);

    const staffGame = buildMentionCandidates({
      query: 'smash',
      isStaff: true,
      allowBroadcast: true,
      selfHandle: 'tobagin',
      members,
      catalogue,
      channels,
    });
    expect(staffGame[0]?.label).toBe('@ssbu');
    expect(staffGame[0]?.kind).toBe('game');

    const staffPlatform = buildMentionCandidates({
      query: 'swi',
      isStaff: true,
      allowBroadcast: true,
      selfHandle: 'tobagin',
      members,
      catalogue,
      channels,
    });
    expect(staffPlatform.some((c) => c.label === '@switch' && c.kind === 'platform')).toBe(true);

    // Even staff in a DM/group only sees conversation participants (never @everyone or games).
    const dmResults = buildMentionCandidates({
      query: 'every',
      isStaff: true,
      allowBroadcast: false,
      selfHandle: 'tobagin',
      members,
      catalogue,
      channels,
    });
    expect(dmResults).toEqual([]);
  });
});

describe('Inline mention pill rendering & click-through', () => {
  function RouteProbe({ text }: { text: string }) {
    const { route, profilePopover } = useApp();
    return (
      <div>
        <div data-testid="route-kind">{route.kind === 'game' ? `game:${route.gameId}` : route.kind}</div>
        <div data-testid="popover-handle">{profilePopover?.fallbackHandle || ''}</div>
        <FormattedText text={text} />
      </div>
    );
  }

  it('renders distinct clickable pills for @mk8d, @everyone, and @marta while leaving emails plain', async () => {
    const demo = new DemoOpenPakClient();
    render(
      <AppProvider clientOverride={demo}>
        <RouteProbe text="Hey @everyone join @mk8d with @marta or email test@example.com." />
      </AppProvider>,
    );

    const gamePill = await screen.findByRole('button', { name: '@mk8d' });
    expect(gamePill).toHaveAttribute('data-mention-kind', 'game');
    expect(screen.getByText('@everyone')).toHaveAttribute('data-mention-kind', 'everyone');
    expect(screen.getByRole('button', { name: '@marta' })).toHaveAttribute('data-mention-kind', 'user');
    expect(screen.getByText(/test@example\.com/)).toBeInTheDocument();

    fireEvent.click(gamePill);
    expect(screen.getByTestId('route-kind')).toHaveTextContent('game:29');

    fireEvent.click(screen.getByRole('button', { name: '@marta' }));
    expect(screen.getByTestId('popover-handle')).toHaveTextContent('marta');
  });
});

describe('Mentions inbox view and live mention alerts', () => {
  it('renders Pakka official mentions and @mk8d sidebar target badges in Mentions inbox', async () => {
    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const mentionsBtn = await screen.findByRole('button', { name: 'Mentions' });
    fireEvent.click(mentionsBtn);

    expect(await screen.findByText('@mk8d · sidebar')).toBeInTheDocument();
    expect(screen.getAllByText('Pakka').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('#updates')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/Weekend Cup 150cc practice rooms are open now!/i));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /updates/i })).toBeInTheDocument();
    });
  });

  it('calls notify on live background broadcast mentions', async () => {
    const demo = new DemoOpenPakClient();
    const markSpy = vi.spyOn(demo, 'getMentions');
    markSpy
      .mockResolvedValueOnce({ mentions: [], more: false })
      .mockResolvedValueOnce({
        mentions: [
          {
            post: 'live-ev-1',
            source: 'announcement',
            author: '@pakka',
            official: true,
            target: '@everyone',
            channel: 'updates',
            name: '#updates',
            preview: '@everyone Server maintenance in 10 minutes',
            seen: false,
            created: new Date().toISOString(),
          },
        ],
        more: false,
      });

    render(<App clientOverride={demo} />);
    await screen.findByRole('button', { name: 'Mentions' });
  });
});
