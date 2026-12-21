import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { TraySyncPayload } from './tray';
import type { UpdateState } from './updater';
import type { ConsoleConnectRequest, ConsoleConnectResult } from './consoleStream';
import type { DiscoveredConsole } from './opst';

interface ScreenSourceInfo {
  id: string;
  name: string;
  thumbnailDataUrl: string;
}

interface OpenPakDesktopBridge {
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
  notify(title: string, body: string, target?: unknown): Promise<void>;
  onNotificationClick(cb: (target: unknown) => void): () => void;
  syncTray(state: TraySyncPayload): Promise<void>;
  getScreenSources(): Promise<ScreenSourceInfo[]>;
  discoverConsoles(timeoutMs?: number): Promise<DiscoveredConsole[]>;
  connectConsoleStream(req: ConsoleConnectRequest): Promise<ConsoleConnectResult>;
  disconnectConsoleStream(): Promise<void>;
  setPttKey(key: string): Promise<boolean>;
  getUpdateState(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  setAutoDownloadUpdates(enabled: boolean): Promise<UpdateState>;
  downloadUpdate(): Promise<UpdateState>;
  installStagedUpdate(): Promise<void>;
  onUpdateState(cb: (state: UpdateState) => void): () => void;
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

function readAppVersion(): string {
  const prefix = '--openpak-version=';
  for (const arg of process.argv) {
    if (arg.startsWith(prefix)) {
      const value = arg.slice(prefix.length).trim();
      if (value) return value;
    }
  }
  return '0.38.0';
}

const desktopBridge: OpenPakDesktopBridge = {
  isElectron: true,
  platform: process.platform,
  version: readAppVersion(),

  getToken(): Promise<string | null> {
    return ipcRenderer.invoke('openpak:auth:get-token');
  },

  setToken(token: string): Promise<void> {
    return ipcRenderer.invoke('openpak:auth:set-token', token);
  },

  clearToken(): Promise<void> {
    return ipcRenderer.invoke('openpak:auth:clear-token');
  },

  getPrefs<T>(key: string): Promise<T | null> {
    return ipcRenderer.invoke('openpak:prefs:get', key);
  },

  setPrefs(key: string, value: unknown): Promise<void> {
    return ipcRenderer.invoke('openpak:prefs:set', key, value);
  },

  openExternal(url: string): Promise<void> {
    return ipcRenderer.invoke('openpak:open-external', url);
  },

  openT3Thread(url: string): Promise<void> {
    return ipcRenderer.invoke('openpak:open-t3-thread', url);
  },

  onNotificationClick(cb: (target: unknown) => void) {
    const listener = (_event: IpcRendererEvent, target: unknown) => cb(target);
    ipcRenderer.on('openpak:notification-click', listener);
    return () => { ipcRenderer.removeListener('openpak:notification-click', listener); };
  },

  notify(title: string, body: string, target?: unknown): Promise<void> {
    return ipcRenderer.invoke('openpak:notify', title, body, target);
  },

  syncTray(state: TraySyncPayload): Promise<void> {
    return ipcRenderer.invoke('openpak:tray:sync', state);
  },

  getScreenSources(): Promise<ScreenSourceInfo[]> {
    return ipcRenderer.invoke('openpak:media:screen-sources');
  },

  discoverConsoles(timeoutMs?: number): Promise<DiscoveredConsole[]> {
    return ipcRenderer.invoke('openpak:console-stream:discover', timeoutMs);
  },

  connectConsoleStream(req: ConsoleConnectRequest): Promise<ConsoleConnectResult> {
    return ipcRenderer.invoke('openpak:console-stream:connect', req);
  },

  disconnectConsoleStream(): Promise<void> {
    return ipcRenderer.invoke('openpak:console-stream:disconnect');
  },

  setPttKey(key: string): Promise<boolean> {
    return ipcRenderer.invoke('openpak:ptt:set-key', key);
  },

  getUpdateState(): Promise<UpdateState> {
    return ipcRenderer.invoke('openpak:updater:get-state');
  },

  checkForUpdates(): Promise<UpdateState> {
    return ipcRenderer.invoke('openpak:updater:check');
  },

  setAutoDownloadUpdates(enabled: boolean): Promise<UpdateState> {
    return ipcRenderer.invoke('openpak:updater:set-auto-download', enabled);
  },

  downloadUpdate(): Promise<UpdateState> {
    return ipcRenderer.invoke('openpak:updater:download');
  },

  installStagedUpdate(): Promise<void> {
    return ipcRenderer.invoke('openpak:updater:install');
  },

  onUpdateState(cb: (state: UpdateState) => void): () => void {
    const listener = (_event: IpcRendererEvent, state: unknown) => {
      if (state && typeof state === 'object') cb(state as UpdateState);
    };
    ipcRenderer.on('openpak:updater:state', listener);
    return () => {
      ipcRenderer.removeListener('openpak:updater:state', listener);
    };
  },

  windowMinimize(): Promise<void> {
    return ipcRenderer.invoke('openpak:window:minimize');
  },

  windowToggleMaximize(): Promise<void> {
    return ipcRenderer.invoke('openpak:window:toggle-maximize');
  },

  windowClose(): Promise<void> {
    return ipcRenderer.invoke('openpak:window:close');
  },

  editAction(
    action: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'pasteAndMatchStyle' | 'selectAll' | 'copyImageAt',
    coords?: { x: number; y: number },
  ): Promise<boolean> {
    return ipcRenderer.invoke('openpak:edit:action', {
      action,
      ...(coords ? { x: coords.x, y: coords.y } : {}),
    });
  },

  onTrayAction(cb: (action: string) => void): () => void {
    const listener = (_event: IpcRendererEvent, action: unknown) => {
      if (typeof action === 'string') cb(action);
    };
    ipcRenderer.on('openpak:tray-action', listener);
    return () => {
      ipcRenderer.removeListener('openpak:tray-action', listener);
    };
  },

  onPttState(cb: (pressed: boolean) => void): () => void {
    const listener = (_event: IpcRendererEvent, pressed: unknown) => {
      cb(Boolean(pressed));
    };
    ipcRenderer.on('openpak:ptt-state', listener);
    return () => {
      ipcRenderer.removeListener('openpak:ptt-state', listener);
    };
  },

  onWindowHiddenToTray(cb: () => void): () => void {
    const listener = () => {
      cb();
    };
    ipcRenderer.on('openpak:window-hidden-to-tray', listener);
    return () => {
      ipcRenderer.removeListener('openpak:window-hidden-to-tray', listener);
    };
  },
};

contextBridge.exposeInMainWorld('openpakDesktop', desktopBridge);
