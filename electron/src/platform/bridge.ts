import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

export interface ScreenSourceInfo {
  id: string;
  name: string;
  thumbnailDataUrl: string;
}

export interface UpdateState {
  managed: boolean;
  currentVersion: string;
  availableVersion?: string;
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'staged' | 'up-to-date' | 'error';
  autoDownload: boolean;
  lastChecked?: string;
  error?: string;
  releaseNotes?: string;
  downloadUrl?: string;
}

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
  notify(title: string, body: string): Promise<void>;
  syncTray(state: TraySyncPayload): Promise<void>;
  getScreenSources(): Promise<ScreenSourceInfo[]>;
  setPttKey(key: string): Promise<boolean>;
  getUpdateState(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  setAutoDownloadUpdates(enabled: boolean): Promise<UpdateState>;
  installStagedUpdate(): Promise<void>;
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

const APP_VERSION = '0.45.0';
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

let mobileStatusBarReady = false;
let mobileUpdateState: UpdateState = {
  managed: false,
  currentVersion: APP_VERSION,
  status: 'idle',
  autoDownload: false,
};

function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split(/[+-]/)[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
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
  mobileUpdateState = {
    managed: Capacitor.getPlatform() === 'android',
    currentVersion: APP_VERSION,
    status: 'idle',
    autoDownload: false,
  };
}

export const platformBridge = {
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

  async notify(title: string, body: string): Promise<void> {
    if (isElectronApp()) {
      await window.openpakDesktop!.notify(title, body);
      return;
    }
    if (isCapacitorNative()) {
      try {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') {
          const next = await LocalNotifications.requestPermissions();
          if (next.display !== 'granted') return;
        }
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(Date.now() % 2147483647),
              title: title.slice(0, 80),
              body: body.slice(0, 160),
            },
          ],
        });
      } catch {
        // ignore
      }
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body, icon: './icon-dark.svg' });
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
      return { ...mobileUpdateState };
    }
    return {
      managed: false,
      currentVersion: this.version(),
      status: 'up-to-date',
      autoDownload: false,
    };
  },

  async checkForUpdates(): Promise<UpdateState> {
    if (isElectronApp()) return window.openpakDesktop!.checkForUpdates();
    if (isMobileApp() && Capacitor.getPlatform() === 'android') {
      mobileUpdateState = { ...mobileUpdateState, status: 'checking', error: undefined };
      try {
        const res = await fetch(RELEASES_LATEST_URL, {
          headers: { Accept: 'application/vnd.github+json' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rel = (await res.json()) as {
          tag_name?: string;
          body?: string;
          html_url?: string;
          draft?: boolean;
          prerelease?: boolean;
          assets?: Array<{ name?: string; browser_download_url?: string }>;
        };
        const latest = (rel.tag_name || '').replace(/^v/i, '');
        if (!latest || rel.draft || rel.prerelease || compareSemver(latest, APP_VERSION) <= 0) {
          mobileUpdateState = {
            ...mobileUpdateState,
            status: 'up-to-date',
            availableVersion: undefined,
            lastChecked: new Date().toISOString(),
          };
          return { ...mobileUpdateState };
        }
        const apk = (rel.assets ?? []).find(
          (a) => typeof a.name === 'string' && a.name.endsWith('.apk') && a.name.includes('arm64-v8a'),
        ) ?? (rel.assets ?? []).find((a) => typeof a.name === 'string' && a.name.endsWith('.apk'));
        mobileUpdateState = {
          ...mobileUpdateState,
          status: 'available',
          availableVersion: latest,
          releaseNotes: rel.body?.slice(0, 4000),
          downloadUrl: apk?.browser_download_url || rel.html_url,
          lastChecked: new Date().toISOString(),
        };
        return { ...mobileUpdateState };
      } catch (err) {
        mobileUpdateState = {
          ...mobileUpdateState,
          status: 'error',
          error: err instanceof Error ? err.message : 'Unable to check for updates.',
          lastChecked: new Date().toISOString(),
        };
        return { ...mobileUpdateState };
      }
    }
    return this.getUpdateState();
  },

  async setAutoDownloadUpdates(enabled: boolean): Promise<UpdateState> {
    if (isElectronApp()) return window.openpakDesktop!.setAutoDownloadUpdates(enabled);
    return this.getUpdateState();
  },

  async installStagedUpdate(): Promise<void> {
    if (isElectronApp()) {
      await window.openpakDesktop!.installStagedUpdate();
      return;
    }
    if (mobileUpdateState.downloadUrl) {
      await this.openExternal(mobileUpdateState.downloadUrl);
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
