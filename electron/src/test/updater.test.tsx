import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  extractWebEntryScript,
  isAllowedDownloadUrl,
  isNewerVersion,
  parseChecksumText,
  selectAndroidApkAsset,
  selectIosIpaAsset,
} from '../../electron/updater_utils';
import App from '../App';
import { DemoOpenPakClient } from '../api/mock';
import { platformBridge, type UpdateState } from '../platform/bridge';

describe('Cross-platform updater asset selection & web bundle detection', () => {
  const sampleAssets = [
    {
      name: 'app-arm64-v8a-release.apk',
      browser_download_url: 'https://github.com/openpak/app/releases/download/v0.46.0/app-arm64-v8a-release.apk',
    },
    {
      name: 'app-armeabi-v7a-release.apk',
      browser_download_url: 'https://github.com/openpak/app/releases/download/v0.46.0/app-armeabi-v7a-release.apk',
    },
    {
      name: 'app-x86_64-release.apk',
      browser_download_url: 'https://github.com/openpak/app/releases/download/v0.46.0/app-x86_64-release.apk',
    },
    {
      name: 'openpak-community-0.46.0-android.apk',
      browser_download_url: 'https://github.com/openpak/app/releases/download/v0.46.0/openpak-community-0.46.0-android.apk',
    },
    {
      name: 'openpak-community-0.46.0-ios-unsigned.ipa',
      browser_download_url: 'https://github.com/openpak/app/releases/download/v0.46.0/openpak-community-0.46.0-ios-unsigned.ipa',
    },
  ];

  it('matches Android ABI in priority order and falls back to universal APK', () => {
    expect(selectAndroidApkAsset(sampleAssets, ['x86_64', 'arm64-v8a'])?.name).toBe('app-x86_64-release.apk');
    expect(selectAndroidApkAsset(sampleAssets, ['arm64-v8a', 'armeabi-v7a'])?.name).toBe('app-arm64-v8a-release.apk');
    expect(selectAndroidApkAsset(sampleAssets, ['riscv64'])?.name).toBe('openpak-community-0.46.0-android.apk');
  });

  it('rejects untrusted download hosts for Android APKs and iOS IPAs', () => {
    const evilAssets = [
      {
        name: 'app-arm64-v8a-release.apk',
        browser_download_url: 'https://evil.example/app-arm64-v8a-release.apk',
      },
      {
        name: 'openpak-community-0.46.0-ios-unsigned.ipa',
        browser_download_url: 'http://github.com/openpak/app/releases/download/v0.46.0/app.ipa',
      },
    ];
    expect(selectAndroidApkAsset(evilAssets, ['arm64-v8a'])).toBeNull();
    expect(selectIosIpaAsset(evilAssets)).toBeNull();
    expect(selectIosIpaAsset(sampleAssets)?.name).toBe('openpak-community-0.46.0-ios-unsigned.ipa');
    expect(isAllowedDownloadUrl('https://release-assets.githubusercontent.com/123')).toBe(true);
  });

  it('extracts the built module script from index.html for web reload detection', () => {
    const html1 = '<!doctype html><html><head><script type="module" crossorigin src="./assets/index-ABC123.js"></script></head></html>';
    const html2 = '<!doctype html><html><head><script src="./assets/index-XYZ789.js" type="module"></script></head></html>';
    expect(extractWebEntryScript(html1)).toBe('./assets/index-ABC123.js');
    expect(extractWebEntryScript(html2)).toBe('./assets/index-XYZ789.js');
    expect(extractWebEntryScript('<html><body>no script</body></html>')).toBeNull();
  });

  it('parses SHA256SUMS.txt entries and rejects downgrades', () => {
    const sha = 'a'.repeat(64);
    const sums = `${sha}  openpak-community-0.46.0-linux-x64.tar.gz\n`;
    expect(parseChecksumText(sums, 'openpak-community-0.46.0-linux-x64.tar.gz')).toBe(sha);
    expect(isNewerVersion('0.46.0', '0.45.0')).toBe(true);
    expect(isNewerVersion('0.45.0', '0.45.0')).toBe(false);
    expect(isNewerVersion('0.44.0', '0.45.0')).toBe(false);
  });
});

describe('In-app update banner across platforms', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays the staged update banner, triggers install, and supports dismissal', async () => {
    let listener: ((state: UpdateState) => void) | null = null;
    vi.spyOn(platformBridge, 'onUpdateState').mockImplementation((cb) => {
      listener = cb;
      return () => {
        listener = null;
      };
    });
    vi.spyOn(platformBridge, 'getUpdateState').mockResolvedValue({
      managed: true,
      currentVersion: '0.45.0',
      status: 'up-to-date',
      autoDownload: true,
      installMode: 'auto-restart',
    });
    const installSpy = vi.spyOn(platformBridge, 'installStagedUpdate').mockResolvedValue(undefined);

    const demo = new DemoOpenPakClient();
    render(<App clientOverride={demo} />);
    await screen.findByText(/Latest Updates/i);
    expect(screen.queryByRole('status', { name: 'App update available' })).not.toBeInTheDocument();

    act(() => {
      listener?.({
        managed: true,
        currentVersion: '0.45.0',
        availableVersion: '0.46.0',
        status: 'staged',
        autoDownload: true,
        installMode: 'auto-restart',
      });
    });

    const banner = await screen.findByRole('status', { name: 'App update available' });
    expect(banner.textContent).toContain('v0.46.0 is ready to install');
    fireEvent.click(screen.getByRole('button', { name: 'Restart to update' }));
    await waitFor(() => expect(installSpy).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss update notice' }));
    expect(screen.queryByRole('status', { name: 'App update available' })).not.toBeInTheDocument();
  });
});
