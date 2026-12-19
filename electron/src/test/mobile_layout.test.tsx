import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';

const originalMatchMedia = window.matchMedia;

function mockTouchDevice(touch: boolean) {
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

async function openGeneral() {
  const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
  fireEvent.click(await within(nav).findByText('general'));
  const body = await screen.findByText(/Earlier chat archive snapshot/);
  return body.closest('.msg-row') as HTMLElement;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe('Mobile message actions', () => {
  it('reveals the action bar when a message is tapped on a touch device and hides it on the next tap elsewhere', async () => {
    mockTouchDevice(true);
    render(<App clientOverride={new DemoOpenPakClient()} />);
    const row = await openGeneral();
    expect(row).not.toHaveClass('is-touch-active');

    fireEvent.click(within(row).getByText(/Earlier chat archive snapshot/));
    expect(row).toHaveClass('is-touch-active');

    // Buttons inside the action bar keep the message selected.
    const actionButton = row.querySelector('.msg-actions button') as HTMLElement;
    fireEvent.click(actionButton);
    expect(row).toHaveClass('is-touch-active');

    // Tapping outside any message clears the selection.
    fireEvent.click(document.querySelector('.app-header') as HTMLElement);
    await waitFor(() => expect(row).not.toHaveClass('is-touch-active'));
  });

  it('leaves desktop hover behaviour alone', async () => {
    mockTouchDevice(false);
    render(<App clientOverride={new DemoOpenPakClient()} />);
    const row = await openGeneral();
    fireEvent.click(within(row).getByText(/Earlier chat archive snapshot/));
    expect(row).not.toHaveClass('is-touch-active');
  });
});
