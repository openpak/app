import { mainUpdate } from './mainUpdate';
import type { NotificationTarget } from './notificationRoutes';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';
import type {
  ConsoleConnectRequest,
  ConsoleConnectResult,
  DiscoveredConsole,
} from '../../electron/opst';
import {
  extractWebEntryScript,
  isAllowedDownloadUrl,
  isNewerVersion,
  normalizeVersion,
  parseChecksumText,
  selectAndroidApkAsset,
  selectIosIpaAsset,
  type ReleaseAssetLike,
} from '../../electron/updater_utils';

export interface ScreenSourceInfo {
  id: string;
  name: string;
  thumbnailDataUrl: string;
}

export type UpdateInstallMode =
  | 'auto-restart'
  | 'installer'
  | 'android-apk'
  | 'play-store'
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

interface AppUpdaterNativePlugin {
  getDeviceInfo(): Promise<{ abis: string[]; canInstall: boolean }>;
  downloadAndVerify(opts: { url: string; sha256: string; fileName: string }): Promise<{ filePath: string; sha256: string }>;
  installApk(opts: { filePath: string; sha256: string }): Promise<{ permissionRequired: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: { progress: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

interface AppDistributionNativePlugin {
  notificationSettings(): Promise<{ enabled: boolean }>;
  openCommunityInbox(): Promise<void>;
  getDistribution(): Promise<{ distribution: 'direct' | 'play'; isPlayBuild?: boolean; pushConfigured?: boolean }>;
  addListener(event: 'sharedText', cb: (event: { text: string }) => void): Promise<{ remove(): Promise<void> }>;
}

interface ConsoleStreamNativePlugin {
  discover(opts?: { timeoutMs?: number }): Promise<{ consoles: DiscoveredConsole[] }>;
  connect(opts: ConsoleConnectRequest): Promise<ConsoleConnectResult>;
  disconnect(): Promise<void>;
}

const AndroidAppUpdater = registerPlugin<AppUpdaterNativePlugin>('AppUpdater');
export const AndroidAppDistribution = registerPlugin<AppDistributionNativePlugin>('AppDistribution');
const NativeConsoleStream = registerPlugin<ConsoleStreamNativePlugin>('ConsoleStream');
const PLAY_STORE_URL = import.meta.env.VITE_FDROID === 'true'
  ? 'https://f-droid.org/packages/org.openpak.companion/'
  : 'https://play.google.com/store/apps/details?id=org.openpak.companion';

export interface TraySyncPayload {
  unreadCount: number;
  dmUnread: number;
  dnd: boolean;
  inVoice: boolean;
  voiceMuted: boolean;
  voiceDeafened: boolean;
  voiceLabel?: string;
  authenticated: boolean;
}

export interface OpenPakDesktopBridge {
  isElectron: true;
  platform: string;
  version: string;
  getToken(): Promise<string | null>;
  setToken(token: string): Promise<void>;
  clearToken(): Promise<void>;
  getPrefs<T>(key: string): Promise<T | null>;
  setPrefs(key: string, value: unknown): Promise<void>;
  openExternal(url: string): Promise<void>;
  openT3Thread(url: string): Promise<void>;
  notify(title: string, body: string, target?: NotificationTarget): Promise<void>;
  onNotificationClick(cb: (target: unknown) => void): () => void;
  syncTray(state: TraySyncPayload): Promise<void>;
  getScreenSources(): Promise<ScreenSourceInfo[]>;
  discoverConsoles?(timeoutMs?: number): Promise<DiscoveredConsole[]>;
  connectConsoleStream?(req: ConsoleConnectRequest): Promise<ConsoleConnectResult>;
  disconnectConsoleStream?(): Promise<void>;
  setPttKey(key: string): Promise<boolean>;
  getUpdateState(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  setAutoDownloadUpdates(enabled: boolean): Promise<UpdateState>;
  downloadUpdate?(): Promise<UpdateState>;
  installStagedUpdate(): Promise<void>;
  onUpdateState?(cb: (state: UpdateState) => void): () => void;
  windowMinimize(): Promise<void>;
  windowToggleMaximize(): Promise<void>;
  windowClose(): Promise<void>;
  editAction(
    action: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'pasteAndMatchStyle' | 'selectAll' | 'copyImageAt',
    coords?: { x: number; y: number },
  ): Promise<boolean>;
  onTrayAction(cb: (action: string) => void): () => void;
  onPttState(cb: (pressed: boolean) => void): () => void;
  onWindowHiddenToTray(cb: () => void): () => void;
}

declare global {
  interface Window {
    openpakDesktop?: OpenPakDesktopBridge;
  }
}

const APP_VERSION = '0.49.0';
const TOKEN_STORAGE_KEY = 'openpak.community.token';
const PREF_PREFIX = 'openpak.community.pref.';
const RELEASES_LATEST_URL = 'https://api.github.com/repos/openpak/app/releases/latest';

export function isElectronApp(): boolean {
  return Boolean(typeof window !== 'undefined' && window.openpakDesktop?.isElectron);
}

export function isCapacitorNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isMobileApp(): boolean {
  if (!isCapacitorNative()) return false;
  const p = Capacitor.getPlatform();
  return p === 'android' || p === 'ios';
}

const PREF_AUTO_DOWNLOAD_KEY = 'updater.autoDownload';
const INITIAL_UPDATE_CHECK_MS = 8 * 1000;
const PERIODIC_UPDATE_CHECK_MS = 60 * 60 * 1000;
const RESUME_CHECK_COOLDOWN_MS = 15 * 60 * 1000;

let mobileStatusBarReady = false;
let autoUpdateChecksStarted = false;
let lastCheckStartedAt = 0;
let webInitialScript: string | null | undefined;
let pendingAndroidAsset: { url: string; sha256: string; fileName: string; version: string } | null = null;
let stagedAndroidApk: { filePath: string; sha256: string; version: string } | null = null;
let nonDesktopCheckInFlight: Promise<UpdateState> | null = null;
let androidDownloadInFlight: Promise<UpdateState> | null = null;
let cachedAndroidDistribution: 'direct' | 'play' | null = null;
const updateStateListeners = new Set<(state: UpdateState) => void>();

function isEnvPlayBuild(): boolean {
  try {
    return String((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_ANDROID_DISTRIBUTION || '').toLowerCase() === 'play';
  } catch {
    return false;
  }
}

async function resolveAndroidDistribution(): Promise<'direct' | 'play'> {
  if (isEnvPlayBuild()) {
    cachedAndroidDistribution = 'play';
    return 'play';
  }
  if (cachedAndroidDistribution) return cachedAndroidDistribution;
  if (!isMobileApp() || Capacitor.getPlatform() !== 'android') {
    return 'direct';
  }
  try {
    const info = await AndroidAppDistribution.getDistribution();
    if (info?.distribution === 'play' || info?.isPlayBuild === true) {
      cachedAndroidDistribution = 'play';
      return 'play';
    }
  } catch {
    // Plugin unavailable (e.g. non-Android or legacy build)
  }
  cachedAndroidDistribution = 'direct';
  return 'direct';
}

function playStoreUpdateState(): UpdateState {
  return {
    managed: false,
    currentVersion: APP_VERSION,
    status: 'up-to-date',
    autoDownload: false,
    installMode: 'play-store',
    releaseUrl: PLAY_STORE_URL,
  };
}

function detectInitialUpdateState(): UpdateState {
  if (isMobileApp()) {
    const isAndroid = Capacitor.getPlatform() === 'android';
    if (isAndroid && isEnvPlayBuild()) {
      return playStoreUpdateState();
    }
    return {
      managed: isAndroid,
      currentVersion: APP_VERSION,
      status: 'idle',
      autoDownload: isAndroid,
      installMode: isAndroid ? 'android-apk' : 'ios-manual',
    };
  }
  return {
    managed: false,
    currentVersion: APP_VERSION,
    status: 'idle',
    autoDownload: false,
    installMode: 'web-reload',
  };
}

let nonDesktopUpdateState: UpdateState = detectInitialUpdateState();

function emitUpdateState(next: UpdateState): void {
  nonDesktopUpdateState = { ...next };
  for (const cb of updateStateListeners) {
    try {
      cb({ ...nonDesktopUpdateState });
    } catch {
      // ignore subscriber errors
    }
  }
}

function getCurrentWebEntryScript(): string | null {
  if (webInitialScript !== undefined) return webInitialScript;
  if (typeof document === 'undefined') {
    webInitialScript = null;
    return null;
  }
  const el = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  const src = el?.getAttribute('src')?.trim() || null;
  webInitialScript = src;
  return src;
}

async function resolveAssetSha256(asset: ReleaseAssetLike, allAssets: ReleaseAssetLike[]): Promise<string | null> {
  if (typeof asset.digest === 'string') {
    const match = asset.digest.trim().match(/^sha256:([a-f0-9]{64})$/i);
    if (match) return match[1].toLowerCase();
  }
  const lowerName = asset.name.toLowerCase();
  const candidates = allAssets.filter((a) => {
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
  for (const cand of candidates) {
    if (!isAllowedDownloadUrl(cand.browser_download_url)) continue;
    try {
      const res = await fetch(cand.browser_download_url);
      if (!res.ok) continue;
      const parsed = parseChecksumText(await res.text(), asset.name);
      if (parsed) return parsed;
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function initMobileShell(): Promise<void> {
  if (!isMobileApp() || mobileStatusBarReady) return;
  mobileStatusBarReady = true;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: '#0a0a0b' });
    }
  } catch {
    // status bar plugin unavailable
  }
}

if (typeof window !== 'undefined' && isMobileApp()) {
  void initMobileShell();
  nonDesktopUpdateState = detectInitialUpdateState();
}

const notificationClicks = new Set<(target: unknown) => void>();
let notificationId = Math.floor(Date.now() % 2147483647);

export const platformBridge = {
  onNotificationClick(cb: (target: unknown) => void) {
    if (isElectronApp()) return window.openpakDesktop!.onNotificationClick(cb);
    notificationClicks.add(cb);
    return () => { notificationClicks.delete(cb); };
  },

  isElectron: () => isElectronApp(),
  isMobile: () => isMobileApp(),
  platform: () => {
    if (isElectronApp()) return window.openpakDesktop!.platform;
    if (isCapacitorNative()) return Capacitor.getPlatform();
    return 'web';
  },
  version: () => {
    if (isElectronApp()) return window.openpakDesktop!.version;
    if (isCapacitorNative()) return `${APP_VERSION}-${Capacitor.getPlatform()}`;
    return `${APP_VERSION}-web`;
  },

  async getToken(): Promise<string | null> {
    if (isElectronApp()) return window.openpakDesktop!.getToken();
    if (isCapacitorNative()) {
      try {
        const { value } = await Preferences.get({ key: TOKEN_STORAGE_KEY });
        if (value) return value;
      } catch {
        // fallback to web storage
      }
    }
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY) || sessionStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  },

  async setToken(token: string, persist = true): Promise<void> {
    if (isCapacitorNative() && !persist) {
      await Preferences.remove({ key: TOKEN_STORAGE_KEY }).catch(() => {});
    }
    if (isElectronApp()) {
      await window.openpakDesktop!.setToken(token);
      return;
    }
    if (isCapacitorNative() && persist) {
      try {
        await Preferences.set({ key: TOKEN_STORAGE_KEY, value: token });
        try {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          sessionStorage.removeItem(TOKEN_STORAGE_KEY);
        } catch {
          // storage blocked
        }
        return;
      } catch {
        // ignore native pref failure and fall back to web storage
      }
    }
    try {
      if (persist) {
        localStorage.setItem(TOKEN_STORAGE_KEY, token);
        sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      } else {
        sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // storage blocked
    }
  },

  async clearToken(): Promise<void> {
    if (isMobileApp()) void LocalNotifications.removeAllDeliveredNotifications().catch(() => {});
    if (isElectronApp()) {
      await window.openpakDesktop!.clearToken();
      return;
    }
    if (isCapacitorNative()) {
      try {
        await Preferences.remove({ key: TOKEN_STORAGE_KEY });
      } catch {
        // ignore
      }
    }
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
  },

  async getPrefs<T>(key: string): Promise<T | null> {
    if (isElectronApp()) return window.openpakDesktop!.getPrefs<T>(key);
    if (isCapacitorNative()) {
      try {
        const { value } = await Preferences.get({ key: PREF_PREFIX + key });
        if (value) return JSON.parse(value) as T;
      } catch {
        // fallback to localStorage
      }
    }
    try {
      const raw = localStorage.getItem(PREF_PREFIX + key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },

  async setPrefs(key: string, value: unknown): Promise<void> {
    if (isElectronApp()) {
      await window.openpakDesktop!.setPrefs(key, value);
      return;
    }
    const serialized = JSON.stringify(value);
    if (isCapacitorNative()) {
      try {
        await Preferences.set({ key: PREF_PREFIX + key, value: serialized });
      } catch {
        // ignore
      }
    }
    try {
      localStorage.setItem(PREF_PREFIX + key, serialized);
    } catch {
      // ignore
    }
  },

  async openExternal(url: string): Promise<void> {
    try {
      if (/[\u0000-\u001f\u007f]/.test(url)) return;
      const parsed = new URL(url);
      const isHttps = parsed.protocol === 'https:';
      const isDevHttp =
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
      if (!isHttps && !isDevHttp) return;
      if (isElectronApp()) {
        await window.openpakDesktop!.openExternal(parsed.toString());
      } else if (isCapacitorNative()) {
        await Browser.open({ url: parsed.toString() });
      } else {
        window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
      }
    } catch {
      // invalid url
    }
  },

  async openT3Thread(url: string): Promise<void> {
    try {
      if (/[\u0000-\u001f\u007f]/.test(url)) return;
      const parsed = new URL(url);
      const isT3 = parsed.protocol === 't3code:' || parsed.protocol === 't3-thread:';
      const isHttps = parsed.protocol === 'https:';
      if (!isT3 && !isHttps) return;
      if (isElectronApp()) {
        await window.openpakDesktop!.openT3Thread(parsed.toString());
      } else if (isCapacitorNative() && isHttps) {
        await Browser.open({ url: parsed.toString() });
      } else if (isT3) {
        window.location.href = parsed.toString();
      } else {
        window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
      }
    } catch {
      // invalid url
    }
  },

  async share(opts: { title?: string; text?: string; url?: string }): Promise<boolean> {
    try {
      if (isCapacitorNative()) {
        await Share.share(opts);
        return true;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share(opts);
        return true;
      }
    } catch {
      // user cancelled or share unavailable
    }
    return false;
  },

  async hapticTap(): Promise<void> {
    if (!isCapacitorNative()) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Light });
    } catch {
      // ignore
    }
  },

  async notify(title: string, body: string, target?: NotificationTarget): Promise<void> {
    if (isElectronApp()) {
      await window.openpakDesktop!.notify(title, body, target);
      return;
    }
    if (isCapacitorNative()) {
      try {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') {
          const next = await LocalNotifications.requestPermissions();
          if (next.display !== 'granted') return;
        }
        notificationId = notificationId % 2147483646 + 1;
        await LocalNotifications.schedule({
          notifications: [
            {
              id: notificationId,
              title: title.slice(0, 80),
              body: body.slice(0, 160),
              extra: target,
            },
          ],
        });
      } catch {
        // ignore
      }
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      // Some mobile browsers expose the API but reject non-persistent alerts.
      let alert: Notification;
      try { alert = new Notification(title, { body, icon: './icon-dark.svg' }); }
      catch { return; }
      alert.onclick = () => {
        window.focus();
        if (target) notificationClicks.forEach((cb) => cb(target));
        alert.close();
      };
    }
  },

  async syncTray(state: TraySyncPayload): Promise<void> {
    if (isElectronApp()) {
      await window.openpakDesktop!.syncTray(state);
    } else if (typeof document !== 'undefined') {
      document.title =
        state.unreadCount > 0 && !state.dnd
          ? `(${state.unreadCount}) OpenPak Community`
          : 'OpenPak Community';
    }
  },

  async getScreenSources(): Promise<ScreenSourceInfo[]> {
    if (isElectronApp()) return window.openpakDesktop!.getScreenSources();
    return [];
  },

  async setPttKey(key: string): Promise<boolean> {
    if (isElectronApp()) return window.openpakDesktop!.setPttKey(key);
    return false;
  },

  async getUpdateState(): Promise<UpdateState> {
    if (isElectronApp()) return window.openpakDesktop!.getUpdateState();
    if (isMobileApp() && Capacitor.getPlatform() === 'android') {
      const dist = await resolveAndroidDistribution();
      if (dist === 'play') {
        const st = playStoreUpdateState();
        emitUpdateState(st);
        return st;
      }
    }
    return { ...nonDesktopUpdateState };
  },

  onUpdateState(cb: (state: UpdateState) => void): () => void {
    if (isElectronApp() && typeof window.openpakDesktop?.onUpdateState === 'function') {
      return window.openpakDesktop.onUpdateState(cb);
    }
    updateStateListeners.add(cb);
    return () => {
      updateStateListeners.delete(cb);
    };
  },

  startAutoUpdateChecks(): void {
    if (autoUpdateChecksStarted || import.meta.env.VITE_APPLE_STORE === 'true') return;
    autoUpdateChecksStarted = true;
    if (isElectronApp()) {
      // Main process owns the DesktopUpdater schedule; pull initial state immediately.
      void this.getUpdateState().then((st) => {
        for (const cb of updateStateListeners) cb(st);
      }).catch(() => {});
      return;
    }

    const isAndroid = isMobileApp() && Capacitor.getPlatform() === 'android';
    if (isAndroid) {
      if (isEnvPlayBuild()) {
        emitUpdateState(playStoreUpdateState());
        return;
      }
      void resolveAndroidDistribution().then((dist) => {
        if (dist === 'play') {
          emitUpdateState(playStoreUpdateState());
        }
      }).catch(() => {});
      void this.getPrefs<boolean>(PREF_AUTO_DOWNLOAD_KEY).then((saved) => {
        if (cachedAndroidDistribution === 'play') return;
        if (typeof saved === 'boolean') {
          emitUpdateState({ ...nonDesktopUpdateState, autoDownload: saved });
        }
      }).catch(() => {});
    }

    const runIfDue = (force = false) => {
      if (cachedAndroidDistribution === 'play') return;
      const now = Date.now();
      if (!force && now - lastCheckStartedAt < RESUME_CHECK_COOLDOWN_MS) return;
      void this.checkForUpdates();
    };

    if (typeof window !== 'undefined') {
      const initial = window.setTimeout(() => runIfDue(true), INITIAL_UPDATE_CHECK_MS);
      void initial;
      window.setInterval(() => runIfDue(true), PERIODIC_UPDATE_CHECK_MS);
      if (isMobileApp()) {
        void CapApp.addListener('appStateChange', ({ isActive }) => {
          if (isActive) runIfDue(false);
        }).catch(() => {});
      } else if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') runIfDue(false);
        });
      }
    }
  },

  async checkForUpdates(): Promise<UpdateState> {
    if (isElectronApp()) return window.openpakDesktop!.checkForUpdates();
    if (nonDesktopCheckInFlight) return nonDesktopCheckInFlight;
    lastCheckStartedAt = Date.now();
    nonDesktopCheckInFlight = this.runNonDesktopUpdateCheck().finally(() => {
      nonDesktopCheckInFlight = null;
    });
    return nonDesktopCheckInFlight;
  },

  async runNonDesktopUpdateCheck(): Promise<UpdateState> {
    const isMobile = isMobileApp();
    const isAndroid = isMobile && Capacitor.getPlatform() === 'android';
    const isIos = isMobile && Capacitor.getPlatform() === 'ios';

    if (isAndroid && (await resolveAndroidDistribution()) === 'play') {
      const st = playStoreUpdateState();
      emitUpdateState(st);
      return st;
    }

    emitUpdateState({
      ...nonDesktopUpdateState,
      managed: isAndroid,
      installMode: isAndroid ? 'android-apk' : isIos ? 'ios-manual' : 'web-reload',
      status: 'checking',
      error: undefined,
      downloadProgress: undefined,
    });

    try {
      if (isAndroid && import.meta.env.VITE_MAIN_UPDATES === 'true') {
        if (androidDownloadInFlight) return await androidDownloadInFlight;
        const { build } = await CapApp.getInfo();
        const asset = await mainUpdate(build);
        pendingAndroidAsset = asset;
        if (!asset || asset.sha256 !== stagedAndroidApk?.sha256) stagedAndroidApk = null;
        emitUpdateState({
          ...nonDesktopUpdateState,
          status: !asset ? 'up-to-date' : stagedAndroidApk ? 'staged' : 'available',
          availableVersion: asset?.version,
          currentVersion: APP_VERSION + ' · build ' + build,
          lastChecked: new Date().toISOString(),
        });
        if (asset && !stagedAndroidApk && nonDesktopUpdateState.autoDownload) return await this.downloadUpdate();
        return { ...nonDesktopUpdateState };
      }

      // Web: first check if the hosted server already has a newer built bundle.
      if (!isMobile && typeof window !== 'undefined' && !import.meta.env.DEV) {
        const currentEntry = getCurrentWebEntryScript();
        if (currentEntry) {
          try {
            const htmlRes = await fetch('./index.html', { cache: 'no-store' });
            if (htmlRes.ok) {
              const liveEntry = extractWebEntryScript(await htmlRes.text());
              if (liveEntry && liveEntry !== currentEntry) {
                emitUpdateState({
                  ...nonDesktopUpdateState,
                  status: 'staged',
                  installMode: 'web-reload',
                  availableVersion: undefined,
                  lastChecked: new Date().toISOString(),
                });
                return { ...nonDesktopUpdateState };
              }
            }
          } catch {
            // fall through to GitHub Releases check
          }
        }
      }

      const res = await fetch(RELEASES_LATEST_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      const checkedAt = new Date().toISOString();
      if (res.status === 404) {
        emitUpdateState({
          ...nonDesktopUpdateState,
          status: 'up-to-date',
          availableVersion: undefined,
          lastChecked: checkedAt,
        });
        return { ...nonDesktopUpdateState };
      }
      if (!res.ok) throw new Error(`Update server responded with HTTP ${res.status}`);

      const rel = (await res.json()) as {
        tag_name?: string;
        body?: string;
        html_url?: string;
        draft?: boolean;
        prerelease?: boolean;
        assets?: ReleaseAssetLike[];
      };
      const latest = normalizeVersion(rel.tag_name || '');
      if (!latest || rel.draft || rel.prerelease || !isNewerVersion(latest, APP_VERSION)) {
        pendingAndroidAsset = null;
        emitUpdateState({
          ...nonDesktopUpdateState,
          status: 'up-to-date',
          availableVersion: undefined,
          lastChecked: checkedAt,
        });
        return { ...nonDesktopUpdateState };
      }

      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const releaseUrl = typeof rel.html_url === 'string' ? rel.html_url : undefined;
      const releaseNotes = typeof rel.body === 'string' ? rel.body.slice(0, 4000) : undefined;

      if (isAndroid) {
        let abis: string[] = ['arm64-v8a', 'armeabi-v7a', 'x86_64'];
        let hasNativePlugin = false;
        try {
          const info = await AndroidAppUpdater.getDeviceInfo();
          if (Array.isArray(info?.abis) && info.abis.length > 0) abis = info.abis;
          hasNativePlugin = true;
        } catch {
          hasNativePlugin = false;
        }
        const apk = selectAndroidApkAsset(assets, abis);
        if (!apk) {
          emitUpdateState({
            ...nonDesktopUpdateState,
            status: 'available',
            availableVersion: latest,
            installMode: 'external',
            downloadUrl: releaseUrl,
            releaseUrl,
            releaseNotes,
            lastChecked: checkedAt,
          });
          return { ...nonDesktopUpdateState };
        }

        const expectedSha = await resolveAssetSha256(apk, assets);
        if (hasNativePlugin && expectedSha) {
          pendingAndroidAsset = {
            url: apk.browser_download_url,
            sha256: expectedSha,
            fileName: apk.name,
            version: latest,
          };
          if (stagedAndroidApk && stagedAndroidApk.version === latest && stagedAndroidApk.sha256 === expectedSha) {
            emitUpdateState({
              ...nonDesktopUpdateState,
              managed: true,
              installMode: 'android-apk',
              status: 'staged',
              downloadProgress: 100,
              availableVersion: latest,
              downloadUrl: apk.browser_download_url,
              releaseUrl,
              releaseNotes,
              lastChecked: checkedAt,
            });
            return { ...nonDesktopUpdateState };
          }
          emitUpdateState({
            ...nonDesktopUpdateState,
            managed: true,
            installMode: 'android-apk',
            status: 'available',
            availableVersion: latest,
            downloadUrl: apk.browser_download_url,
            releaseUrl,
            releaseNotes,
            lastChecked: checkedAt,
          });
          if (nonDesktopUpdateState.autoDownload) {
            return await this.downloadUpdate();
          }
          return { ...nonDesktopUpdateState };
        }

        // Fallback if checksum or native plugin unavailable: still let user open the verified release page.
        emitUpdateState({
          ...nonDesktopUpdateState,
          managed: false,
          installMode: 'external',
          status: 'available',
          availableVersion: latest,
          downloadUrl: apk.browser_download_url || releaseUrl,
          releaseUrl,
          releaseNotes,
          lastChecked: checkedAt,
        });
        return { ...nonDesktopUpdateState };
      }

      if (isIos) {
        const ipa = selectIosIpaAsset(assets);
        emitUpdateState({
          ...nonDesktopUpdateState,
          managed: false,
          installMode: 'ios-manual',
          status: 'available',
          availableVersion: latest,
          downloadUrl: ipa?.browser_download_url || releaseUrl,
          releaseUrl,
          releaseNotes,
          lastChecked: checkedAt,
        });
        return { ...nonDesktopUpdateState };
      }

      // Web: GitHub has a newer release than the currently bundled APP_VERSION.
      emitUpdateState({
        ...nonDesktopUpdateState,
        managed: false,
        installMode: 'web-reload',
        status: 'available',
        availableVersion: latest,
        downloadUrl: releaseUrl,
        releaseUrl,
        releaseNotes,
        lastChecked: checkedAt,
      });
      return { ...nonDesktopUpdateState };
    } catch (err) {
      emitUpdateState({
        ...nonDesktopUpdateState,
        status: 'error',
        error: err instanceof Error ? err.message : 'Unable to check for updates.',
        lastChecked: new Date().toISOString(),
      });
      return { ...nonDesktopUpdateState };
    }
  },

  async setAutoDownloadUpdates(enabled: boolean): Promise<UpdateState> {
    if (isElectronApp()) return window.openpakDesktop!.setAutoDownloadUpdates(enabled);
    const next = Boolean(enabled);
    await this.setPrefs(PREF_AUTO_DOWNLOAD_KEY, next).catch(() => {});
    emitUpdateState({ ...nonDesktopUpdateState, autoDownload: next });
    if (next && nonDesktopUpdateState.status === 'available' && pendingAndroidAsset) {
      return this.downloadUpdate();
    }
    return { ...nonDesktopUpdateState };
  },

  async downloadUpdate(): Promise<UpdateState> {
    if (isElectronApp()) {
      if (typeof window.openpakDesktop?.downloadUpdate === 'function') {
        return window.openpakDesktop.downloadUpdate();
      }
      return window.openpakDesktop!.checkForUpdates();
    }
    if (isMobileApp() && Capacitor.getPlatform() === 'android') {
      if ((await resolveAndroidDistribution()) === 'play') {
        const st = playStoreUpdateState();
        emitUpdateState(st);
        return st;
      }
      if (!pendingAndroidAsset) {
        await this.checkForUpdates();
      }
      if (!pendingAndroidAsset) return { ...nonDesktopUpdateState };
      if (androidDownloadInFlight) return androidDownloadInFlight;

      const asset = pendingAndroidAsset;
      emitUpdateState({
        ...nonDesktopUpdateState,
        status: 'downloading',
        downloadProgress: 0,
        error: undefined,
      });

      androidDownloadInFlight = (async () => {
        let progressHandle: { remove: () => Promise<void> } | null = null;
        try {
          progressHandle = await AndroidAppUpdater.addListener('downloadProgress', ({ progress }) => {
            emitUpdateState({
              ...nonDesktopUpdateState,
              status: 'downloading',
              downloadProgress: Math.max(0, Math.min(100, Number(progress) || 0)),
            });
          });
        } catch {
          progressHandle = null;
        }
        try {
          const result = await AndroidAppUpdater.downloadAndVerify({
            url: asset.url,
            sha256: asset.sha256,
            fileName: asset.fileName,
          });
          stagedAndroidApk = {
            filePath: result.filePath,
            sha256: result.sha256,
            version: asset.version,
          };
          emitUpdateState({
            ...nonDesktopUpdateState,
            status: 'staged',
            downloadProgress: 100,
            error: undefined,
          });
          if (import.meta.env.VITE_MAIN_UPDATES === 'true') {
            try {
              if ((await LocalNotifications.checkPermissions()).display === 'granted' &&
                  (await this.getPrefs<string>('updater.notified')) !== result.sha256) {
                await LocalNotifications.schedule({ notifications: [{
                  id: 330, title: 'OpenPak update ready', body: 'Open Companion to install the new version.',
                }] });
                await this.setPrefs('updater.notified', result.sha256);
              }
            } catch { /* The in-app install prompt remains available. */ }
          }
        } catch (err) {
          emitUpdateState({
            ...nonDesktopUpdateState,
            status: 'error',
            downloadProgress: undefined,
            error: err instanceof Error ? err.message : 'Failed to download Android update.',
          });
        } finally {
          await progressHandle?.remove().catch(() => {});
          androidDownloadInFlight = null;
        }
        return { ...nonDesktopUpdateState };
      })();
      return androidDownloadInFlight;
    }
    return { ...nonDesktopUpdateState };
  },

  async installStagedUpdate(): Promise<void> {
    if (isElectronApp()) {
      await window.openpakDesktop!.installStagedUpdate();
      return;
    }
    if (isMobileApp() && Capacitor.getPlatform() === 'android') {
      if ((await resolveAndroidDistribution()) === 'play') {
        await this.openExternal(PLAY_STORE_URL);
        return;
      }
      if (stagedAndroidApk) {
        const res = await AndroidAppUpdater.installApk({
          filePath: stagedAndroidApk.filePath,
          sha256: stagedAndroidApk.sha256,
        });
        if (res?.permissionRequired) {
          emitUpdateState({
            ...nonDesktopUpdateState,
            error: 'Allow "Install unknown apps" for OpenPak in Android settings, then tap Install update again.',
          });
        }
        return;
      }
    }
    if (!isMobileApp() && nonDesktopUpdateState.installMode === 'web-reload') {
      try {
        if (typeof caches !== 'undefined') {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch {
        // ignore cache clear failures
      }
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
      return;
    }
    if (nonDesktopUpdateState.downloadUrl || nonDesktopUpdateState.releaseUrl) {
      await this.openExternal(nonDesktopUpdateState.downloadUrl || nonDesktopUpdateState.releaseUrl!);
    }
  },

  async editAction(
    action: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'pasteAndMatchStyle' | 'selectAll' | 'copyImageAt',
    coords?: { x: number; y: number },
  ): Promise<boolean> {
    if (isElectronApp() && typeof window.openpakDesktop?.editAction === 'function') {
      try {
        return await window.openpakDesktop.editAction(action, coords);
      } catch {
        return false;
      }
    }
    try {
      if (action === 'copy' || action === 'cut' || action === 'undo' || action === 'redo' || action === 'selectAll') {
        if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
          return document.execCommand(action);
        }
      }
      if ((action === 'paste' || action === 'pasteAndMatchStyle') && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        const el = typeof document !== 'undefined' ? document.activeElement : null;
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
          const start = el.selectionStart ?? el.value.length;
          const end = el.selectionEnd ?? el.value.length;
          el.setRangeText(text, start, end, 'end');
          el.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        }
      }
    } catch {
      return false;
    }
    return false;
  },

  async copyText(text: string): Promise<boolean> {
    if (!text) return false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // fall through to legacy textarea copy
    }
    try {
      if (typeof document === 'undefined') return false;
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.pointerEvents = 'none';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  },

  onTrayAction(cb: (action: string) => void): () => void {
    if (isElectronApp()) return window.openpakDesktop!.onTrayAction(cb);
    return () => {};
  },

  canStreamConsole(): boolean {
    return Boolean(
      (isElectronApp() && typeof window.openpakDesktop?.connectConsoleStream === 'function')
      || isCapacitorNative(),
    );
  },

  async discoverConsoles(timeoutMs = 1500): Promise<DiscoveredConsole[]> {
    if (isElectronApp() && window.openpakDesktop?.discoverConsoles) {
      return window.openpakDesktop.discoverConsoles(timeoutMs);
    }
    if (isCapacitorNative()) {
      const res = await NativeConsoleStream.discover({ timeoutMs });
      return Array.isArray(res?.consoles) ? res.consoles : [];
    }
    return [];
  },

  async connectConsoleStream(req: ConsoleConnectRequest): Promise<ConsoleConnectResult> {
    if (isElectronApp() && window.openpakDesktop?.connectConsoleStream) {
      return window.openpakDesktop.connectConsoleStream(req);
    }
    if (isCapacitorNative()) {
      return NativeConsoleStream.connect(req);
    }
    throw new Error('Console streaming is available in the desktop, Android, and iOS apps.');
  },

  async disconnectConsoleStream(): Promise<void> {
    if (isElectronApp() && window.openpakDesktop?.disconnectConsoleStream) {
      await window.openpakDesktop.disconnectConsoleStream();
      return;
    }
    if (isCapacitorNative()) {
      await NativeConsoleStream.disconnect();
    }
  },

  onPttState(cb: (pressed: boolean) => void): () => void {
    if (isElectronApp()) return window.openpakDesktop!.onPttState(cb);
    return () => {};
  },

  onWindowHiddenToTray(cb: () => void): () => void {
    if (isElectronApp()) return window.openpakDesktop!.onWindowHiddenToTray(cb);
    return () => {};
  },

  onDeepLink(cb: (url: string) => void): () => void {
    if (!isCapacitorNative()) return () => {};
    let removed = false;
    let handle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener('appUrlOpen', (event) => {
      if (event.url) cb(event.url);
    }).then((h) => {
      if (removed) void h.remove();
      else handle = h;
    });
    return () => {
      removed = true;
      if (handle) void handle.remove();
    };
  },

  onAndroidBack(cb: () => boolean): () => void {
    if (!isCapacitorNative() || Capacitor.getPlatform() !== 'android') return () => {};
    let removed = false;
    let handle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener('backButton', () => {
      const handled = cb();
      if (!handled) {
        void CapApp.minimizeApp();
      }
    }).then((h) => {
      if (removed) void h.remove();
      else handle = h;
    });
    return () => {
      removed = true;
      if (handle) void handle.remove();
    };
  },
};
