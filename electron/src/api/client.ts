import { mobileCompanion } from '../platform/companion';
import { createTimeoutSignal } from '../utils/compat';
import type {
  Account,
  AvatarChoice,
  BlockedAccount,
  CallHistoryEntry,
  CatalogueGame,
  CloudSaveGame,
  CommunityChannelPrefs,
  CommunityDM,
  CommunityThread,
  CommunitySnapshot,
  CompanionCard,
  ConsolePasswordStatus,
  DirectMessage,
  DiscordLinkStatus,
  DmConversation,
  FindPlayersSnapshot,
  Friend,
  GameAudience,
  GameInvitation,
  GameReportOption,
  GifItem,
  GifSearchResponse,
  MentionItem,
  NetworkStatusData,
  ParentalDevice,
  PlayActivityData,
  PlayDay,
  PlayerCardData,
  PlayerTicket,
  PresenceMode,
  PresenceSnapshot,
  PrivateGroup,
  PrivateGroupHistory,
  RankedGame,
  RankingPageData,
  RewardsSnapshot,
  SaveStorageStatus,
  SaveUsage,
  StaffLogEvent,
  StaffTicketDetail,
  StaffTicketSummary,
  VerseFeed,
  VoiceRoom,
  WebSession,
} from './types';

export class OpenPakError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'OpenPakError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type LoginResult =
  | { kind: 'token'; token: string; expires_at?: string }
  | { kind: '2fa'; challenge: string }
  | { kind: 'deletion_pending'; erase_after?: string };

export interface OpenPakClientOptions {
  baseUrl?: string;
  onUnauthorized?: () => void;
}

export const DEFAULT_BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_OPENPAK_BASE_URL) ||
  (typeof window !== 'undefined' &&
  window.location.protocol.startsWith('http') &&
  (window.location.hostname === 'openpak.org' ||
    (typeof import.meta !== 'undefined' && import.meta.env?.DEV && import.meta.env?.MODE !== 'test'))
    ? window.location.origin
    : 'https://openpak.org');

export interface CommunitySend {
  body: string;
  nonce: string;
  delivery: Promise<{ message: CommunityDM }>;
  failed: boolean;
}

export class OpenPakClient {
  baseUrl: string;
  private sessionToken: string | null = null;
  communitySession = 0;
  readonly communityOutbox = new Map<string, CommunitySend>();

  get token() {
    return this.sessionToken;
  }

  set token(value: string | null) {
    if (value !== this.sessionToken) {
      this.communityOutbox.clear();
      this.communitySession++;
    }
    this.sessionToken = value;
  }
  onUnauthorized?: () => void;

  constructor(opts: OpenPakClientOptions = {}) {
    this.baseUrl = (opts.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.onUnauthorized = opts.onUnauthorized;
  }

  setToken(token: string | null) {
    this.token = token;
  }

  mediaUrl(path?: string | null): string | null {
    if (!path || typeof path !== 'string') return null;
    const trimmed = path.trim();
    if (!trimmed || /[\s\\]/.test(trimmed)) return null;
    if (trimmed.startsWith('/')) return `${this.baseUrl}${trimmed}`;
    try {
      const parsed = new URL(trimmed);
      if (parsed.origin === 'https://openpak.org' || parsed.origin === this.baseUrl || parsed.origin === 'https://verse.openpak.org') {
        return parsed.toString();
      }
    } catch {
      return null;
    }
    return null;
  }

  async fetchAuthorizedBlob(pathOrUrl: string, signal?: AbortSignal): Promise<{ blob: Blob; contentType: string }> {
    const trimmed = (pathOrUrl || '').trim();
    if (!trimmed || /[\s\\]/.test(trimmed)) {
      throw new OpenPakError(400, 'invalid_url', 'Invalid attachment URL');
    }
    const baseOrigin = new URL(this.baseUrl).origin;
    const resolved = trimmed.startsWith('/') ? new URL(trimmed, baseOrigin) : new URL(trimmed);
    if (resolved.origin !== baseOrigin) {
      throw new OpenPakError(403, 'cross_origin_refused', 'Refusing to send authorization to another origin');
    }
    const headers: Record<string, string> = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await fetch(resolved.toString(), { headers, signal });
    if (!res.ok) {
      throw new OpenPakError(res.status, `http_${res.status}`, res.statusText || 'Could not load attachment');
    }
    const blob = await res.blob();
    return { blob, contentType: res.headers.get('content-type') || blob.type || '' };
  }

  async request<T = any>(
    method: string,
    path: string,
    opts: {
      body?: unknown;
      auth?: boolean;
      signOutOn401?: boolean;
      headers?: Record<string, string>;
      rawBody?: BodyInit;
      signal?: AbortSignal;
    } = {},
  ): Promise<T> {
    if (mobileCompanion() && /^\/api\/v1\/me\/rewards(?:[/?]|$)/.test(path)) {
      throw new Error('Rewards are unavailable in Companion.');
    }
    const auth = opts.auth ?? true;
    const signOutOn401 = opts.signOutOn401 ?? true;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Language': typeof navigator !== 'undefined' ? navigator.language || 'en' : 'en',
      ...(opts.headers || {}),
    };
    const requestToken = auth ? this.token : null;
    if (requestToken) {
      headers.Authorization = `Bearer ${requestToken}`;
    }
    let body: BodyInit | undefined = opts.rawBody;
    if (opts.body !== undefined && body === undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }

    const url = path.startsWith('http://') || path.startsWith('https://') ? path : `${this.baseUrl}${path}`;
    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: opts.signal,
    });

    if (res.status === 204) return undefined as T;

    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (!res.ok) {
      if (res.status === 401 && signOutOn401 && requestToken && this.token === requestToken) {
        this.token = null;
        this.onUnauthorized?.();
      }
      throw new OpenPakError(
        res.status,
        typeof json?.code === 'string' ? json.code : `http_${res.status}`,
        typeof json?.error === 'string' ? json.error : res.statusText || 'Request failed',
        json && typeof json === 'object' ? json : undefined,
      );
    }

    return (json ?? text) as T;
  }

  // ── Auth & Account ────────────────────────────────────────────────────────

  async login(email: string, password: string): Promise<LoginResult> {
    const url = `${this.baseUrl}/api/v1/token`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Accept-Language': typeof navigator !== 'undefined' ? navigator.language || 'en' : 'en',
      },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 202 && data?.two_factor_required && data?.challenge) {
      return { kind: '2fa', challenge: String(data.challenge) };
    }
    if (res.status === 409 && data?.code === 'account_deletion_pending') {
      return { kind: 'deletion_pending', erase_after: data?.erase_after };
    }
    if (!res.ok || !data?.token) {
      throw new OpenPakError(
        res.status,
        data?.code || `http_${res.status}`,
        data?.error || 'Invalid credentials',
      );
    }
    this.token = data.token;
    return { kind: 'token', token: data.token, expires_at: data.expires_at };
  }

  async restoreAccount(email: string, password: string): Promise<LoginResult> {
    const res = await fetch(`${this.baseUrl}/api/v1/token/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 202 && data?.two_factor_required && data?.challenge) {
      return { kind: '2fa', challenge: String(data.challenge) };
    }
    if (!res.ok || !data?.token) {
      throw new OpenPakError(res.status, data?.code || 'restore_failed', data?.error || 'Could not restore account');
    }
    this.token = data.token;
    return { kind: 'token', token: data.token, expires_at: data.expires_at };
  }

  async verifyTwoFactor(challenge: string, input: string): Promise<{ token: string }> {
    const clean = input.trim();
    const isTotp = /^\d{6}$/.test(clean);
    const payload = isTotp ? { challenge, code: clean } : { challenge, recovery_code: clean };
    const data = await this.request<{ token: string }>('POST', '/api/v1/token/2fa', {
      auth: false,
      body: payload,
    });
    this.token = data.token;
    return data;
  }

  async register(payload: {
    email: string;
    password: string;
    display_name: string;
    handle: string;
    birthday: string;
    country?: string;
  }) {
    return this.request('POST', '/api/v1/register', { auth: false, body: payload });
  }

  async forgotPassword(email: string) {
    return this.request('POST', '/api/v1/password/forgot', { auth: false, body: { email } });
  }

  async logout() {
    const tok = this.token;
    this.token = null;
    if (!tok) return;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
    try {
      await fetch(`${this.baseUrl}/api/v1/token`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${tok}`,
          Accept: 'application/json',
        },
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
    } catch {
      // Offline, timed out, or token already expired — local session is still cleared.
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  async getMe(): Promise<Account> {
    return this.request<Account>('GET', '/api/v1/me');
  }

  async updateProfile(payload: {
    display_name?: string;
    country?: string;
    birthday?: string;
    motto?: string;
    bio?: string;
  }) {
    return this.request('POST', '/api/v1/me/profile', { body: payload });
  }

  async getAvatarPresets(): Promise<{ avatars: AvatarChoice[] }> {
    return this.request('GET', '/api/v1/avatars');
  }

  async setAvatarPreset(preset: string, kind: 'preset' | 'profile_icon' = 'preset') {
    return this.request('POST', '/api/v1/me/avatar', {
      body: kind === 'profile_icon' ? { reward_item: preset } : { preset },
    });
  }

  async uploadAvatar(file: File) {
    const fd = new FormData();
    fd.append('avatar', file);
    return this.request('POST', '/api/v1/me/avatar', { rawBody: fd });
  }

  async changePassword(current_password: string, new_password: string) {
    return this.request('POST', '/api/v1/me/password', { body: { current_password, new_password } });
  }

  async changeEmail(new_email: string, password: string) {
    return this.request('POST', '/api/v1/me/email', { body: { new_email, password } });
  }

  async resendVerification() {
    return this.request('POST', '/api/v1/me/verify/resend', { body: {} });
  }

  async setupTwoFactor(password: string): Promise<{ secret: string; otpauth_uri: string }> {
    return this.request('POST', '/api/v1/me/2fa/setup', { body: { password }, signOutOn401: false });
  }

  async enableTwoFactor(code: string): Promise<{ recovery_codes: string[] }> {
    return this.request('POST', '/api/v1/me/2fa/enable', { body: { code }, signOutOn401: false });
  }

  async disableTwoFactor(password: string, code: string) {
    return this.request('POST', '/api/v1/me/2fa/disable', { body: { password, code }, signOutOn401: false });
  }

  /**
   * DELETE /api/v1/me — schedules account deletion (30-day restore grace period)
   * and immediately invalidates all sessions.
   */
  async deleteAccount(password: string, code?: string): Promise<void> {
    const body: { password: string; code?: string } = { password };
    if (code && code.trim()) {
      body.code = code.trim();
    }
    await this.request('DELETE', '/api/v1/me', { body, signOutOn401: false });
    this.token = null;
  }

  async getSessions(): Promise<{ sessions: WebSession[] }> {
    return this.request('GET', '/api/v1/me/sessions');
  }

  async revokeSession(id: string) {
    return this.request('DELETE', `/api/v1/me/sessions/${encodeURIComponent(id)}`);
  }

  async linkWfc(code: string, name?: string) {
    return this.request('POST', '/api/v1/me/links/wfc', { body: { code, name } });
  }

  async unlinkConsole(namespace: string, linkId?: string) {
    const qs = linkId ? `?link_id=${encodeURIComponent(linkId)}` : '';
    return this.request('DELETE', `/api/v1/me/links/${encodeURIComponent(namespace)}${qs}`);
  }

  // ── Parental Controls ─────────────────────────────────────────────────────

  async getParentalControls(): Promise<{ devices: ParentalDevice[] }> {
    return this.request('GET', '/api/v1/me/parental-controls');
  }

  async unlockParentalControls(password: string) {
    return this.request('POST', '/api/v1/me/parental-controls/unlock', {
      body: { password },
      signOutOn401: false,
    });
  }

  async createParentalPairing(): Promise<{ pairing_code: string; expires_at?: string }> {
    return this.request('POST', '/api/v1/me/parental-controls/pairing', { body: {} });
  }

  async getParentalPin(moonId: string): Promise<{ unlock_code: string }> {
    return this.request('GET', `/api/v1/me/parental-controls/${encodeURIComponent(moonId)}/pin`);
  }

  async setParentalPin(moonId: string, unlock_code: string) {
    return this.request('PUT', `/api/v1/me/parental-controls/${encodeURIComponent(moonId)}/pin`, {
      body: { unlock_code },
    });
  }

  async updateParentalSetting(moonId: string, setting: Record<string, unknown>) {
    return this.request('PUT', `/api/v1/me/parental-controls/${encodeURIComponent(moonId)}/setting`, {
      body: { setting },
    });
  }

  async renameParentalDevice(moonId: string, name: string) {
    return this.request('PUT', `/api/v1/me/parental-controls/${encodeURIComponent(moonId)}/name`, {
      body: { name },
    });
  }

  async removeParentalDevice(moonId: string) {
    return this.request('DELETE', `/api/v1/me/parental-controls/${encodeURIComponent(moonId)}`);
  }

  async getParentalActivity(moonId: string, days = 7): Promise<{ days: PlayDay[] }> {
    return this.request('GET', `/api/v1/me/parental-controls/${encodeURIComponent(moonId)}/activity?days=${days}`);
  }

  // ── Friends, Blocks, Presence & Player Cards ──────────────────────────────

  async getFriends(): Promise<{ friends: Friend[] }> {
    return this.request('GET', '/api/v1/me/friends');
  }

  async getFriendRequests(): Promise<{ incoming: Friend[]; outgoing: Friend[] }> {
    return this.request('GET', '/api/v1/me/friends/requests');
  }

  async sendFriendRequest(friend_code: string, kind = 'handle') {
    return this.request('POST', '/api/v1/me/friends/requests', { body: { friend_code, kind } });
  }

  async acceptFriendRequest(account_id: string) {
    return this.request('POST', '/api/v1/me/friends/requests/accept', { body: { account_id } });
  }

  async declineFriendRequest(account_id: string) {
    return this.request('POST', '/api/v1/me/friends/requests/decline', { body: { account_id } });
  }

  async removeFriend(account_id: string) {
    return this.request('POST', '/api/v1/me/friends/remove', { body: { account_id } });
  }

  async getBlocked(): Promise<{ blocked: BlockedAccount[] }> {
    return this.request('GET', '/api/v1/me/blocked');
  }

  async blockAccount(account_id: string) {
    return this.request('POST', '/api/v1/me/friends/block', { body: { account_id } });
  }

  async unblockAccount(account_id: string) {
    return this.request('POST', '/api/v1/me/friends/unblock', { body: { account_id } });
  }

  async getPlayerCard(peer: string, opts?: { staffView?: boolean }): Promise<PlayerCardData> {
    if (opts?.staffView) {
      return this.request<PlayerCardData>('GET', `/api/v1/me/community/players/${encodeURIComponent(peer)}`);
    }
    try {
      return await this.request<PlayerCardData>('GET', `/api/v1/me/friends/${encodeURIComponent(peer)}/profile`);
    } catch (err) {
      if (err instanceof OpenPakError && (err.status === 404 || err.status === 403)) {
        return this.request<PlayerCardData>('GET', `/api/v1/me/community/players/${encodeURIComponent(peer)}`);
      }
      throw err;
    }
  }

  async moderatePlayer(
    peer: string,
    payload: { action: 'warn' | 'restrict' | 'restore' | 'ban' | 'unban'; reason?: string; hours?: number },
  ): Promise<PlayerCardData & { ok?: boolean; action?: string }> {
    return this.request<PlayerCardData & { ok?: boolean; action?: string }>(
      'POST',
      `/api/v1/me/community/players/${encodeURIComponent(peer)}/moderate`,
      { body: payload },
    );
  }

  async updatePresence(payload: {
    idle: boolean;
    roster: boolean;
    include_offline?: boolean;
    mode?: PresenceMode;
    audience?: GameAudience;
  }): Promise<PresenceSnapshot> {
    return this.request<PresenceSnapshot>('POST', '/api/v1/me/community/presence', {
      body: { ...payload, include_offline: payload.include_offline ?? payload.roster },
    });
  }

  async getChannelPrefs(): Promise<CommunityChannelPrefs> {
    return this.request<CommunityChannelPrefs>('GET', '/api/v1/me/community/channels');
  }

  async saveChannelPrefs(payload: { games: number[]; platforms: string[] }): Promise<CommunityChannelPrefs> {
    return this.request<CommunityChannelPrefs>('PUT', '/api/v1/me/community/channels', {
      body: payload,
    });
  }

  async getChannelSubscribers(scope: { game?: number; platform?: string }): Promise<{ account_ids: string[] }> {
    const params = new URLSearchParams();
    if (typeof scope.game === 'number' && scope.game > 0) {
      params.set('game', String(scope.game));
    } else if (scope.platform) {
      params.set('platform', scope.platform);
    }
    return this.request<{ account_ids: string[] }>(
      'GET',
      `/api/v1/me/community/channels/subscribers?${params.toString()}`,
    );
  }

  // ── Community Channels, News, Mentions, Lobbies, Reports ──────────────────

  async draftChannelReply(channel: string, post: number) {
    return this.request<{ result: string }>('POST', '/api/v1/me/community', {
      body: { action: 'draft_reply', channel, post },
    });
  }

  async community(cmd: Record<string, unknown>): Promise<CommunitySnapshot> {
    return this.request<CommunitySnapshot>('POST', '/api/v1/me/community', { body: cmd });
  }

  async getNews(): Promise<{ items: any[]; rules?: any }> {
    return this.request('GET', '/api/v1/me/community/news');
  }

  async getMentions(opts: { offset?: number; unread?: boolean; private?: boolean } = {}): Promise<{
    mentions: MentionItem[];
    more?: boolean;
  }> {
    const params = new URLSearchParams();
    params.set('private', opts.private === false ? '0' : '1');
    if (opts.offset) params.set('offset', String(opts.offset));
    if (opts.unread) params.set('unread', '1');
    return this.request('GET', `/api/v1/me/community/mentions?${params.toString()}`);
  }

  async markMentionsRead(posts: string[]) {
    return this.request('POST', '/api/v1/me/community/mentions/read', { body: { posts } });
  }

  private pendingLobbies?: { token: string | null; request: Promise<FindPlayersSnapshot> };

  getLobbies(): Promise<FindPlayersSnapshot> {
    if (this.pendingLobbies?.token === this.token) return this.pendingLobbies.request;
    const request = this.fetchLobbies().finally(() => {
      if (this.pendingLobbies?.request === request) this.pendingLobbies = undefined;
    });
    this.pendingLobbies = { token: this.token, request };
    return request;
  }

  private async fetchLobbies(): Promise<FindPlayersSnapshot> {
    const [lobbies, status] = await Promise.allSettled([
      this.request<FindPlayersSnapshot>('POST', '/api/v1/me/community/lobbies', { body: {} }),
      this.request<{
        players_online?: number;
        networks?: Array<{ namespace: string; players: number }>;
        titles?: Array<{ title_id: string; namespace: string; players: number; name?: string }>;
      }>('GET', '/api/v1/status', { auth: false }),
    ]);

    const data: FindPlayersSnapshot =
      lobbies.status === 'fulfilled' ? { ...lobbies.value } : { games: [] };

    if (status.status === 'fulfilled' && status.value) {
      if (data.online === undefined && typeof status.value.players_online === 'number') {
        data.online = status.value.players_online;
      }
      if (!data.networks && Array.isArray(status.value.networks)) {
        const nets: Record<string, number> = {};
        for (const n of status.value.networks) {
          nets[n.namespace] = n.players;
        }
        data.networks = nets;
      }
      if (Array.isArray(status.value.titles)) {
        data.status_titles = status.value.titles;
      }
    }
    if (lobbies.status === 'rejected' && status.status === 'rejected') {
      throw lobbies.reason;
    }
    return data;
  }

  async getCatalogue(): Promise<{ items: CatalogueGame[] }> {
    const raw = await this.request<{ items?: any[] }>('GET', '/api/v1/requests?kind=title', {
      auth: Boolean(this.token),
    });
    const items: CatalogueGame[] = (raw?.items ?? [])
      .filter((r) => r && r.kind === 'title' && typeof r.id === 'number' && typeof r.name === 'string')
      .map((r) => ({
        id: r.id,
        name: r.name,
        console: String(r.console || ''),
        kind: 'title',
        art_url: typeof r.art_url === 'string' ? r.art_url : '',
        verse_url: typeof r.verse_url === 'string' ? r.verse_url : '',
        mention_tag: typeof r.mention_tag === 'string' ? r.mention_tag : undefined,
        mention_aliases: Array.isArray(r.mention_aliases) ? r.mention_aliases.map(String) : undefined,
        status: typeof r.status === 'string' ? r.status : undefined,
        backend: typeof r.backend === 'string' ? r.backend : undefined,
        category: typeof r.category === 'string' ? r.category : undefined,
        notes: typeof r.notes === 'string' ? r.notes : undefined,
        title_id: typeof r.title_id === 'string' ? r.title_id : undefined,
        title_ids: Array.isArray(r.title_ids) ? r.title_ids.map(String) : undefined,
        votable: typeof r.votable === 'boolean' ? r.votable : undefined,
        features: Array.isArray(r.features)
          ? r.features
              .filter((f: any) => f && typeof f.label === 'string')
              .map((f: any) => ({ label: f.label, supported: Boolean(f.supported) }))
          : undefined,
        features_done: typeof r.features_done === 'number' ? r.features_done : undefined,
        features_total: typeof r.features_total === 'number' ? r.features_total : undefined,
        progress: typeof r.progress === 'number' ? r.progress : undefined,
        last_updated: typeof r.last_updated === 'string' ? r.last_updated : undefined,
        votes: typeof r.votes === 'number' ? r.votes : 0,
        voted: Boolean(r.voted),
      }));
    return { items };
  }

  async voteRequest(id: number): Promise<{ id: number; votes: number; voted: boolean }> {
    return this.request('POST', `/api/v1/requests/${id}/vote`, { body: {} });
  }

  async getGameReports(vote?: {
    game: number;
    client: string;
    os: string;
    works: boolean;
  }): Promise<{ options: GameReportOption[] }> {
    return this.request('POST', '/api/v1/me/community/results', { body: vote ?? {} });
  }

  async getNetworkStatus(): Promise<NetworkStatusData> {
    const { signal, cleanup } = createTimeoutSignal(12000);
    try {
      const res = await fetch('https://status.openpak.org/api/status', {
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!res.ok) throw new OpenPakError(res.status, 'status_unavailable', 'Network status unavailable');
      return res.json();
    } finally {
      cleanup();
    }
  }

  // ── Direct Messages & Private Groups ──────────────────────────────────────

  communityThreads() {
    return this.request<{ conversations: CommunityThread[] }>('GET', '/api/v1/me/community/dms');
  }

  communityHistory(peer: string, before?: string) {
    const query = before ? '?before=' + encodeURIComponent(before) : '';
    return this.request<{ messages: CommunityDM[] }>('GET', '/api/v1/me/community/dms/' + encodeURIComponent(peer) + query);
  }

  sendCommunityDM(peer: string, body: string, nonce: string) {
    return this.request<{ message: CommunityDM }>('POST', '/api/v1/me/community/dms/' + encodeURIComponent(peer), {
      body: { body, nonce },
    });
  }

  readCommunityDM(peer: string, through: string) {
    return this.request('POST', '/api/v1/me/community/dms/' + encodeURIComponent(peer) + '/read', { body: { through } });
  }

  async getDmConversations(): Promise<{ conversations: DmConversation[] }> {
    return this.request('GET', '/api/v1/me/chat');
  }

  async getDmMessages(
    peer: string,
    opts: { after?: number; sync?: boolean; fromMention?: boolean } = {},
  ): Promise<{ messages: DirectMessage[] }> {
    const params = new URLSearchParams();
    if (opts.sync) params.set('sync', '1');
    if (opts.after) params.set('after', String(opts.after));
    if (opts.fromMention) params.set('from_mention', '1');
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request('GET', `/api/v1/me/chat/${encodeURIComponent(peer)}${qs}`);
  }

  async sendDm(
    peer: string,
    payload: {
      body: string;
      nonce?: string;
      reply_to?: number;
      filename?: string;
      attachment?: string;
    },
  ): Promise<{ message: DirectMessage }> {
    return this.request('POST', `/api/v1/me/chat/${encodeURIComponent(peer)}`, { body: payload });
  }

  async mutateDm(
    peer: string,
    messageId: number,
    action: 'edit' | 'delete' | 'pin' | 'unpin' | 'react_add' | 'react_remove',
    value = '',
  ): Promise<{ message: DirectMessage }> {
    return this.request('POST', `/api/v1/me/chat/${encodeURIComponent(peer)}/messages/${messageId}`, {
      body: { action, value },
    });
  }

  async markDmRead(peer: string, through: number) {
    return this.request('POST', `/api/v1/me/chat/${encodeURIComponent(peer)}/read`, { body: { through } });
  }

  async sendTyping(peer: string) {
    return this.request('POST', `/api/v1/me/chat/${encodeURIComponent(peer)}/typing`, { body: {} });
  }

  async chatGroups<T = any>(cmd: Record<string, unknown>): Promise<T> {
    return this.request<T>('POST', '/api/v1/me/chat-groups', { body: cmd });
  }

  async listGroups(): Promise<{ groups: PrivateGroup[] }> {
    type Summary = Omit<PrivateGroup, 'latest'> & { latest?: number | PrivateGroup['latest'] };
    const result = await this.chatGroups<{ groups?: Summary[] }>({ action: 'list' });
    return { groups: (result.groups ?? []).map(({ latest, ...group }) => ({
      ...group, latest: typeof latest === 'number' ? { id: latest } : latest,
    })) };
  }

  async getGroupHistory(
    room: string,
    opts: { before?: number; pins?: boolean; query?: string } = {},
  ): Promise<PrivateGroupHistory> {
    return this.chatGroups({ action: 'history', room, ...opts });
  }

  async downloadDmAttachment(peer: string, message: number): Promise<{ filename: string; attachment: string }> {
    return this.chatGroups({ action: 'download_dm', target: peer, message });
  }

  // ── OpenVerse ─────────────────────────────────────────────────────────────

  async verse(cmd: Record<string, unknown>): Promise<VerseFeed | any> {
    return this.request('POST', '/api/v1/me/community/verse', { body: cmd });
  }

  async verseUpload(cmd: Record<string, unknown>, file: File): Promise<any> {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(cmd));
    let binary = '';
    for (let i = 0; i < jsonBytes.length; i++) {
      binary += String.fromCharCode(jsonBytes[i]);
    }
    // Backend decodes X-OpenVerse-Post with Go's base64.URLEncoding (padded URL-safe Base64).
    const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_');

    let contentType = file.type;
    if (!contentType || contentType === 'application/octet-stream') {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.mp4')) contentType = 'video/mp4';
      else if (lower.endsWith('.gif')) contentType = 'image/gif';
      else if (lower.endsWith('.png')) contentType = 'image/png';
      else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) contentType = 'image/jpeg';
      else contentType = 'application/octet-stream';
    }

    return this.request('POST', '/api/v1/me/community/verse', {
      rawBody: file,
      headers: {
        'Content-Type': contentType,
        'X-OpenVerse-Post': encoded,
      },
    });
  }

  // ── Voice & Video Calls ───────────────────────────────────────────────────

  async getCurrentGameVoice(): Promise<{ room?: VoiceRoom; max_members?: number }> {
    return this.request('GET', '/api/v1/me/voice');
  }

  async getPublicVoiceRooms(): Promise<{ rooms: VoiceRoom[] }> {
    return this.request('GET', '/api/v1/me/voice/rooms');
  }

  async createVoiceRoom(listed = false): Promise<{ room: VoiceRoom }> {
    return this.request('POST', `/api/v1/me/voice/rooms${listed ? '?listed=true' : ''}`, { body: {} });
  }

  async lookupVoiceRoom(code: string): Promise<{ room: VoiceRoom; ringing?: boolean }> {
    return this.request('GET', `/api/v1/me/voice/rooms/${encodeURIComponent(code)}`);
  }

  async startConversationCall(target: { peer?: string; group?: string; start: boolean }): Promise<{
    room: VoiceRoom;
  }> {
    return this.request('POST', '/api/v1/me/voice/call', { body: target });
  }

  async declineVoiceCall(code: string) {
    return this.request('POST', `/api/v1/me/voice/rooms/${encodeURIComponent(code)}/decline`, { body: {} });
  }

  async getCallHistory(): Promise<{ calls: CallHistoryEntry[] }> {
    return this.request('GET', '/api/v1/me/voice/history');
  }

  async clearCallHistory() {
    return this.request('DELETE', '/api/v1/me/voice/history');
  }

  voiceWsUrl(code: string, answer = false): string {
    const wsBase = this.baseUrl.replace(/^http/, 'ws');
    return `${wsBase}/api/v1/me/voice/ws?code=${encodeURIComponent(code)}${answer ? '&answer=1' : ''}`;
  }

  liveWsUrl(): string {
    const wsBase = this.baseUrl.replace(/^http/, 'ws');
    return `${wsBase}/api/v1/me/live`;
  }

  // ── Staff Tools & Player Support Tickets ──────────────────────────────────

  async getPlayerTickets(): Promise<{ tickets: PlayerTicket[]; categories: string[]; attachments?: boolean }> {
    return this.request('GET', '/api/v1/me/tickets');
  }

  async getPlayerTicket(id: number): Promise<PlayerTicket> {
    return this.request('GET', `/api/v1/me/tickets/${id}`);
  }

  async suggestTicket(body: { subject: string; category: string; message: string }) {
    return this.request<{answer: string; guide: string}>('POST', '/api/v1/me/tickets/suggest', { body });
  }

  async createPlayerTicket(payload: { subject: string; category: string; message: string; file?: File }) {
    if (payload.file) {
      const fd = new FormData();
      fd.append('subject', payload.subject);
      fd.append('category', payload.category);
      fd.append('message', payload.message);
      fd.append('attachment', payload.file);
      return this.request('POST', '/api/v1/me/tickets', { rawBody: fd });
    }
    return this.request('POST', '/api/v1/me/tickets', {
      body: { subject: payload.subject, category: payload.category, message: payload.message },
    });
  }

  async replyPlayerTicket(id: number, message: string, file?: File) {
    if (file) {
      const fd = new FormData();
      fd.append('message', message);
      fd.append('attachment', file);
      return this.request('POST', `/api/v1/me/tickets/${id}/messages`, { rawBody: fd });
    }
    return this.request('POST', `/api/v1/me/tickets/${id}/messages`, { body: { message } });
  }

  async staffTickets<T = any>(cmd: {
    action: 'list' | 'view' | 'reply' | 'personal_reply' | 'note' | 'close' | 'reopen' | 'draft' | 't3' | 't3_status';
    status?: string;
    id?: number;
    message?: string;
    note?: string;
  }): Promise<T> {
    return this.request<T>('POST', '/api/v1/me/community/staff/tickets', { body: cmd });
  }

  async searchGifs(query = '', page = 1, signal?: AbortSignal): Promise<GifSearchResponse> {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim().slice(0, 80));
    if (page > 1) params.set('page', String(page));
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<GifSearchResponse>('GET', `/api/v1/me/community/gifs${qs}`, { signal });
  }

  async fetchGifAsFile(item: GifItem): Promise<File> {
    const url = this.mediaUrl(item.gif_url);
    if (!url) throw new OpenPakError(400, 'invalid_gif_url', 'Invalid GIF link');
    const res = await fetch(url);
    if (!res.ok) throw new OpenPakError(res.status, 'gif_fetch_failed', 'Could not load GIF');
    const blob = await res.blob();
    const safeSlug =
      (item.id || 'clip')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'clip';
    return new File([blob], `gif-${safeSlug}.gif`, { type: 'image/gif' });
  }

  async listStaffTickets(status: 'open' | 'waiting' | 'closed'): Promise<{ tickets: StaffTicketSummary[] }> {
    return this.staffTickets({ action: 'list', status });
  }

  async viewStaffTicket(id: number): Promise<StaffTicketDetail> {
    return this.staffTickets({ action: 'view', id });
  }

  async getStaffLogs(): Promise<{ events: StaffLogEvent[]; unavailable?: string[] }> {
    return this.request('POST', '/api/v1/me/community/staff/logs', { body: {} });
  }

  // ── Original OpenPak App Features ─────────────────────────────────────────

  async getInvitations(): Promise<{ invitations: GameInvitation[] }> {
    return this.request('GET', '/api/v1/me/invitations');
  }

  async declineInvitation(invitationId: string): Promise<{ declined: boolean }> {
    return this.request('POST', '/api/v1/me/invitations/decline', {
      body: { invitation_id: invitationId },
    });
  }

  async getSaves(): Promise<{ saves: CloudSaveGame[]; usage: SaveUsage }> {
    return this.request('GET', '/api/v1/me/saves');
  }

  async downloadSaveVersion(id: number): Promise<Blob> {
    const res = await fetch(`${this.baseUrl}/api/v1/me/saves/versions/${id}`, {
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : {},
    });
    if (!res.ok) throw new OpenPakError(res.status, 'save_download_failed', 'Could not download save backup');
    return res.blob();
  }

  async restoreSaveVersion(id: number): Promise<void> {
    await this.request('POST', `/api/v1/me/saves/versions/${id}/restore`, { body: {} });
  }

  async deleteSaveVersion(id: number): Promise<void> {
    await this.request('DELETE', `/api/v1/me/saves/versions/${id}`);
  }

  async deleteSaveTitle(platform: string, titleId: string): Promise<{ deleted: number }> {
    return this.request(
      'DELETE',
      `/api/v1/me/saves/${encodeURIComponent(platform)}/${encodeURIComponent(titleId)}`,
    );
  }

  async getSavesStorage(): Promise<SaveStorageStatus> {
    return this.request('GET', '/api/v1/me/saves/storage');
  }

  async getSavesStorageKinds(): Promise<Record<string, boolean>> {
    return this.request('GET', '/api/v1/me/saves/storage/kinds');
  }

  async getSavesStorageOAuthUrl(provider: string): Promise<{ url: string }> {
    return this.request('GET', `/api/v1/me/saves/storage/oauth/${encodeURIComponent(provider)}/url`);
  }

  async startNextcloudStorage(server: string): Promise<{ login_url: string; flow_token: string }> {
    return this.request('POST', '/api/v1/me/saves/storage/nextcloud/start', { body: { server } });
  }

  async pollNextcloudStorage(flowToken: string): Promise<{ status: string; storage?: SaveStorageStatus }> {
    return this.request('POST', '/api/v1/me/saves/storage/nextcloud/poll', { body: { flow_token: flowToken } });
  }

  async putSavesStorage(cfg: Record<string, unknown>): Promise<{ storage: SaveStorageStatus; warning?: string }> {
    return this.request('PUT', '/api/v1/me/saves/storage', { body: cfg });
  }

  async disconnectSavesStorage(): Promise<void> {
    await this.request('DELETE', '/api/v1/me/saves/storage');
  }

  async moveSavesStorage(): Promise<{ move_state: string }> {
    return this.request('POST', '/api/v1/me/saves/storage/move', { body: {} });
  }

  async getRewards(): Promise<RewardsSnapshot> {
    return this.request('GET', '/api/v1/me/rewards');
  }

  async claimReward(mission: string, period: string): Promise<{ points: number }> {
    return this.request('POST', '/api/v1/me/rewards/claim', { body: { mission, period } });
  }

  async redeemReward(item: string, idempotencyKey: string): Promise<void> {
    await this.request('POST', '/api/v1/me/rewards/redeem', {
      body: { item },
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  async equipReward(slot: string, item: string): Promise<void> {
    await this.request('POST', '/api/v1/me/rewards/equip', { body: { slot, item } });
  }

  async getEquippedTheme(): Promise<import('./types').ShopThemeTokens | null> {
    const res = await this.request<{ theme?: import('./types').ShopThemeTokens | null }>(
      'GET',
      '/api/v1/me/rewards/theme',
      { signOutOn401: false },
    );
    return res?.theme ?? null;
  }

  async getShopTheme(id: string): Promise<import('./types').ShopThemeTokens | null> {
    const res = await this.request<import('./types').ShopThemeTokens>(
      'GET',
      `/themes/${encodeURIComponent(id)}`,
      { auth: false, signOutOn401: false },
    );
    return res && res.id ? res : null;
  }

  async saveRewardsSettings(payload: { showcase: boolean; paused: boolean }): Promise<void> {
    await this.request('POST', '/api/v1/me/rewards/settings', { body: payload });
  }

  async getPlayActivity(): Promise<PlayActivityData> {
    return this.request('GET', '/api/v1/me/activity');
  }

  async getAchievements(): Promise<{ games: import("./types").AchievementGame[] }> {
    return this.request("GET", "/api/v1/me/achievements");
  }

  async getTrophies(): Promise<CompanionCard> {
    return this.request('GET', '/api/v1/me/trophies');
  }

  async getRankedGames(): Promise<{ games: RankedGame[] }> {
    return this.request('GET', '/api/v1/rankings', { auth: Boolean(this.token) });
  }

  async getRankings(slug: string, board?: string, offset = 0): Promise<RankingPageData> {
    const params = new URLSearchParams();
    if (board) params.set('board', board);
    if (offset > 0) params.set('offset', String(offset));
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request('GET', `/api/v1/rankings/${encodeURIComponent(slug)}${qs}`, {
      auth: Boolean(this.token),
    });
  }

  async getDiscordLink(): Promise<DiscordLinkStatus> {
    return this.request('GET', '/api/v1/me/discord');
  }

  async unlinkDiscord(): Promise<void> {
    await this.request('DELETE', '/api/v1/me/discord');
  }

  async getConsolePassword(): Promise<ConsolePasswordStatus> {
    return this.request('GET', '/api/v1/me/wiiu/console-password');
  }

  async setConsolePassword(payload: {
    current_password: string;
    console_password: string;
    code?: string;
  }): Promise<ConsolePasswordStatus> {
    return this.request('POST', '/api/v1/me/wiiu/console-password', { body: payload });
  }
}
