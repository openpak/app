import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConnectionStatus } from '../components/ConnectionStatus';
import { MessageAttachment } from '../components/MessageAttachment';

const state = vi.hoisted(() => ({ liveConnected: true, t: (key: string) => key }));
vi.mock('../state/AppContext', () => ({ useApp: () => state }));

afterEach(() => vi.unstubAllGlobals());

it('prioritizes device offline status and waits for live updates after reconnecting', () => {
  const { rerender } = render(<ConnectionStatus />);
  expect(screen.getByRole('status')).toHaveTextContent('connection.live');
  fireEvent(window, new Event('offline'));
  expect(screen.getByRole('status')).toHaveTextContent('connection.offline');
  state.liveConnected = false;
  fireEvent(window, new Event('online'));
  expect(screen.getByRole('status')).toHaveTextContent('connection.reconnecting');
  state.liveConnected = true;
  rerender(<ConnectionStatus />);
  expect(screen.getByRole('status')).toHaveTextContent('connection.live');
});

it('supports manual preview after a failed download and releases the image when hidden', async () => {
  const revokeObjectURL = vi.fn();
  const createObjectURL = vi.fn(() => 'blob:preview');
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
  const download = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(new Uint8Array([1, 2]));
  const open = vi.fn();
  render(<MessageAttachment filename="game.png" size={1024} onDownload={download} onOpenLightbox={open} />);
  await waitFor(() => expect(download).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByText('Preview'));
  fireEvent.click(await screen.findByAltText('game.png'));
  expect(open).toHaveBeenCalledWith('blob:preview', 'game.png');
  fireEvent.click(screen.getByText('Hide'));
  expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview');
  expect(screen.queryByAltText('game.png')).toBeNull();
});
