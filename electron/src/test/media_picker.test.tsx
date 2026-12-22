import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { FormattedText } from '../components/RichMessage';
import { MediaPicker } from '../components/MediaPicker';
import { AppProvider } from '../state/AppContext';
import { platformBridge } from '../platform/bridge';

describe('Stickers rendering in FormattedText', () => {
  it('renders built-in Pakka and Rewards stickers and ignores invalid tokens', () => {
    render(
      <FormattedText
        text={[
          '[[sticker:pakka-wave]]',
          '[[sticker:reward:badge-founder]]',
          '[[sticker:../evil]]',
        ].join('\n')}
      />,
    );

    const pakkaImg = screen.getByRole('img', { name: 'Pakka Wave' });
    expect(pakkaImg).toHaveAttribute('src', './stickers/pakka-wave.png');

    const rewardImg = screen.getByRole('img', { name: 'badge founder' });
    expect(rewardImg).toHaveAttribute(
      'src',
      'https://openpak.org/account/rewards/preview/badge-founder',
    );

    expect(screen.getByText('[[sticker:../evil]]')).toBeInTheDocument();
  });
});

describe('MediaPicker tabs (Emoji, GIFs, Stickers)', () => {
  it('switches between Emoji, KLIPY GIFs, and Pakka/Rewards Stickers', async () => {
    const demo = new DemoOpenPakClient();
    const onSelectEmoji = vi.fn();
    const onSelectSticker = vi.fn();
    const onSelectGif = vi.fn();
    const onClose = vi.fn();

    render(
      <AppProvider clientOverride={demo}>
        <MediaPicker
          onSelectEmoji={onSelectEmoji}
          onSelectSticker={onSelectSticker}
          onSelectGif={onSelectGif}
          onClose={onClose}
        />
      </AppProvider>,
    );

    // Emoji tab active by default
    expect(screen.getByRole('tab', { name: /Emoji/i })).toHaveAttribute('aria-selected', 'true');

    // GIFs tab loads demo GIFs with KLIPY attribution
    fireEvent.click(screen.getByRole('tab', { name: /GIFs/i }));
    await waitFor(() => {
      expect(screen.getByText('Powered by KLIPY')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Pakka Wave' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Pakka Wave' }));
    await waitFor(() => {
      expect(onSelectGif).toHaveBeenCalledTimes(1);
    });

    // Stickers tab renders built-in Pakka pack and selects sticker token
    fireEvent.click(screen.getByRole('tab', { name: /Stickers/i }));
    await waitFor(() => {
      expect(screen.getByText('Pakka Pack (Free)')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Trophy' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Trophy' }));
    expect(onSelectSticker).toHaveBeenCalledWith('[[sticker:pakka-trophy]]');
  });
});

describe('OpenVerse inline threaded replies', () => {
  it('expands replies inline under a post and appends new reply without leaving feed', async () => {
    const demo = new DemoOpenPakClient();
    const verseSpy = vi.spyOn(demo, 'verse');
    render(<App clientOverride={demo} />);

    await waitFor(() => expect(screen.getAllByText('Lobbies').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Lobbies')[0]);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /OpenVerse/i }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole('button', { name: /OpenVerse/i })[0]);

    await waitFor(() => {
      expect(screen.getByText(/Saturday Weekend Cup registration is open/i)).toBeInTheDocument();
    });

    // Expand inline thread
    const replyBtn = screen.getAllByRole('button', { name: /reply|replies/i })[0];
    fireEvent.click(replyBtn);

    await waitFor(() => {
      expect(screen.getByLabelText('Thread replies')).toBeInTheDocument();
    });
    // Remains in feed view (no full-screen Back to posts navigation)
    expect(screen.queryByRole('button', { name: /Back to posts/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Saturday Weekend Cup registration is open/i)).toBeInTheDocument();

    const inlineBox = screen.getByLabelText('Inline reply');
    fireEvent.change(inlineBox, { target: { value: 'Inline thread reply test!' } });
    fireEvent.keyDown(inlineBox, { key: 'Enter', ctrlKey: true });

    await waitFor(() => {
      expect(verseSpy).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'reply', body: 'Inline thread reply test!' }),
      );
    });
  });
});

describe('Staff Tickets Create T3 Code thread workflow', () => {
  it('legacy rollback: creates a linked T3 Code thread with an optional note and opens t3code link', async () => {
    vi.stubEnv('VITE_LEGACY_STAFF', 'true');
    const demo = new DemoOpenPakClient();
    const openT3Spy = vi.spyOn(platformBridge, 'openT3Thread').mockResolvedValue();
    render(<App clientOverride={demo} />);

    await waitFor(() => expect(screen.getByText('Tickets')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Tickets'));
    await waitFor(() => {
      expect(screen.getByText(/Wii U Mario Kart 8 connection drops/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText(/Wii U Mario Kart 8 connection drops/i));

    const createBtn = await screen.findByRole('button', { name: /Create T3 Code thread/i });
    fireEvent.click(createBtn);

    const noteInput = await screen.findByPlaceholderText(/Optional context, logs, or reproduction steps/i);
    fireEvent.change(noteInput, { target: { value: 'Reproduced on firmware 5.5.5' } });
    fireEvent.click(screen.getByRole('button', { name: /^Create thread$/i }));

    await waitFor(() => {
      expect(screen.getByText(/T3 Code thread linked/i)).toBeInTheDocument();
    });
    const openBtns = screen.getAllByRole('button', { name: /Open in T3 Code/i });
    fireEvent.click(openBtns[0]);
    expect(openT3Spy).toHaveBeenCalledWith(expect.stringMatching(/^t3code:\/\//));
    openT3Spy.mockRestore();
  });
});
