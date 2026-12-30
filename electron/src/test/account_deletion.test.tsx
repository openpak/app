import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { OpenPakError } from '../api/client';
import { DemoOpenPakClient } from '../api/mock';
import { platformBridge } from '../platform/bridge';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('In-app Account Deletion, Play Store update behavior, and legal links', () => {
  it('validates password, handles wrong-password error, and signs out cleanly on account deletion', async () => {
    const demo = new DemoOpenPakClient();
    const baseMe = await demo.getMe();
    vi.spyOn(demo, 'getMe').mockResolvedValue({ ...baseMe, two_factor_enabled: false });
    const deleteSpy = vi
      .spyOn(demo, 'deleteAccount')
      .mockRejectedValueOnce(new OpenPakError(400, 'wrong_password', 'wrong password'))
      .mockResolvedValueOnce(undefined);
    const clearTokenSpy = vi.spyOn(platformBridge, 'clearToken').mockResolvedValue(undefined);

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Preferences' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preferences' });

    // Privacy Policy & Terms of Use links are visible inside Account settings
    expect(within(dialog).getByRole('button', { name: 'Privacy Policy' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Terms of Use' })).toBeInTheDocument();

    // Open Delete account form
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete account…' }));

    // Empty password -> client validation error, no API call
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm account deletion' }));
    expect(await within(dialog).findByText(/Enter your current password to confirm/i)).toBeInTheDocument();
    expect(deleteSpy).not.toHaveBeenCalled();

    // Wrong password -> server error displayed
    fireEvent.change(within(dialog).getByLabelText('Current password'), {
      target: { value: 'wrong-pass' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm account deletion' }));
    expect(await within(dialog).findByText(/Incorrect password/i)).toBeInTheDocument();
    expect(deleteSpy).toHaveBeenCalledWith('wrong-pass', undefined);

    // Correct password -> deletes account, clears session, returns to Auth screen
    fireEvent.change(within(dialog).getByLabelText('Current password'), {
      target: { value: 'correct-pass' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm account deletion' }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('correct-pass', undefined);
      expect(clearTokenSpy).toHaveBeenCalled();
      expect(screen.getByText('Sign in to your account')).toBeInTheDocument();
    });

    // Privacy Policy & Terms of Use links are also visible on AuthScreen
    expect(screen.getByRole('button', { name: 'Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Terms of Use' })).toBeInTheDocument();
  });

  it('requires 2FA code when two-factor authentication is enabled on the account', async () => {
    const demo = new DemoOpenPakClient();
    const baseMe = await demo.getMe();
    vi.spyOn(demo, 'getMe').mockResolvedValue({ ...baseMe, two_factor_enabled: true });
    const deleteSpy = vi
      .spyOn(demo, 'deleteAccount')
      .mockRejectedValueOnce(new OpenPakError(400, 'wrong_code', 'wrong code'))
      .mockResolvedValueOnce(undefined);

    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Preferences' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preferences' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete account…' }));
    const codeInput = await within(dialog).findByLabelText('2FA or recovery code');

    // Password provided without 2FA code -> validation error
    fireEvent.change(within(dialog).getByLabelText('Current password'), {
      target: { value: 'my-secret' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm account deletion' }));
    expect(await within(dialog).findByText(/Enter your 2FA or recovery code/i)).toBeInTheDocument();
    expect(deleteSpy).not.toHaveBeenCalled();

    // Bad 2FA code -> server error mapped cleanly
    fireEvent.change(codeInput, { target: { value: '000000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm account deletion' }));
    expect(await within(dialog).findByText(/Invalid 2FA or recovery code/i)).toBeInTheDocument();
    expect(deleteSpy).toHaveBeenCalledWith('my-secret', '000000');

    // Good 2FA code -> deletes & signs out
    fireEvent.change(codeInput, { target: { value: '123456' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm account deletion' }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('my-secret', '123456');
      expect(screen.getByText('Sign in to your account')).toBeInTheDocument();
    });
  });

  it('hides APK self-updater controls in Play Store builds and links to Google Play', async () => {
    vi.spyOn(platformBridge, 'getUpdateState').mockResolvedValue({
      managed: false,
      currentVersion: '0.48.0',
      status: 'up-to-date',
      autoDownload: false,
      installMode: 'play-store',
      releaseUrl: 'https://play.google.com/store/apps/details?id=org.openpak.companion',
    });
    const openExternalSpy = vi.spyOn(platformBridge, 'openExternal').mockResolvedValue(undefined);

    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);

    const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Preferences' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preferences' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'App updates' }));
    expect(
      await within(dialog).findByText(/Updates are delivered automatically through Google Play/i),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Check for updates/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Download update/i })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Open in Google Play' }));
    expect(openExternalSpy).toHaveBeenCalledWith(
      'https://play.google.com/store/apps/details?id=org.openpak.companion',
    );
  });
});

it('opens Discord settings without credentials, refreshes on return and confirms unlink', async () => {
  const demo = new DemoOpenPakClient();
  const status = vi.spyOn(demo, 'getDiscordLink').mockResolvedValue({ configured: true, linked: false });
  const unlink = vi.spyOn(demo, 'unlinkDiscord').mockResolvedValue(undefined);
  const open = vi.spyOn(platformBridge, 'openExternal').mockResolvedValue(undefined);
  render(<App clientOverride={demo} />);
  const nav = await screen.findByRole('complementary', { name: 'Primary navigation' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Preferences' }));
  fireEvent.click(await screen.findByText('Link Discord'));
  expect(open).toHaveBeenCalledWith('https://openpak.org/account#devices');
  status.mockResolvedValue({ configured: true, linked: true, username: 'test-player' });
  fireEvent.focus(window);
  expect(await screen.findByText('Linked as test-player')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Unlink Discord'));
  expect(unlink).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Confirm unlink'));
  expect(await screen.findByText('Link Discord')).toBeInTheDocument();
  expect(unlink).toHaveBeenCalledOnce();
});
