export type LiveEvent =
  | { kind: 'ready' }
  | { kind: 'dm' }
  | { kind: 'community-dm' }
  | { kind: 'typing'; peer: string }
  | { kind: 'groups' }
  | { kind: 'channel' }
  | { kind: 'channel-prefs' }
  | { kind: 'verse' }
  | { kind: 'friends' }
  | { kind: 'mentions' }
  | { kind: 'calls' }
  | { kind: 'call'; code: string }
  | { kind: 'call-stop'; code: string };

export function parseLiveFrame(raw: string): LiveEvent | null {
  const text = raw.trim();
  if (!text) return null;
  if (text === 'ready') return { kind: 'ready' };
  if (text === 'community-dm') return { kind: 'community-dm' };
  if (text === 'dm') return { kind: 'dm' };
  if (text === 'groups') return { kind: 'groups' };
  if (text === 'channel') return { kind: 'channel' };
  if (text === 'channel-prefs') return { kind: 'channel-prefs' };
  if (text === 'verse') return { kind: 'verse' };
  if (text === 'friends') return { kind: 'friends' };
  if (text === 'mentions') return { kind: 'mentions' };
  if (text === 'calls') return { kind: 'calls' };
  if (text.startsWith('typing:')) {
    const peer = text.slice('typing:'.length).trim();
    return peer ? { kind: 'typing', peer } : null;
  }
  if (text.startsWith('call:')) {
    const code = text.slice('call:'.length).trim();
    return code ? { kind: 'call', code } : null;
  }
  if (text.startsWith('call-stop:')) {
    const code = text.slice('call-stop:'.length).trim();
    return code ? { kind: 'call-stop', code } : null;
  }
  return null;
}

export class LiveSocket {
  private ws: WebSocket | null = null;
  private url = '';
  private token = '';
  private closed = true;
  private attempt = 0;
  private retryTimer: number | null = null;
  private listeners = new Set<(event: LiveEvent) => void>();
  private stateListeners = new Set<(connected: boolean) => void>();
  public connected = false;

  subscribe(fn: (event: LiveEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onState(fn: (connected: boolean) => void): () => void {
    this.stateListeners.add(fn);
    fn(this.connected);
    return () => this.stateListeners.delete(fn);
  }

  start(url: string, token: string) {
    this.stop();
    this.url = url;
    this.token = token;
    this.closed = false;
    this.attempt = 0;
    this.connect();
  }

  stop() {
    this.closed = true;
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = null;
      old.onmessage = null;
      old.onerror = null;
      old.onclose = null;
      try {
        old.close(1000, 'closing');
      } catch {
        // ignore
      }
    }
    this.setConnected(false);
  }

  private setConnected(val: boolean) {
    if (this.connected === val) return;
    this.connected = val;
    for (const fn of this.stateListeners) fn(val);
  }

  private connect() {
    if (this.closed || !this.url || !this.token) return;
    try {
      // Browser-compatible subprotocol auth matching /api/v1/me/voice/ws & updated /api/v1/me/live
      const ws = new WebSocket(this.url, ['openpak-live', `bearer.${this.token}`]);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.attempt = 0;
        this.setConnected(true);
      };

      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        if (typeof ev.data !== 'string') return;
        const parsed = parseLiveFrame(ev.data);
        if (!parsed) return;
        for (const fn of this.listeners) fn(parsed);
        if (parsed.kind === 'channel' || parsed.kind === 'dm' || parsed.kind === 'verse') {
          window.dispatchEvent(new CustomEvent('openpak-refresh', { detail: parsed }));
        }
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        // onclose handles reconnect
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        this.setConnected(false);
        if (!this.closed) this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.closed) return;
    const baseMs = Math.min(32000, 1000 * Math.pow(2, this.attempt));
    const jitter = Math.floor(Math.random() * 600);
    this.attempt = Math.min(this.attempt + 1, 6);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, baseMs + jitter);
  }
}
