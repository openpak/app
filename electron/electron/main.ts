import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  ipcMain,
  Menu,
  Notification,
  session,
  shell,
  type IpcMainInvokeEvent,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PttManager } from './ptt';
import { ConsoleStreamBridge } from './consoleStream';
import { clearToken, getPref, getToken, setPref, setToken } from './store';
import { TrayManager, type TraySyncPayload } from './tray';
import { DesktopUpdater } from './updater';

const APP_ID = 'org.openpak.community';
const DEV_SERVER_URL = app.isPackaged ? '' : (process.env.VITE_DEV_SERVER_URL?.trim() || '');
const DEMO_MODE = !app.isPackaged && process.env.OPENPAK_DEMO === '1';
const PREF_TRAY_NOTICE_SHOWN = 'tray.closeNoticeShown';
const MAX_TOKEN_LEN = 8192;
const MAX_NOTIFY_TITLE_LEN = 80;
const MAX_NOTIFY_BODY_LEN = 160;

const ALLOWED_PERMISSIONS = new Set([
  'media',
  'audioCapture',
  'videoCapture',
  'display-capture',
  'notifications',
  'clipboard-sanitized-write',
]);

let mainWindow: BrowserWindow | null = null;
let trayManager: TrayManager | null = null;
let pttManager: PttManager | null = null;
let updater: DesktopUpdater | null = null;
let consoleStreamBridge: ConsoleStreamBridge | null = null;
let isQuitting = false;
let trayNoticeShownThisSession = false;

app.setAppUserModelId(APP_ID);

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '../dist/web/app-icon.png'),
    path.join(__dirname, '../public/app-icon.png'),
    path.join(__dirname, '../dist/web/openpak.png'),
    path.join(__dirname, '../public/openpak.png'),
    path.join(app.getAppPath(), 'dist/web/app-icon.png'),
    path.join(app.getAppPath(), 'public/app-icon.png'),
    path.join(app.getAppPath(), 'dist/web/openpak.png'),
    path.join(app.getAppPath(), 'public/openpak.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function getAllowedDevOrigin(): string | null {
  if (!DEV_SERVER_URL) return null;
  try {
    return new URL(DEV_SERVER_URL).origin;
  } catch {
    return null;
  }
}

function isAllowedAppUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const devOrigin = getAllowedDevOrigin();
    if (devOrigin && parsed.origin === devOrigin) {
      return true;
    }
    if (parsed.protocol === 'file:') {
      const webRoot = pathToFileURL(path.resolve(__dirname, '../dist/web')).href;
      return parsed.href === webRoot || parsed.href.startsWith(webRoot + '/');
    }
    return false;
  } catch {
    return false;
  }
}

function parseSafeExternalUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 4096) {
    return null;
  }
  if (/[\u0000-\u001f\u007f]/.test(rawUrl)) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (
      !app.isPackaged &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function parseSafeT3Url(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 4096) {
    return null;
  }
  if (/[\u0000-\u001f\u007f]/.test(rawUrl)) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol !== 't3code:' &&
      parsed.protocol !== 't3-thread:' &&
      parsed.protocol !== 'https:'
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeNotificationText(input: unknown, fallback: string, maxLen: number): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[\r\n\t\u0000-\u001f\u007f]/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function showAndFocusWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  mainWindow.focus();
}

function sendToRenderer(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
}

function assertAuthorizedSender(event: IpcMainInvokeEvent): void {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    throw new Error('Unauthorized IPC sender');
  }
  const frameUrl = event.senderFrame?.url;
  if (frameUrl && !isAllowedAppUrl(frameUrl)) {
    throw new Error('Unauthorized IPC frame origin');
  }
}

function buildCspHeader(): string {
  const devOrigin = getAllowedDevOrigin();
  if (devOrigin) {
    const wsDevOrigin = devOrigin.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    return [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline' ${devOrigin}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://openpak.org https://verse.openpak.org",
      "media-src 'self' blob: https://openpak.org https://verse.openpak.org",
      `connect-src 'self' ${devOrigin} ${wsDevOrigin} https://openpak.org wss://openpak.org https://status.openpak.org https://verse.openpak.org https://splat.openpak.org https://api.github.com http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*`,
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join('; ');
  }

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://openpak.org https://verse.openpak.org",
    "media-src 'self' blob: https://openpak.org https://verse.openpak.org",
    "connect-src 'self' https://openpak.org wss://openpak.org https://status.openpak.org https://verse.openpak.org https://splat.openpak.org https://api.github.com ws://127.0.0.1:*",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

function configureSessionSecurity(): void {
  const ses = session.defaultSession;
  const csp = buildCspHeader();

  ses.webRequest.onHeadersReceived((details, callback) => {
    if (
      (details.resourceType === 'mainFrame' || details.resourceType === 'subFrame') &&
      isAllowedAppUrl(details.url)
    ) {
      const responseHeaders = { ...(details.responseHeaders ?? {}) };
      for (const key of Object.keys(responseHeaders)) {
        if (key.toLowerCase() === 'content-security-policy') {
          delete responseHeaders[key];
        }
      }
      responseHeaders['Content-Security-Policy'] = [csp];
      callback({ responseHeaders });
      return;
    }
    callback({ cancel: false });
  });

  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    if (!isAllowedAppUrl(url)) {
      callback(false);
      return;
    }
    callback(ALLOWED_PERMISSIONS.has(permission));
  });

  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (!requestingOrigin) return false;
    const allowedOrigin = requestingOrigin === 'file://' || requestingOrigin === getAllowedDevOrigin();
    return allowedOrigin && ALLOWED_PERMISSIONS.has(permission);
  });
}

function showTrayHiddenNoticeOnce(): void {
  if (trayNoticeShownThisSession) return;
  if (getPref<boolean>(PREF_TRAY_NOTICE_SHOWN) === true) {
    trayNoticeShownThisSession = true;
    return;
  }
  trayNoticeShownThisSession = true;
  try {
    setPref(PREF_TRAY_NOTICE_SHOWN, true);
  } catch {
    // ignore preference write failure
  }
  if (!Notification.isSupported()) return;
  try {
    const notice = new Notification({
      title: 'OpenPak Community',
      body: 'OpenPak stays running in the system tray. Use the tray menu to reopen or quit.',
      silent: true,
    });
    notice.on('click', () => showAndFocusWindow());
    notice.show();
  } catch {
    // ignore notification errors on unsupported desktops
  }
}

function createMainWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin';
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 420,
    show: false,
    backgroundColor: '#0a0a0b',
    autoHideMenuBar: true,
    icon: resolveAppIconPath(),
    ...(isMac ? { titleBarStyle: 'hidden' as const } : { frame: false }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: true,
      additionalArguments: [`--openpak-version=${app.getVersion()}`],
    },
  });

  mainWindow = win;

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    const safeUrl = parseSafeExternalUrl(url);
    if (safeUrl) {
      void shell.openExternal(safeUrl);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedAppUrl(targetUrl)) {
      event.preventDefault();
    }
  });

  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  // Fallback native menu for non-React pages / error frames where DOM contextmenu wasn't handled.
  win.webContents.on('context-menu', (_event, params) => {
    const template: Electron.MenuItemConstructorOptions[] = [];
    if (params.isEditable && params.misspelledWord) {
      for (const suggestion of params.dictionarySuggestions.slice(0, 5)) {
        template.push({
          label: suggestion,
          click: () => win.webContents.replaceMisspelling(suggestion),
        });
      }
      if (params.dictionarySuggestions.length === 0) {
        template.push({ label: 'No suggestions', enabled: false });
      }
      template.push({
        label: 'Add to dictionary',
        click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord),
      });
      template.push({ type: 'separator' });
    }
    if (params.isEditable) {
      template.push(
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { role: 'pasteAndMatchStyle', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { role: 'selectAll', enabled: params.editFlags.canSelectAll },
      );
    } else if (params.selectionText) {
      template.push({ role: 'copy' }, { type: 'separator' }, { role: 'selectAll' });
    } else if (params.linkURL) {
      const safe = parseSafeExternalUrl(params.linkURL);
      if (safe) {
        template.push({ label: 'Open link', click: () => void shell.openExternal(safe) });
      }
      template.push({
        label: 'Copy link address',
        click: () => clipboard.writeText(params.linkURL),
      });
    } else if (params.mediaType === 'image' && params.hasImageContents) {
      template.push({
        label: 'Copy image',
        click: () => win.webContents.copyImageAt(params.x, params.y),
      });
      if (params.srcURL) {
        template.push({
          label: 'Copy image address',
          click: () => clipboard.writeText(params.srcURL),
        });
      }
    }
    if (template.length > 0) {
      Menu.buildFromTemplate(template).popup({ window: win });
    }
  });

  win.on('close', (event) => {
    if (!isQuitting && trayManager?.isAvailable()) {
      event.preventDefault();
      win.hide();
      sendToRenderer('openpak:window-hidden-to-tray');
      showTrayHiddenNoticeOnce();
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  if (DEV_SERVER_URL) {
    const devUrl = new URL(DEV_SERVER_URL);
    if (DEMO_MODE) {
      devUrl.searchParams.set('demo', '1');
    }
    void win.loadURL(devUrl.toString());
  } else {
    const indexPath = path.join(__dirname, '../dist/web/index.html');
    void win.loadFile(indexPath, DEMO_MODE ? { query: { demo: '1' } } : undefined);
  }

  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle('openpak:auth:get-token', (event) => {
    assertAuthorizedSender(event);
    return getToken();
  });

  ipcMain.handle('openpak:auth:set-token', (event, token: unknown) => {
    assertAuthorizedSender(event);
    if (typeof token !== 'string' || token.trim().length === 0 || token.length > MAX_TOKEN_LEN) {
      throw new Error('Invalid token');
    }
    setToken(token);
  });

  ipcMain.handle('openpak:auth:clear-token', (event) => {
    assertAuthorizedSender(event);
    clearToken();
  });

  ipcMain.handle('openpak:prefs:get', (event, key: unknown) => {
    assertAuthorizedSender(event);
    if (typeof key !== 'string') return null;
    return getPref(key);
  });

  ipcMain.handle('openpak:prefs:set', (event, key: unknown, value: unknown) => {
    assertAuthorizedSender(event);
    if (typeof key !== 'string') return;
    setPref(key, value);
  });

  ipcMain.handle('openpak:open-external', async (event, rawUrl: unknown) => {
    assertAuthorizedSender(event);
    const safeUrl = parseSafeExternalUrl(typeof rawUrl === 'string' ? rawUrl : '');
    if (safeUrl) {
      await shell.openExternal(safeUrl);
    }
  });

  ipcMain.handle('openpak:open-t3-thread', async (event, rawUrl: unknown) => {
    assertAuthorizedSender(event);
    const safeUrl = parseSafeT3Url(typeof rawUrl === 'string' ? rawUrl : '');
    if (safeUrl) {
      await shell.openExternal(safeUrl);
    }
  });

  ipcMain.handle('openpak:notify', (event, title: unknown, body: unknown, target: unknown) => {
    assertAuthorizedSender(event);
    if (!Notification.isSupported()) return;
    const safeTitle = sanitizeNotificationText(title, 'OpenPak Community', MAX_NOTIFY_TITLE_LEN);
    const safeBody = sanitizeNotificationText(body, 'New Community activity', MAX_NOTIFY_BODY_LEN);
    try {
      const notification = new Notification({
        title: safeTitle,
        body: safeBody,
      });
      notification.on('click', () => {
        showAndFocusWindow();
        if (target) sendToRenderer('openpak:notification-click', target);
      });
      notification.show();
    } catch {
      // ignore unsupported notification errors
    }
  });

  ipcMain.handle('openpak:tray:sync', (event, rawState: unknown) => {
    assertAuthorizedSender(event);
    if (!rawState || typeof rawState !== 'object') return;
    const payload = rawState as Partial<TraySyncPayload>;
    trayManager?.sync({
      unreadCount: Number(payload.unreadCount) || 0,
      dmUnread: Number(payload.dmUnread) || 0,
      dnd: Boolean(payload.dnd),
      inVoice: Boolean(payload.inVoice),
      voiceMuted: Boolean(payload.voiceMuted),
      voiceDeafened: Boolean(payload.voiceDeafened),
      authenticated: Boolean(payload.authenticated),
    });
  });

  ipcMain.handle('openpak:media:screen-sources', async (event) => {
    assertAuthorizedSender(event);
    const sources = await desktopCapturer.getSources({
      types: ['window', 'screen'],
      thumbnailSize: { width: 320, height: 180 },
    });
    return sources.map((source) => ({
      id: source.id,
      name: source.name,
      thumbnailDataUrl: source.thumbnail.toDataURL(),
    }));
  });

  ipcMain.handle('openpak:console-stream:discover', async (event, timeoutMs: unknown) => {
    assertAuthorizedSender(event);
    if (!consoleStreamBridge) return [];
    const ms = typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) ? timeoutMs : 1500;
    return consoleStreamBridge.discover(ms);
  });

  ipcMain.handle('openpak:console-stream:connect', async (event, rawReq: unknown) => {
    assertAuthorizedSender(event);
    if (!consoleStreamBridge) throw new Error('Console stream bridge unavailable.');
    if (!rawReq || typeof rawReq !== 'object') throw new Error('Invalid stream request.');
    const req = rawReq as { host?: unknown; port?: unknown; pin?: unknown };
    return consoleStreamBridge.connect({
      host: typeof req.host === 'string' ? req.host : '',
      port: typeof req.port === 'number' ? req.port : undefined,
      pin: typeof req.pin === 'string' ? req.pin : '',
    });
  });

  ipcMain.handle('openpak:console-stream:disconnect', (event) => {
    assertAuthorizedSender(event);
    consoleStreamBridge?.disconnect();
  });

  ipcMain.handle('openpak:ptt:set-key', (event, key: unknown) => {
    assertAuthorizedSender(event);
    if (!pttManager || typeof key !== 'string') return false;
    return pttManager.setKey(key);
  });

  ipcMain.handle('openpak:updater:get-state', (event) => {
    assertAuthorizedSender(event);
    return updater?.getState();
  });

  ipcMain.handle('openpak:updater:check', async (event) => {
    assertAuthorizedSender(event);
    return updater?.checkForUpdates();
  });

  ipcMain.handle('openpak:updater:set-auto-download', async (event, enabled: unknown) => {
    assertAuthorizedSender(event);
    return updater?.setAutoDownload(Boolean(enabled));
  });

  ipcMain.handle('openpak:updater:download', async (event) => {
    assertAuthorizedSender(event);
    return updater?.downloadUpdate();
  });

  ipcMain.handle('openpak:updater:install', async (event) => {
    assertAuthorizedSender(event);
    await updater?.installStagedUpdate();
  });

  ipcMain.handle('openpak:window:minimize', (event) => {
    assertAuthorizedSender(event);
    mainWindow?.minimize();
  });

  ipcMain.handle('openpak:window:toggle-maximize', (event) => {
    assertAuthorizedSender(event);
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });

  ipcMain.handle('openpak:window:close', (event) => {
    assertAuthorizedSender(event);
    mainWindow?.close();
  });

  ipcMain.handle('openpak:edit:action', (event, payload: unknown) => {
    assertAuthorizedSender(event);
    const data = (payload && typeof payload === 'object' ? payload : {}) as {
      action?: string;
      x?: number;
      y?: number;
    };
    const wc = event.sender;
    if (wc.isDestroyed()) return false;
    switch (data.action) {
      case 'undo':
        wc.undo();
        return true;
      case 'redo':
        wc.redo();
        return true;
      case 'cut':
        wc.cut();
        return true;
      case 'copy':
        wc.copy();
        return true;
      case 'paste':
        wc.paste();
        return true;
      case 'pasteAndMatchStyle':
        wc.pasteAndMatchStyle();
        return true;
      case 'selectAll':
        wc.selectAll();
        return true;
      case 'copyImageAt':
        if (typeof data.x === 'number' && typeof data.y === 'number') {
          wc.copyImageAt(Math.round(data.x), Math.round(data.y));
          return true;
        }
        return false;
      default:
        return false;
    }
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showAndFocusWindow();
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    consoleStreamBridge?.dispose();
    pttManager?.dispose();
    updater?.dispose();
    trayManager?.dispose();
  });

  app.on('window-all-closed', () => {
    if (isQuitting || !trayManager?.isAvailable()) {
      if (process.platform !== 'darwin' || isQuitting) {
        app.quit();
      }
    }
  });

  app.on('activate', () => {
    showAndFocusWindow();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    configureSessionSecurity();

    trayManager = new TrayManager({
      onShowWindow: () => showAndFocusWindow(),
      onAction: (action) => sendToRenderer('openpak:tray-action', action),
      onQuit: () => {
        isQuitting = true;
        app.quit();
      },
    });
    trayManager.init();

    pttManager = new PttManager((pressed) => {
      sendToRenderer('openpak:ptt-state', pressed);
    });

    updater = new DesktopUpdater((state) => {
      sendToRenderer('openpak:updater:state', state);
    });
    updater.start();

    consoleStreamBridge = new ConsoleStreamBridge();

    registerIpcHandlers();
    createMainWindow();
  });
}
