import { app, shell } from 'electron';
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { getPref, setPref } from './store';
import {
  isAllowedDownloadUrl,
  isNewerVersion,
  normalizeVersion,
  parseChecksumText,
  parseSemver,
} from './updater_utils';

export { isAllowedDownloadUrl, isNewerVersion, normalizeVersion, parseChecksumText, parseSemver };

export type UpdateInstallMode =
  | 'auto-restart'
  | 'installer'
  | 'android-apk'
  | 'ios-manual'
  | 'web-reload'
  | 'external';

export interface UpdateState {
  managed: boolean;
  currentVersion: string;
  availableVersion?: string;
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'staged' | 'up-to-date' | 'error';
  autoDownload: boolean;
  downloadProgress?: number;
  installMode?: UpdateInstallMode;
  lastChecked?: string;
  error?: string;
  releaseNotes?: string;
  downloadUrl?: string;
  releaseUrl?: string;
}

interface GitHubAsset {
  name: string;
  browser_download_url: string;
  digest?: string | null;
  size?: number;
}

interface GitHubRelease {
  tag_name?: string;
  body?: string;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubAsset[];
}

const RELEASES_LATEST_URL = 'https://api.github.com/repos/openpak/app/releases/latest';
const INITIAL_CHECK_DELAY_MS = 10 * 1000;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const PREF_AUTO_DOWNLOAD = 'updater.autoDownload';
const SHA256_RE = /^[a-f0-9]{64}$/i;

function isExternallyManaged(): boolean {
  return Boolean(process.env.FLATPAK_ID || process.env.SNAP);
}

function updatesDir(): string {
  const dir = path.join(app.getPath('userData'), 'updates');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function resolveLinuxInstallDir(): string | null {
  if (process.platform !== 'linux' || process.env.APPIMAGE || !app.isPackaged) return null;
  const dir = path.dirname(process.execPath);
  if (dir.startsWith('/usr/') || dir === '/usr' || dir.startsWith('/opt/OpenPak')) return null;
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return dir;
  } catch {
    return null;
  }
}

function resolveMacAppBundle(): string | null {
  if (process.platform !== 'darwin' || !app.isPackaged) return null;
  // process.execPath is typically /Applications/OpenPak Community.app/Contents/MacOS/OpenPak Community
  const macOsDir = path.dirname(process.execPath);
  const contentsDir = path.dirname(macOsDir);
  const appBundle = path.dirname(contentsDir);
  if (!appBundle.endsWith('.app')) return null;
  try {
    fs.accessSync(appBundle, fs.constants.W_OK);
    fs.accessSync(path.dirname(appBundle), fs.constants.W_OK);
    return appBundle;
  } catch {
    return null;
  }
}

function detectDesktopInstallMode(): UpdateInstallMode {
  if (isExternallyManaged()) return 'external';
  if (process.platform === 'linux') {
    if (process.env.APPIMAGE || resolveLinuxInstallDir()) return 'auto-restart';
    return 'installer';
  }
  if (process.platform === 'darwin') {
    return resolveMacAppBundle() ? 'auto-restart' : 'installer';
  }
  if (process.platform === 'win32') {
    return 'installer';
  }
  return 'external';
}

function selectAssetForPlatform(assets: GitHubAsset[]): GitHubAsset | null {
  const platform = process.platform;
  const arch = process.arch;

  const usable = assets.filter((a) => {
    const lower = a.name.toLowerCase();
    return (
      !lower.endsWith('.sha256') &&
      !lower.endsWith('.sig') &&
      !lower.endsWith('.asc') &&
      !lower.endsWith('.blockmap') &&
      !lower.endsWith('.yml') &&
      !lower.endsWith('.txt')
    );
  });

  if (platform === 'linux') {
    const archTokens =
      arch === 'arm64'
        ? ['linux-arm64', 'linux-aarch64', 'arm64', 'aarch64']
        : ['linux-x64', 'linux-x86_64', 'linux-amd64', 'x64', 'x86_64', 'amd64'];
    const matching = usable.filter((a) => {
      const n = a.name.toLowerCase();
      return (n.includes('linux') || n.endsWith('.appimage') || n.endsWith('.deb')) && archTokens.some((t) => n.includes(t));
    });
    const order = process.env.APPIMAGE
      ? ['.appimage', '.tar.gz', '.deb']
      : resolveLinuxInstallDir()
        ? ['.tar.gz', '.appimage', '.deb']
        : ['.deb', '.appimage', '.tar.gz'];
    for (const ext of order) {
      const hit = matching.find((a) => a.name.toLowerCase().endsWith(ext));
      if (hit) return hit;
    }
    return matching[0] ?? null;
  }

  if (platform === 'win32') {
    const archTokens =
      arch === 'arm64'
        ? ['windows-arm64', 'win-arm64', 'win32-arm64', 'arm64']
        : ['windows-x64', 'win-x64', 'win32-x64', 'x64'];
    const matching = usable.filter((a) => {
      const n = a.name.toLowerCase();
      return (n.includes('win') || n.endsWith('.exe')) && archTokens.some((t) => n.includes(t));
    });
    for (const ext of ['.exe', '.zip']) {
      const hit = matching.find((a) => a.name.toLowerCase().endsWith(ext));
      if (hit) return hit;
    }
    return matching[0] ?? null;
  }

  if (platform === 'darwin') {
    const archTokens =
      arch === 'arm64'
        ? ['macos-arm64', 'mac-arm64', 'darwin-arm64', 'macos-universal', 'mac-universal', 'universal', 'arm64']
        : ['macos-x64', 'mac-x64', 'darwin-x64', 'macos-universal', 'mac-universal', 'universal', 'x64'];
    const matching = usable.filter((a) => {
      const n = a.name.toLowerCase();
      return (n.includes('mac') || n.includes('darwin') || n.endsWith('.dmg')) && archTokens.some((t) => n.includes(t));
    });
    const order = resolveMacAppBundle() ? ['.zip', '.dmg'] : ['.dmg', '.zip'];
    for (const ext of order) {
      const hit = matching.find((a) => a.name.toLowerCase().endsWith(ext));
      if (hit) return hit;
    }
    return matching[0] ?? null;
  }

  return null;
}

async function resolveExpectedSha256(asset: GitHubAsset, allAssets: GitHubAsset[]): Promise<string | null> {
  if (typeof asset.digest === 'string') {
    const match = asset.digest.trim().match(/^sha256:([a-f0-9]{64})$/i);
    if (match) {
      return match[1].toLowerCase();
    }
  }

  const lowerName = asset.name.toLowerCase();
  const checksumCandidates = allAssets.filter((a) => {
    const n = a.name.toLowerCase();
    return (
      n === `${lowerName}.sha256` ||
      n === `${lowerName}.sha256sum` ||
      n === 'sha256sums' ||
      n === 'sha256sums.txt' ||
      n === 'checksums.txt' ||
      n === 'checksums.sha256'
    );
  });

  for (const candidate of checksumCandidates) {
    if (!isAllowedDownloadUrl(candidate.browser_download_url)) continue;
    try {
      const res = await fetch(candidate.browser_download_url, {
        headers: { 'User-Agent': `OpenPakCommunity/${app.getVersion()}` },
      });
      if (!res.ok) continue;
      const body = await res.text();
      const parsed = parseChecksumText(body, asset.name);
      if (parsed) return parsed;
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function hashFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function digestsEqual(aHex: string, bHex: string): boolean {
  if (!SHA256_RE.test(aHex) || !SHA256_RE.test(bHex)) return false;
  const a = Buffer.from(aHex.toLowerCase(), 'hex');
  const b = Buffer.from(bHex.toLowerCase(), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export class DesktopUpdater {
  private state: UpdateState;
  private onChange?: (state: UpdateState) => void;
  private initialTimer: NodeJS.Timeout | null = null;
  private timer: NodeJS.Timeout | null = null;
  private checkInFlight: Promise<UpdateState> | null = null;
  private downloadInFlight: Promise<void> | null = null;
  private pendingAsset: { asset: GitHubAsset; sha256: string; version: string } | null = null;
  private stagedFile: { filePath: string; sha256: string; version: string } | null = null;

  constructor(onChange?: (state: UpdateState) => void) {
    this.onChange = onChange;
    const savedAuto = getPref<boolean>(PREF_AUTO_DOWNLOAD);
    this.state = {
      managed: !isExternallyManaged(),
      currentVersion: app.getVersion(),
      status: 'idle',
      autoDownload: typeof savedAuto === 'boolean' ? savedAuto : true,
      installMode: detectDesktopInstallMode(),
    };
  }

  private emit(): void {
    this.onChange?.(this.getState());
  }

  start(): void {
    if (!this.state.managed || !app.isPackaged || this.timer || this.initialTimer) return;
    this.initialTimer = setTimeout(() => {
      this.initialTimer = null;
      void this.checkForUpdates();
    }, INITIAL_CHECK_DELAY_MS);
    this.initialTimer.unref?.();
    this.timer = setInterval(() => {
      void this.checkForUpdates();
    }, CHECK_INTERVAL_MS);
    this.timer.unref?.();
  }

  dispose(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getState(): UpdateState {
    return { ...this.state };
  }

  async setAutoDownload(enabled: boolean): Promise<UpdateState> {
    const next = Boolean(enabled);
    this.state.autoDownload = next;
    setPref(PREF_AUTO_DOWNLOAD, next);
    this.emit();
    if (next && this.state.status === 'available' && this.pendingAsset && !this.downloadInFlight) {
      await this.downloadPendingAsset();
    }
    return this.getState();
  }

  async downloadUpdate(): Promise<UpdateState> {
    if (!this.pendingAsset) {
      await this.checkForUpdates();
    }
    if (this.pendingAsset && this.state.status !== 'staged') {
      await this.downloadPendingAsset();
    }
    return this.getState();
  }

  async checkForUpdates(): Promise<UpdateState> {
    if (!this.state.managed) {
      this.state.status = 'up-to-date';
      this.state.lastChecked = new Date().toISOString();
      this.emit();
      return this.getState();
    }
    if (this.checkInFlight) {
      return this.checkInFlight;
    }
    this.checkInFlight = this.runCheck().finally(() => {
      this.checkInFlight = null;
    });
    return this.checkInFlight;
  }

  private async runCheck(): Promise<UpdateState> {
    this.state.status = 'checking';
    this.state.error = undefined;
    this.state.downloadProgress = undefined;
    this.emit();

    try {
      const res = await fetch(RELEASES_LATEST_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `OpenPakCommunity/${this.state.currentVersion}`,
        },
      });
      this.state.lastChecked = new Date().toISOString();

      if (res.status === 404) {
        this.state.status = 'up-to-date';
        this.state.availableVersion = undefined;
        this.emit();
        return this.getState();
      }
      if (!res.ok) {
        throw new Error(`Update server responded with HTTP ${res.status}`);
      }

      const release = (await res.json()) as GitHubRelease;
      if (release.draft || release.prerelease || !release.tag_name) {
        this.state.status = 'up-to-date';
        this.emit();
        return this.getState();
      }

      const latestVersion = normalizeVersion(release.tag_name);
      if (!isNewerVersion(latestVersion, this.state.currentVersion)) {
        this.state.status = 'up-to-date';
        this.state.availableVersion = undefined;
        this.pendingAsset = null;
        this.emit();
        return this.getState();
      }

      const assets = Array.isArray(release.assets) ? release.assets : [];
      const asset = selectAssetForPlatform(assets);
      this.state.releaseUrl = typeof release.html_url === 'string' ? release.html_url : undefined;
      if (!asset || !isAllowedDownloadUrl(asset.browser_download_url)) {
        this.state.status = 'error';
        this.state.availableVersion = latestVersion;
        this.state.error = `No compatible release asset for ${process.platform}-${process.arch}.`;
        this.emit();
        return this.getState();
      }

      const expectedSha256 = await resolveExpectedSha256(asset, assets);
      if (!expectedSha256) {
        this.state.status = 'error';
        this.state.availableVersion = latestVersion;
        this.state.error = 'Update rejected: missing SHA-256 checksum in release metadata.';
        this.pendingAsset = null;
        this.emit();
        return this.getState();
      }

      this.state.availableVersion = latestVersion;
      this.state.downloadUrl = asset.browser_download_url;
      this.state.releaseNotes = typeof release.body === 'string' ? release.body.slice(0, 8000) : undefined;
      this.state.installMode = detectDesktopInstallMode();
      this.pendingAsset = { asset, sha256: expectedSha256, version: latestVersion };

      // Reuse already staged verified file if matching version & checksum.
      const safeFileName = path.basename(asset.name).replace(/[^a-zA-Z0-9._-]/g, '_');
      const existingPath = this.stagedFile?.filePath ?? path.join(updatesDir(), safeFileName);
      if (fs.existsSync(existingPath)) {
        const currentHash = await hashFileSha256(existingPath);
        if (digestsEqual(currentHash, expectedSha256)) {
          this.stagedFile = { filePath: existingPath, sha256: expectedSha256, version: latestVersion };
          this.state.status = 'staged';
          this.state.downloadProgress = 100;
          this.emit();
          return this.getState();
        }
        this.stagedFile = null;
      }

      this.state.status = 'available';
      this.emit();
      if (this.state.autoDownload) {
        await this.downloadPendingAsset();
      }
      return this.getState();
    } catch (err) {
      this.state.status = 'error';
      this.state.lastChecked = new Date().toISOString();
      this.state.error = err instanceof Error ? err.message : 'Unable to check for updates.';
      this.emit();
      return this.getState();
    }
  }

  private async downloadPendingAsset(): Promise<void> {
    if (!this.pendingAsset) return;
    if (this.downloadInFlight) {
      return this.downloadInFlight;
    }

    const { asset, sha256, version } = this.pendingAsset;
    const safeFileName = path.basename(asset.name).replace(/[^a-zA-Z0-9._-]/g, '_');
    const dir = updatesDir();
    const finalPath = path.join(dir, safeFileName);
    const partPath = path.join(dir, `.${safeFileName}.${process.pid}.part`);

    this.state.status = 'downloading';
    this.state.downloadProgress = 0;
    this.state.error = undefined;
    this.emit();

    this.downloadInFlight = (async () => {
      try {
        if (!isAllowedDownloadUrl(asset.browser_download_url)) {
          throw new Error('Update download URL is outside the trusted release host.');
        }

        const res = await fetch(asset.browser_download_url, {
          headers: { 'User-Agent': `OpenPakCommunity/${this.state.currentVersion}` },
        });
        if (!res.ok || !res.body) {
          throw new Error(`Failed to download update asset (HTTP ${res.status}).`);
        }

        const totalBytes = Number(res.headers.get('content-length') || asset.size || 0);
        let receivedBytes = 0;
        let lastEmittedPct = 0;

        const hasher = crypto.createHash('sha256');
        const out = fs.createWriteStream(partPath, { mode: 0o600 });
        const bodyStream = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);

        await new Promise<void>((resolve, reject) => {
          bodyStream.on('data', (chunk: Buffer) => {
            hasher.update(chunk);
            receivedBytes += chunk.length;
            if (totalBytes > 0) {
              const pct = Math.min(99, Math.floor((receivedBytes * 100) / totalBytes));
              if (pct >= lastEmittedPct + 2) {
                lastEmittedPct = pct;
                this.state.downloadProgress = pct;
                this.emit();
              }
            }
          });
          bodyStream.on('error', reject);
          out.on('error', reject);
          out.on('finish', resolve);
          bodyStream.pipe(out);
        });

        const actualSha256 = hasher.digest('hex');
        if (!digestsEqual(actualSha256, sha256)) {
          try {
            fs.unlinkSync(partPath);
          } catch {
            // ignore
          }
          throw new Error('Update rejected: SHA-256 digest verification failed.');
        }

        fs.renameSync(partPath, finalPath);
        if (process.platform === 'linux' && finalPath.toLowerCase().endsWith('.appimage')) {
          fs.chmodSync(finalPath, 0o755);
        }

        this.stagedFile = { filePath: finalPath, sha256, version };
        this.state.status = 'staged';
        this.state.downloadProgress = 100;
        this.emit();
      } catch (err) {
        try {
          if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
        } catch {
          // ignore
        }
        this.state.status = 'error';
        this.state.downloadProgress = undefined;
        this.state.error = err instanceof Error ? err.message : 'Failed to download update.';
        this.emit();
      } finally {
        this.downloadInFlight = null;
      }
    })();

    return this.downloadInFlight;
  }

  async installStagedUpdate(): Promise<void> {
    if (!this.stagedFile || !fs.existsSync(this.stagedFile.filePath)) {
      throw new Error('No verified staged update is ready to install.');
    }

    const { filePath, sha256 } = this.stagedFile;
    const verifiedHash = await hashFileSha256(filePath);
    if (!digestsEqual(verifiedHash, sha256)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore
      }
      this.stagedFile = null;
      this.state.status = 'error';
      this.state.error = 'Staged update failed integrity re-verification and was removed.';
      this.emit();
      throw new Error(this.state.error);
    }

    const lower = filePath.toLowerCase();

    // Linux AppImage in-place replacement
    if (process.platform === 'linux' && process.env.APPIMAGE && lower.endsWith('.appimage')) {
      const targetAppImage = process.env.APPIMAGE;
      try {
        fs.accessSync(path.dirname(targetAppImage), fs.constants.W_OK);
        const siblingTemp = `${targetAppImage}.update.${process.pid}`;
        fs.copyFileSync(filePath, siblingTemp);
        fs.chmodSync(siblingTemp, 0o755);
        fs.renameSync(siblingTemp, targetAppImage);
        app.relaunch({ execPath: targetAppImage });
        app.quit();
        return;
      } catch {
        // Fall through to launching the verified staged AppImage directly.
      }
      const child = spawn(filePath, [], { detached: true, stdio: 'ignore' });
      child.unref();
      app.quit();
      return;
    }

    // Linux writable tarball directory in-place upgrade (e.g. ~/.local/opt/openpak-community-*)
    if (process.platform === 'linux' && lower.endsWith('.tar.gz')) {
      const installDir = resolveLinuxInstallDir();
      if (installDir) {
        const extractBase = path.join(updatesDir(), `extract-${process.pid}`);
        fs.rmSync(extractBase, { recursive: true, force: true });
        fs.mkdirSync(extractBase, { recursive: true, mode: 0o700 });
        execFileSync('tar', ['-xzf', filePath, '-C', extractBase]);
        const entries = fs.readdirSync(extractBase, { withFileTypes: true });
        const innerDir =
          entries.length === 1 && entries[0].isDirectory()
            ? path.join(extractBase, entries[0].name)
            : extractBase;
        const binName = path.basename(process.execPath);
        if (!fs.existsSync(path.join(innerDir, binName))) {
          fs.rmSync(extractBase, { recursive: true, force: true });
          throw new Error('Extracted update archive is missing the application binary.');
        }
        const script = [
          'i=0; while kill -0 "$1" 2>/dev/null && [ "$i" -lt 60 ]; do sleep 0.25; i=$((i+1)); done',
          'cp -a "$2"/. "$3"/',
          'rm -rf "$4"',
          'nohup "$5" >/dev/null 2>&1 &',
        ].join('; ');
        const helper = spawn('/bin/sh', ['-c', script, 'openpak-updater', String(process.pid), innerDir, installDir, extractBase, process.execPath], {
          detached: true,
          stdio: 'ignore',
        });
        helper.unref();
        app.quit();
        return;
      }
    }

    // macOS writable .app bundle in-place replacement via .zip
    if (process.platform === 'darwin' && lower.endsWith('.zip')) {
      const currentApp = resolveMacAppBundle();
      if (currentApp) {
        const extractBase = path.join(updatesDir(), `extract-${process.pid}`);
        fs.rmSync(extractBase, { recursive: true, force: true });
        fs.mkdirSync(extractBase, { recursive: true, mode: 0o700 });
        execFileSync('/usr/bin/ditto', ['-xk', filePath, extractBase]);
        const appEntry = fs.readdirSync(extractBase).find((name) => name.endsWith('.app'));
        if (!appEntry) {
          fs.rmSync(extractBase, { recursive: true, force: true });
          throw new Error('Extracted macOS update archive is missing the .app bundle.');
        }
        const newApp = path.join(extractBase, appEntry);
        const backupApp = `${currentApp}.prev-${process.pid}`;
        const script = [
          'i=0; while kill -0 "$1" 2>/dev/null && [ "$i" -lt 60 ]; do sleep 0.25; i=$((i+1)); done',
          'mv "$3" "$4" && mv "$2" "$3" && rm -rf "$4" "$5"',
          '/usr/bin/open -a "$3"',
        ].join('; ');
        const helper = spawn('/bin/sh', ['-c', script, 'openpak-updater', String(process.pid), newApp, currentApp, backupApp, extractBase], {
          detached: true,
          stdio: 'ignore',
        });
        helper.unref();
        app.quit();
        return;
      }
    }

    // Windows NSIS installer
    if (process.platform === 'win32' && lower.endsWith('.exe')) {
      const child = spawn(filePath, [], { detached: true, stdio: 'ignore' });
      child.unref();
      app.quit();
      return;
    }

    const openErr = await shell.openPath(filePath);
    if (openErr) {
      shell.showItemInFolder(filePath);
    }
    app.quit();
  }
}
