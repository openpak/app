import { app, Menu, nativeImage, Tray, type MenuItemConstructorOptions, type NativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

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

export interface TrayManagerOptions {
  onShowWindow: () => void;
  onAction: (action: string) => void;
  onQuit: () => void;
}

const DEFAULT_STATE: TraySyncPayload = {
  unreadCount: 0,
  dmUnread: 0,
  dnd: false,
  inVoice: false,
  voiceMuted: false,
  voiceDeafened: false,
  authenticated: false,
};

function resolveAssetPath(filename: string): string | null {
  const candidates = [
    path.join(__dirname, '../dist/web', filename),
    path.join(__dirname, '../public', filename),
    path.join(app.getAppPath(), 'dist/web', filename),
    path.join(app.getAppPath(), 'public', filename),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function loadTrayIcon(unread: boolean): NativeImage {
  const ext = process.platform === 'win32' ? 'ico' : 'png';
  const primary = `${unread ? 'unread' : 'tray'}.${ext}`;
  const fallback = `${unread ? 'unread' : 'tray'}.png`;
  const assetPath = resolveAssetPath(primary) ?? resolveAssetPath(fallback);
  if (!assetPath) {
    return nativeImage.createEmpty();
  }
  const img = nativeImage.createFromPath(assetPath);
  if (img.isEmpty()) {
    return img;
  }
  if (process.platform === 'darwin') {
    return img.resize({ width: 18, height: 18 });
  }
  return img;
}

function hasLikelyLinuxTrayHost(): boolean {
  if (process.platform !== 'linux') return true;
  if (process.env.OPENPAK_NO_TRAY === '1') return false;
  // StatusNotifierItem requires a D-Bus session bus on Linux desktops.
  return Boolean(process.env.DBUS_SESSION_BUS_ADDRESS);
}

export class TrayManager {
  private tray: Tray | null = null;
  private state: TraySyncPayload = { ...DEFAULT_STATE };
  private normalIcon: NativeImage | null = null;
  private unreadIcon: NativeImage | null = null;
  private showingUnread = false;
  private readonly opts: TrayManagerOptions;

  constructor(opts: TrayManagerOptions) {
    this.opts = opts;
  }

  init(): boolean {
    if (this.tray && !this.tray.isDestroyed()) {
      return true;
    }
    if (!hasLikelyLinuxTrayHost()) {
      this.tray = null;
      return false;
    }
    try {
      this.normalIcon = loadTrayIcon(false);
      this.unreadIcon = loadTrayIcon(true);
      const tray = new Tray(this.normalIcon);
      tray.setToolTip('OpenPak Community');
      tray.on('click', () => {
        this.opts.onShowWindow();
      });
      tray.on('double-click', () => {
        this.opts.onShowWindow();
      });
      this.tray = tray;
      this.showingUnread = false;
      this.rebuildMenu();
      return true;
    } catch {
      this.tray = null;
      return false;
    }
  }

  isAvailable(): boolean {
    return Boolean(this.tray && !this.tray.isDestroyed());
  }

  sync(next: TraySyncPayload): void {
    if (!next.authenticated) {
      this.state = { ...DEFAULT_STATE };
    } else {
      this.state = {
        unreadCount: Math.max(0, Math.floor(Number(next.unreadCount) || 0)),
        dmUnread: Math.max(0, Math.floor(Number(next.dmUnread) || 0)),
        dnd: Boolean(next.dnd),
        inVoice: Boolean(next.inVoice),
        voiceMuted: Boolean(next.voiceMuted),
        voiceDeafened: Boolean(next.voiceDeafened),
        authenticated: true,
      };
    }

    if (!this.isAvailable() || !this.tray) {
      return;
    }

    const wantUnread = this.state.authenticated && this.state.unreadCount > 0 && !this.state.dnd;
    if (wantUnread !== this.showingUnread) {
      try {
        const icon = wantUnread ? this.unreadIcon : this.normalIcon;
        if (icon && !icon.isEmpty()) {
          this.tray.setImage(icon);
        }
        this.showingUnread = wantUnread;
      } catch {
        // ignore icon swap errors on unsupported desktop environments
      }
    }

    // Discreet tooltip: never leak private message contents or restricted channel names.
    let tooltip = 'OpenPak Community';
    if (this.state.authenticated) {
      if (this.state.dnd) {
        tooltip = 'OpenPak Community (Do not disturb)';
      } else if (wantUnread) {
        tooltip = 'OpenPak Community — Unread activity';
      }
    }
    try {
      this.tray.setToolTip(tooltip);
    } catch {
      // ignore
    }

    this.rebuildMenu();
  }

  dispose(): void {
    if (this.tray && !this.tray.isDestroyed()) {
      try {
        this.tray.destroy();
      } catch {
        // ignore
      }
    }
    this.tray = null;
  }

  private navigate(action: string): void {
    this.opts.onShowWindow();
    this.opts.onAction(action);
  }

  private rebuildMenu(): void {
    if (!this.tray || this.tray.isDestroyed()) return;

    const items: MenuItemConstructorOptions[] = [
      {
        label: 'Show OpenPak',
        click: () => this.opts.onShowWindow(),
      },
    ];

    if (this.state.authenticated) {
      const dmLabel =
        this.state.dmUnread > 0 && !this.state.dnd ? `DMs (${this.state.dmUnread})` : 'DMs';

      items.push(
        { type: 'separator' },
        {
          label: 'Updates',
          click: () => this.navigate('updates'),
        },
        {
          label: dmLabel,
          click: () => this.navigate('dms'),
        },
        {
          label: 'Help',
          click: () => this.navigate('help'),
        },
      );

      if (this.state.inVoice) {
        items.push(
          { type: 'separator' },
          {
            label: 'Return to voice',
            click: () => this.navigate('voice'),
          },
          {
            label: this.state.voiceMuted ? 'Unmute' : 'Mute',
            click: () => this.opts.onAction('voice-mute'),
          },
          {
            label: this.state.voiceDeafened ? 'Undeafen' : 'Deafen',
            click: () => this.opts.onAction('voice-deafen'),
          },
          {
            label: 'Leave voice',
            click: () => this.opts.onAction('voice-leave'),
          },
        );
      }

      items.push(
        { type: 'separator' },
        {
          label: 'Mark all as read',
          enabled: this.state.unreadCount > 0,
          click: () => this.opts.onAction('mark-all-read'),
        },
        {
          label: 'Do not disturb',
          type: 'checkbox',
          checked: this.state.dnd,
          click: () => this.opts.onAction('toggle-dnd'),
        },
      );
    }

    items.push(
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => this.opts.onQuit(),
      },
    );

    try {
      this.tray.setContextMenu(Menu.buildFromTemplate(items));
    } catch {
      // ignore on desktops without tray menu support
    }
  }
}
