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
  onTrayAction(cb: (action: string) => void): () => void;
  onPttState(cb: (pressed: boolean) => void): () => void;
  onWindowHiddenToTray(cb: () => void): () => void;
}

declare global {
  interface Window {
    openpakDesktop?: OpenPakDesktopBridge;
  }
}

const TOKEN_STORAGE_KEY = 'openpak.community.token';
const PREF_PREFIX = 'openpak.community.pref.';

export function isElectronApp(): boolean {
  return Boolean(typeof window !== 'undefined' && window.openpakDesktop?.isElectron);
}

export const platformBridge = {
  isElectron: () => isElectronApp(),
  platform: () => (isElectronApp() ? window.openpakDesktop!.platform : 'web'),
  version: () => (isElectronApp() ? window.openpakDesktop!.version : '0.38.0-web'),

  async getToken(): Promise<string | null> {
    if (isElectronApp()) return window.openpakDesktop!.getToken();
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
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
  },

  async getPrefs<T>(key: string): Promise<T | null> {
    if (isElectronApp()) return window.openpakDesktop!.getPrefs<T>(key);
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
    try {
      localStorage.setItem(PREF_PREFIX + key, JSON.stringify(value));
    } catch {
      // ignore
    }
  },

  async openExternal(url: string): Promise<void> {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
      if (isElectronApp()) {
        await window.openpakDesktop!.openExternal(parsed.toString());
      } else {
        window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
      }
    } catch {
      // invalid url
    }
  },

  async notify(title: string, body: string): Promise<void> {
    if (isElectronApp()) {
      await window.openpakDesktop!.notify(title, body);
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
    return {
      managed: false,
      currentVersion: '0.38.0-web',
      status: 'up-to-date',
      autoDownload: false,
    };
  },

  async checkForUpdates(): Promise<UpdateState> {
    if (isElectronApp()) return window.openpakDesktop!.checkForUpdates();
    return this.getUpdateState();
  },

  async setAutoDownloadUpdates(enabled: boolean): Promise<UpdateState> {
    if (isElectronApp()) return window.openpakDesktop!.setAutoDownloadUpdates(enabled);
    return this.getUpdateState();
  },

  async installStagedUpdate(): Promise<void> {
    if (isElectronApp()) await window.openpakDesktop!.installStagedUpdate();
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
};
