import { globalShortcut } from 'electron';

const ALLOWED_PTT_KEYS = new Set(['F6', 'F7', 'F8', 'F9']);
const SAFETY_RELEASE_MS = 60_000;
const TOGGLE_DEBOUNCE_MS = 250;

export class PttManager {
  private currentKey = '';
  private pressed = false;
  private lastTriggerAt = 0;
  private safetyTimer: NodeJS.Timeout | null = null;
  private readonly onState: (pressed: boolean) => void;

  constructor(onState: (pressed: boolean) => void) {
    this.onState = onState;
  }

  setKey(rawKey: string): boolean {
    const normalized = typeof rawKey === 'string' ? rawKey.trim().toUpperCase() : '';
    this.unregisterCurrent();

    if (!normalized) {
      return true;
    }
    if (!ALLOWED_PTT_KEYS.has(normalized)) {
      return false;
    }

    try {
      const registered = globalShortcut.register(normalized, () => {
        this.handleTrigger();
      });
      if (!registered) {
        return false;
      }
      this.currentKey = normalized;
      return true;
    } catch {
      this.currentKey = '';
      return false;
    }
  }

  dispose(): void {
    this.unregisterCurrent();
  }

  private handleTrigger(): void {
    const now = Date.now();
    if (now - this.lastTriggerAt < TOGGLE_DEBOUNCE_MS) {
      return;
    }
    this.lastTriggerAt = now;

    if (this.pressed) {
      this.release();
      return;
    }

    this.pressed = true;
    this.onState(true);
    this.clearSafetyTimer();
    this.safetyTimer = setTimeout(() => {
      this.release();
    }, SAFETY_RELEASE_MS);
    this.safetyTimer.unref?.();
  }

  private release(): void {
    this.clearSafetyTimer();
    if (!this.pressed) return;
    this.pressed = false;
    this.onState(false);
  }

  private clearSafetyTimer(): void {
    if (this.safetyTimer) {
      clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
  }

  private unregisterCurrent(): void {
    this.release();
    if (this.currentKey) {
      try {
        globalShortcut.unregister(this.currentKey);
      } catch {
        // ignore if app is shutting down or shortcut already unregistered
      }
      this.currentKey = '';
    }
  }
}
