import { InterfaceText } from '../i18n/interfaceText';
import { mobileCompanion, companionLayout, companionDestination, visibleMention } from '../state/mobileCompanion';
import { embeddedStaff, openStaff } from '../state/staffHandoff';
import { useGameActivity } from '../hooks/useGameActivity';
import type { FindPlayersSnapshot } from '../api/types';
import { App as CapApp } from '@capacitor/app';
import { disablePush, pushStatus } from '../platform/mobilePush';
import { inboxSnapshot, localRoute, mentionText, unreadNotification } from '../platform/notificationRoutes';
import { resolveMentionDestination } from '../utils/mentions';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { OpenPakClient, type LoginResult } from '../api/client';
import { LiveSocket, type LiveEvent } from '../api/live';
import { isDemoMode } from '../api/demoMode';
import { clearStaffDrafts } from './staffDrafts';
import { clearChannelDrafts } from '../views/ChannelView';
import { clearDmSessionCaches } from './dmSession';
import { createPanelApi } from '../api/adapter';
import type {
  Account,
  AppRoute,
  BlockedAccount,
  CatalogueGame,
  CommunityChannel,
  CommunityMember,
  CommunitySnapshot,
  DmConversation,
  Friend,
  GameAudience,
  GameInvitation,
  LayoutPreferences,
  MentionItem,
  NetworkStatusData,
  PresenceMode,
  PrivateGroup,
  RewardsSnapshot,
  ShopThemeTokens,
  StaffLogEvent,
} from '../api/types';
import { loadLanguage, resolveLanguage, translate, type ResolvedLanguage, type TranslationKey, type TranslationParams } from '../i18n';
import { platformBridge } from '../platform/bridge';
import { applyShopTheme } from '../styles/shopTheme';

const DEFAULT_PREFS: LayoutPreferences = {
  theme: 'dark',
  language: 'auto',
  navCollapsed: false,
  membersOpen: true,
  shortcutsCollapsed: false,
  collapsedSections: {},
  subscribedGames: [],
  subscribedPlatforms: [],
  pinnedRailGames: [],
  pinnedRailPlatforms: [],
  subscribedChannels: [],
  desktopNotifications: true,
  pttKey: '',
  audioInputId: '',
  audioOutputId: '',
};

const DEMO_DEFAULT_PREFS: LayoutPreferences = {
  ...DEFAULT_PREFS,
  subscribedGames: [29, 42],
  subscribedPlatforms: ['switch', 'wii-u'],
  pinnedRailGames: [],
  pinnedRailPlatforms: [],
  subscribedChannels: [],
};

function normalizeGameIds(list: number[]): number[] {
  const out: number[] = [];
  for (const raw of list) {
    if (Number.isInteger(raw) && raw > 0 && !out.includes(raw)) {
      out.push(raw);
    }
  }
  return out;
}

function normalizePlatformSlugs(list: string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const trimmed = (raw || '').trim().toLowerCase();
    const slug =
      trimmed === 'wiiu' ? 'wii-u' : trimmed === 'xbox360' || trimmed === 'x360' ? 'xbox-360' : trimmed;
    if (slug && !out.includes(slug)) {
      out.push(slug);
    }
  }
  return out;
}

const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

export interface OwnedShopTheme {
  id: string;
  name: string;
  equipped?: boolean;
}

export function countDownServices(status: NetworkStatusData | null | undefined): number {
  if (!status) return 0;
  let down = 0;
  let hasRows = false;
  for (const net of status.Networks ?? []) {
    for (const cat of net.Cats ?? []) {
      for (const row of cat.Rows ?? []) {
        hasRows = true;
        if (!row.Up) down += 1;
      }
    }
  }
  if (hasRows) return down;
  const fallback = Number(status.Down ?? 0);
  return Number.isFinite(fallback) && fallback > 0 ? Math.trunc(fallback) : 0;
}

interface LogsWatermark {
  maxAtMs: number;
  keysAtMax: string[];
}

function staffLogsStorageKey(accountId: string): string {
  return `openpak.staffLogsLastSeen.${accountId}`;
}

function staffLogEventMs(ev: StaffLogEvent): number {
  const parsed = Date.parse(ev.at);
  return Number.isFinite(parsed) ? parsed : 0;
}

function staffLogEventKey(ev: StaffLogEvent): string {
  return `${ev.at}|${ev.kind}|${ev.message}`;
}

function readLogsWatermark(accountId?: string | null): LogsWatermark | null {
  if (!accountId) return null;
  try {
    const raw = localStorage.getItem(staffLogsStorageKey(accountId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.maxAtMs === 'number' &&
      Number.isFinite(parsed.maxAtMs) &&
      Array.isArray(parsed.keysAtMax)
    ) {
      return {
        maxAtMs: parsed.maxAtMs,
        keysAtMax: parsed.keysAtMax.filter((k: unknown): k is string => typeof k === 'string'),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLogsWatermark(accountId: string, watermark: LogsWatermark): void {
  try {
    localStorage.setItem(staffLogsStorageKey(accountId), JSON.stringify(watermark));
  } catch {
    // ignore storage quota errors
  }
}

export function buildStaffLogsWatermark(events: StaffLogEvent[]): LogsWatermark | null {
  if (events.length === 0) return null;
  let maxAtMs = -Infinity;
  for (const ev of events) {
    const ms = staffLogEventMs(ev);
    if (ms > maxAtMs) maxAtMs = ms;
  }
  const keysAtMax: string[] = [];
  for (const ev of events) {
    if (staffLogEventMs(ev) === maxAtMs) {
      const k = staffLogEventKey(ev);
      if (!keysAtMax.includes(k)) keysAtMax.push(k);
    }
  }
  return { maxAtMs, keysAtMax };
}

export function countUnseenStaffLogs(events: StaffLogEvent[], watermark: LogsWatermark | null): number {
  if (events.length === 0) return 0;
  if (watermark === null) return events.length;
  let count = 0;
  for (const ev of events) {
    const ms = staffLogEventMs(ev);
    if (ms > watermark.maxAtMs) {
      count += 1;
    } else if (ms === watermark.maxAtMs && !watermark.keysAtMax.includes(staffLogEventKey(ev))) {
      count += 1;
    }
  }
  return count;
}

export interface ProfilePopoverTarget {
  accountId: string;
  fallbackHandle?: string;
  fallbackAvatarUrl?: string | null;
  role?: string;
  status?: string;
  game?: string;
  gameActivity?: string;
  console?: string;
}

export interface AppContextValue {
  client: OpenPakClient;
  panelApi: (command: string, data?: unknown) => Promise<any>;
  isDemo: boolean;
  booting: boolean;
  retryBoot: (() => void) | null;
  conversationsStale: boolean;
  account: Account | null;
  liveConnected: boolean;
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  prefs: LayoutPreferences;
  updatePrefs: (patch: Partial<LayoutPreferences>) => void;
  lang: ResolvedLanguage;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  channels: CommunityChannel[];
  gameUnreads: Record<number, number>;
  roles: string[];
  snapshot: CommunitySnapshot | null;
  catalogue: CatalogueGame[];
  friends: Friend[];
  incomingRequests: Friend[];
  outgoingRequests: Friend[];
  blocked: BlockedAccount[];
  invitations: GameInvitation[];
  rewardsReadyCount: number;
  equippedTitle: string | null;
  equippedBadge: { id?: string; name?: string; img?: string } | null;
  ownedThemes: OwnedShopTheme[];
  switchingTheme: boolean;
  selectShopTheme: (themeId: string) => Promise<void>;
  refreshRewards: () => Promise<void>;
  syncRewardsSnapshot: (
    snap: Pick<RewardsSnapshot, 'ready' | 'badge'> & Partial<Pick<RewardsSnapshot, 'mine' | 'slots'>>,
  ) => void;
  equippedTheme: ShopThemeTokens | null;
  previewTheme: ShopThemeTokens | null;
  setPreviewTheme: (theme: ShopThemeTokens | null) => void;
  refreshTheme: () => Promise<void>;
  serviceAlertCount: number;
  refreshServiceAlerts: () => Promise<void>;
  syncNetworkStatus: (status: NetworkStatusData) => void;
  staffLogsUnreadCount: number;
  refreshStaffLogs: () => Promise<void>;
  markStaffLogsSeen: (events?: StaffLogEvent[]) => void;
  staffOpenTicketsCount: number;
  refreshStaffTicketsCount: () => Promise<void>;
  syncStaffTicketsCount: (openCount: number) => void;
  dmConversations: DmConversation[];
  groups: PrivateGroup[];
  mentions: MentionItem[];
  mentionAlert: MentionItem | null;
  dismissMentionAlert: () => void;
  members: CommunityMember[];
  presenceMode: PresenceMode;
  effectiveStatus: string;
  isIdle: boolean;
  gameAudience: GameAudience;
  typingPeers: Record<string, number>;
  activeRoomCount: number;
  gameActivity: ReturnType<typeof useGameActivity>;
  unreadTotal: number;
  dmUnreadTotal: number;
  mentionUnreadTotal: number;
  isStaff: boolean;
  canManageTickets: boolean;
  profilePopover: ProfilePopoverTarget | null;
  setProfilePopover: (target: ProfilePopoverTarget | null) => void;
  quickSwitcherOpen: boolean;
  setQuickSwitcherOpen: (open: boolean) => void;
  preferencesOpen: boolean;
  setPreferencesOpen: (open: boolean) => void;
  preferencesTab: string | null;
  openPreferences: (tab?: string) => void;
  cataloguePickerMode: 'games' | 'platforms' | 'channels' | 'rail' | null;
  setCataloguePickerMode: (mode: 'games' | 'platforms' | 'channels' | 'rail' | null) => void;
  mobileDrawerOpen: boolean;
  setMobileDrawerOpen: (open: boolean) => void;
  incomingRing: { code: string; receivedAt: number } | null;
  clearIncomingRing: () => void;
  signIn: (email: string, password: string, persist?: boolean) => Promise<LoginResult>;
  completeTwoFactor: (challenge: string, code: string, persist?: boolean) => Promise<void>;
  restoreAndSignIn: (email: string, password: string, persist?: boolean) => Promise<LoginResult>;
  signOut: () => Promise<void>;
  setPresence: (mode: PresenceMode) => Promise<void>;
  setGameAudience: (audience: GameAudience) => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshCommunity: (channel?: string) => Promise<void>;
  syncCommunityChannels: (nextChannels: CommunityChannel[]) => void;
  clearChannelUnread: (channelName: string) => void;
  clearGameUnread: (gameId: number) => void;
  refreshFriends: () => Promise<void>;
  refreshInvitations: () => Promise<void>;
  refreshDmsAndGroups: () => Promise<void>;
  refreshMentions: () => Promise<void>;
  markAllRead: () => Promise<void>;
  toggleSubscribedGame: (gameId: number) => void;
  toggleSubscribedPlatform: (slug: string) => void;
  togglePinnedRailGame: (gameId: number) => void;
  togglePinnedRailPlatform: (slug: string) => void;
  toggleSubscribedChannel: (slug: string) => void;
  subscribeLive: (fn: (ev: LiveEvent) => void) => () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  children,
  clientOverride,
}: {
  children: ReactNode;
  clientOverride?: OpenPakClient;
}) {
  const isDemo = Boolean(clientOverride) || isDemoMode();
  const [account, setAccount] = useState<Account | null>(null);
  const [bootFailed, setBootFailed] = useState(false);
  const [bootAttempt, setBootAttempt] = useState(0);
  const retryBoot = useCallback(() => {
    setBootFailed(false);
    setBooting(true);
    setBootAttempt((n) => n + 1);
  }, []);
  const [conversationsStale, setConversationsStale] = useState(false);
  const conversationSeq = useRef(0);
  const [booting, setBooting] = useState(true);
  const [liveConnected, setLiveConnected] = useState(false);
  const [route, setRouteState] = useState<AppRoute>(() => mobileCompanion() ? { kind: 'companion', page: 'home' } : { kind: 'updates' });
  const [prefs, setPrefs] = useState<LayoutPreferences>(() => (isDemo ? DEMO_DEFAULT_PREFS : DEFAULT_PREFS));

  const [snapshot, setSnapshot] = useState<CommunitySnapshot | null>(null);
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [gameUnreads, setGameUnreads] = useState<Record<number, number>>({});
  const [roles, setRoles] = useState<string[]>([]);
  const [catalogue, setCatalogue] = useState<CatalogueGame[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<Friend[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<Friend[]>([]);
  const [blocked, setBlocked] = useState<BlockedAccount[]>([]);
  const [invitations, setInvitations] = useState<GameInvitation[]>([]);
  const [rewardsReadyCount, setRewardsReadyCount] = useState(0);
  const [equippedTitle, setEquippedTitle] = useState<string | null>(null);
  const [equippedBadge, setEquippedBadge] = useState<{ id?: string; name?: string; img?: string } | null>(null);
  const [ownedThemes, setOwnedThemes] = useState<OwnedShopTheme[]>([]);
  const [switchingTheme, setSwitchingTheme] = useState(false);
  const [serviceAlertCount, setServiceAlertCount] = useState(0);
  const [staffLogsUnreadCount, setStaffLogsUnreadCount] = useState(0);
  const [staffOpenTicketsCount, setStaffOpenTicketsCount] = useState(0);
  const [equippedTheme, setEquippedTheme] = useState<ShopThemeTokens | null>(() => {
    try {
      const raw = localStorage.getItem('openpak.equippedTheme');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed.id === 'string' ? parsed : null;
    } catch {
      return null;
    }
  });
  const [previewTheme, setPreviewTheme] = useState<ShopThemeTokens | null>(null);
  const [sharedUnread, setSharedUnread] = useState(0);
  const [dmConversations, setDmConversations] = useState<DmConversation[]>([]);
  const [groups, setGroups] = useState<PrivateGroup[]>([]);
  const [mentions, setMentions] = useState<MentionItem[]>([]);
  const [mentionAlert, setMentionAlert] = useState<MentionItem | null>(null);
  const [members, setMembers] = useState<CommunityMember[]>([]);

  const [presenceMode, setPresenceMode] = useState<PresenceMode>('online');
  const [gameAudience, setGameAudienceState] = useState<GameAudience>('community');
  const [isIdle, setIsIdle] = useState(false);
  const [typingPeers, setTypingPeers] = useState<Record<string, number>>({});
  const [roomSnapshot, setRoomSnapshot] = useState<FindPlayersSnapshot | null>(null);
  const [activeRoomCount, setActiveRoomCount] = useState(0);

  const [profilePopover, setProfilePopover] = useState<ProfilePopoverTarget | null>(null);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpenState] = useState(false);
  const [preferencesTab, setPreferencesTab] = useState<string | null>(null);

  const setPreferencesOpen = useCallback((open: boolean) => {
    setPreferencesOpenState(open);
    if (!open) setPreferencesTab(null);
  }, []);

  const openPreferences = useCallback((tab?: string) => {
    setPreferencesTab(tab ?? null);
    setPreferencesOpenState(true);
  }, []);
  const [cataloguePickerMode, setCataloguePickerMode] = useState<'games' | 'platforms' | 'channels' | 'rail' | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [incomingRing, setIncomingRing] = useState<{ code: string; receivedAt: number } | null>(null);

  const liveRef = useRef<LiveSocket | null>(null);
  const liveListenersRef = useRef<Set<(ev: LiveEvent) => void>>(new Set());
  const liveConnectedRef = useRef(false);
  liveConnectedRef.current = liveConnected;
  const sessionEpochRef = useRef(0);
  const catalogueRef = useRef<CatalogueGame[]>([]);
  catalogueRef.current = catalogue;
  const accountRef = useRef<Account | null>(null);
  accountRef.current = account;
  const idleRef = useRef(false);
  idleRef.current = isIdle;
  const presenceModeRef = useRef<PresenceMode>('online');
  presenceModeRef.current = presenceMode;
  const prefsRef = useRef<LayoutPreferences>(isDemo ? DEMO_DEFAULT_PREFS : DEFAULT_PREFS);
  prefsRef.current = prefs;
  const channelPrefsSeqRef = useRef(0);
  const [inboxOwner, setInboxOwner] = useState<string | null>(null);
  const previousInbox = useRef<{ owner: string; inbox: ReturnType<typeof inboxSnapshot> } | null>(null);
  const knownMentionPostsRef = useRef<Set<string> | null>(null);
  const mentionAlertTimerRef = useRef<number | null>(null);
  const routeRef = useRef<AppRoute>(route);
  routeRef.current = route;
  const latestStaffLogsRef = useRef<StaffLogEvent[]>([]);

  const dismissMentionAlert = useCallback(() => {
    if (mentionAlertTimerRef.current !== null) {
      window.clearTimeout(mentionAlertTimerRef.current);
      mentionAlertTimerRef.current = null;
    }
    setMentionAlert(null);
  }, []);

  const demoRequested = !clientOverride && isDemoMode();
  const [demoClient, setDemoClient] = useState<OpenPakClient | null>(null);
  const resetSessionRef = useRef<() => Promise<void>>(async () => {});
  const handleUnauthorized = useCallback(() => {
    void resetSessionRef.current();
  }, []);

  useEffect(() => {
    if (!demoRequested || demoClient) return;
    let alive = true;
    if (import.meta.env.DEV) {
      void import('../api/mock').then(({ DemoOpenPakClient }) => {
        if (!alive) return;
        const demo = new DemoOpenPakClient();
        demo.onUnauthorized = handleUnauthorized;
        setDemoClient(demo);
      });
    }
    return () => {
      alive = false;
    };
  }, [demoClient, demoRequested, handleUnauthorized]);

  const client = useMemo(() => {
    if (clientOverride) {
      clientOverride.onUnauthorized = handleUnauthorized;
      return clientOverride;
    }
    if (demoClient) {
      demoClient.onUnauthorized = handleUnauthorized;
      return demoClient;
    }
    return new OpenPakClient({ onUnauthorized: handleUnauthorized });
  }, [clientOverride, demoClient, handleUnauthorized]);

  const resetSession = useCallback(async () => {
    liveRef.current?.stop();
    void disablePush(client);
    sessionEpochRef.current += 1;
    channelPrefsSeqRef.current += 1;
    knownMentionPostsRef.current = null;
    dismissMentionAlert();
    client.setToken(null);
    clearDmSessionCaches(accountRef.current?.account_id);
    clearStaffDrafts();
    clearChannelDrafts(accountRef.current?.account_id);
    accountRef.current = null;
    prefsRef.current = { ...prefsRef.current, subscribedGames: [], subscribedPlatforms: [] };
    setPrefs((prev) => ({ ...prev, subscribedGames: [], subscribedPlatforms: [] }));
    setAccount(null);
    setInboxOwner(null);
    setBootFailed(false);
    setConversationsStale(false);
    setIncomingRing(null);
    setTypingPeers({});
    setRouteState(mobileCompanion() ? { kind: 'companion', page: 'home' } : { kind: 'updates' });
    setChannels([]);
    setGameUnreads({});
    setSnapshot(null);
    setRoles([]);
    setFriends([]);
    setRoomSnapshot(null);
    setActiveRoomCount(0);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setBlocked([]);
    setInvitations([]);
    setRewardsReadyCount(0);
    setSharedUnread(0);
    setDmConversations([]);
    setGroups([]);
    setMentions([]);
    setMembers([]);
    setEquippedTheme(null);
    setPreviewTheme(null);
    setEquippedTitle(null);
    setEquippedBadge(null);
    setOwnedThemes([]);
    setServiceAlertCount(0);
    setStaffLogsUnreadCount(0);
    setStaffOpenTicketsCount(0);
    latestStaffLogsRef.current = [];
    setPreferencesOpenState(false);
    setPreferencesTab(null);
    setProfilePopover(null);
    setQuickSwitcherOpen(false);
    setCataloguePickerMode(null);
    try { localStorage.removeItem('openpak.equippedTheme'); } catch {}
    await platformBridge.clearToken();
  }, [client, dismissMentionAlert]);

  resetSessionRef.current = resetSession;

  const panelApi = useMemo(() => createPanelApi(client, () => catalogueRef.current), [client]);

  const setRoute = useCallback((next: AppRoute) => {
    if (!embeddedStaff() && (next.kind === 'staff' || (next.kind === 'channel' && next.channel === 'staff'))) {
      void openStaff(next.kind === 'staff' ? next.tool : 'staff-chat');
      return;
    }
    setRouteState(mobileCompanion() ? companionDestination(next) : next);
    setMobileDrawerOpen(false);
  }, []);

  const requestedLang = resolveLanguage(prefs.language);
  const [lang, setLang] = useState<ResolvedLanguage>('en');
  useEffect(() => {
    let active = true;
    const load = () => {
      void loadLanguage(requestedLang).then(() => {
        if (active) setLang(requestedLang);
      }).catch(() => {
        if (active) setLang('en');
      });
    };
    load();
    window.addEventListener('online', load);
    return () => {
      active = false;
      window.removeEventListener('online', load);
    };
  }, [requestedLang]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('high-contrast', Boolean(prefs.highContrast));
    root.classList.toggle('reduce-motion', Boolean(prefs.reduceMotion));
    root.classList.toggle('compact-messages', Boolean(prefs.compactMessages));
    root.dataset.messageSize = prefs.messageSize ?? 'standard';
    return () => {
      root.classList.remove('high-contrast', 'reduce-motion', 'compact-messages');
      delete root.dataset.messageSize;
    };
  }, [prefs.highContrast, prefs.reduceMotion, prefs.compactMessages, prefs.messageSize]);
  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(lang, key, params),
    [lang],
  );

  const playerTheme = !mobileCompanion() && !!account && route.kind !== 'staff' && companionLayout(route, prefs);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', prefs.theme === 'dark');
    root.classList.toggle('light', prefs.theme === 'light');
    root.lang = lang;
    applyShopTheme(playerTheme ? previewTheme ?? equippedTheme : null, prefs.theme);
  }, [equippedTheme, lang, prefs.theme, previewTheme, playerTheme]);

  const updatePrefs = useCallback((patch: Partial<LayoutPreferences>) => {
    if (mobileCompanion()) patch = { ...patch, companion: true };
    const immediate = { ...prefsRef.current, ...patch };
    prefsRef.current = immediate;
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      prefsRef.current = next;
      const uid = accountRef.current?.account_id;
      if (uid) {
        void platformBridge.setPrefs(`layout.${uid}`, next);
      }
      return next;
    });
  }, []);

  const loadAccountPrefs = useCallback(async (uid: string): Promise<LayoutPreferences> => {
    const base = isDemo ? DEMO_DEFAULT_PREFS : DEFAULT_PREFS;
    const saved = await platformBridge.getPrefs<Partial<LayoutPreferences>>(`layout.${uid}`);
    const next = { ...base, companion: import.meta.env.VITE_COMPANION_DEFAULT !== 'false', ...saved };
    if (mobileCompanion()) next.companion = true;
    else if (import.meta.env.VITE_COMPANION_ENABLED === 'false') next.companion = false;
    prefsRef.current = next;
    setPrefs(next);
    return next;
  }, [isDemo]);

  const refreshCommunity = useCallback(
    async (channel?: string) => {
      try {
        const epoch = sessionEpochRef.current;
        const snap = await client.community({ action: 'list', ...(channel ? { channel } : {}) });
        if (epoch !== sessionEpochRef.current) return;
        setSnapshot(snap);
        if (Array.isArray(snap.channels)) setChannels(snap.channels);
        if (snap.game_unreads && typeof snap.game_unreads === 'object') {
          const parsed: Record<number, number> = {};
          for (const [k, v] of Object.entries(snap.game_unreads)) {
            const id = Number(k);
            const count = Number(v);
            if (Number.isInteger(id) && id > 0 && Number.isFinite(count) && count > 0) {
              parsed[id] = Math.trunc(count);
            }
          }
          setGameUnreads(parsed);
        } else {
          setGameUnreads({});
        }
        if (Array.isArray(snap.roles)) setRoles(snap.roles);
      } catch {
        // Community pilot may be unavailable for some accounts
      }
    },
    [client],
  );

  const syncCommunityChannels = useCallback((nextChannels: CommunityChannel[]) => {
    if (Array.isArray(nextChannels)) setChannels(nextChannels);
  }, []);

  const clearChannelUnread = useCallback((channelName: string) => {
    const target = channelName.trim().toLowerCase();
    if (!target) return;
    setChannels((prev) =>
      prev.map((c) =>
        c.name.toLowerCase() === target ? { ...c, unread: false, unread_count: 0 } : c,
      ),
    );
  }, []);

  const clearGameUnread = useCallback((gameId: number) => {
    setGameUnreads((prev) => {
      if (!(gameId in prev)) return prev;
      const next = { ...prev };
      delete next[gameId];
      return next;
    });
  }, []);

  const friendSeq = useRef(0);
  const refreshFriends = useCallback(async () => {
    const seq = ++friendSeq.current;
    const epoch = sessionEpochRef.current;
    try {
      const [fr, req, blk] = await Promise.all([
        client.getFriends(),
        client.getFriendRequests().catch(() => ({ incoming: [], outgoing: [] })),
        client.getBlocked().catch(() => ({ blocked: [] })),
      ]);
      if (seq !== friendSeq.current || epoch !== sessionEpochRef.current) return;
      setFriends(fr.friends ?? []);
      setIncomingRequests(req.incoming ?? []);
      setOutgoingRequests(req.outgoing ?? []);
      setBlocked(blk.blocked ?? []);
    } catch {
      // ignore transient errors
    }
  }, [client]);

  const refreshDmsAndGroups = useCallback(async () => {
    const epoch = sessionEpochRef.current;
    const seq = ++conversationSeq.current;
    const [dms, groups, shared] = await Promise.allSettled([
      client.getDmConversations(),
      client.listGroups(),
      mobileCompanion() ? client.communityThreads() : null,
    ]);
    if (epoch !== sessionEpochRef.current || seq !== conversationSeq.current) return;
    setSharedUnread(shared.status === 'fulfilled' && shared.value ? shared.value.conversations.filter(t => t.unread).length : 0);
    if (dms.status === 'fulfilled') setDmConversations(dms.value.conversations ?? []);
    if (groups.status === 'fulfilled') setGroups(groups.value.groups ?? []);
    setConversationsStale(dms.status === 'rejected' || groups.status === 'rejected');
  }, [client]);

  useEffect(() => {
    if (!conversationsStale) return;
    const retry = () => void refreshDmsAndGroups();
    const timer = window.setInterval(retry, 15000);
    window.addEventListener('online', retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, [conversationsStale, refreshDmsAndGroups]);

  const refreshMentions = useCallback(async () => {
    try {
      const epoch = sessionEpochRef.current;
      const res = await client.getMentions({ private: true });
      if (epoch !== sessionEpochRef.current) return;
      const list = (res.mentions ?? []).filter(visibleMention);
      setMentions(list);
      const known = knownMentionPostsRef.current;
      if (known === null) {
        knownMentionPostsRef.current = new Set(list.map((m) => m.post));
        return;
      }
      const fresh = list.find((m) => !m.seen && !known.has(m.post));
      for (const m of list) known.add(m.post);
      if (
        fresh &&
        accountRef.current &&
        prefsRef.current.desktopNotifications &&
        presenceModeRef.current !== 'dnd'
      ) {
        const { title, body } = mentionText(fresh, prefsRef.current.notificationDetail);
        if (document.hidden) {
          void platformBridge.notify(title, body, {
            accountId: accountRef.current.account_id,
            route: resolveMentionDestination(fresh, catalogueRef.current, false).route,
          });
        } else if (routeRef.current.kind !== 'mentions') {
          setMentionAlert(fresh);
          if (mentionAlertTimerRef.current !== null) {
            window.clearTimeout(mentionAlertTimerRef.current);
          }
          mentionAlertTimerRef.current = window.setTimeout(() => {
            setMentionAlert(null);
            mentionAlertTimerRef.current = null;
          }, 6500);
        }
      }
    } catch {
      // ignore
    }
  }, [client]);

  const refreshPresence = useCallback(
    async (override?: { mode?: PresenceMode; audience?: GameAudience; idle?: boolean }) => {
      try {
        const res = await client.updatePresence({
          idle: override?.idle ?? idleRef.current,
          roster: true,
          mode: override?.mode,
          audience: override?.audience,
        });
        if (res.mode) setPresenceMode(res.mode);
        if (res.audience) setGameAudienceState(res.audience);
        if (Array.isArray(res.members)) setMembers(res.members);
      } catch {
        // ignore
      }
    },
    [client],
  );

  const refreshLobbyCount = useCallback(async () => {
    try {
      const epoch = sessionEpochRef.current;
      const data = await client.getLobbies();
      if (epoch !== sessionEpochRef.current) return;
      // Retain only public room occupancy for the Friends view.
      setRoomSnapshot({ games: (data.games ?? []).map(({ title, available, rooms }) => ({
        title, available, rooms: (rooms ?? []).filter((r) => !r.private).map((r) => ({
          capacity: r.capacity, players: r.players ?? [], open: r.open,
          has_password: Boolean(r.password || r.has_password),
        })),
      })) });
      const count = (data.games ?? []).reduce(
        (sum, g) => sum + (g.available ? (g.rooms ?? []).filter((r) => r.players?.length > 0).length : 0),
        0,
      );
      setActiveRoomCount(count);
    } catch {
      // ignore
    }
  }, [client]);

  const refreshInvitations = useCallback(async () => {
    try {
      const epoch = sessionEpochRef.current;
      const res = await client.getInvitations();
      if (epoch !== sessionEpochRef.current) return;
      setInvitations(res.invitations ?? []);
    } catch {
      // ignore
    }
  }, [client]);

  const refreshTheme = useCallback(async () => {
    if (mobileCompanion()) return;
    try {
      const epoch = sessionEpochRef.current;
      const t = await client.getEquippedTheme();
      if (epoch !== sessionEpochRef.current) return;
      setEquippedTheme(t);
      try {
        if (t) localStorage.setItem('openpak.equippedTheme', JSON.stringify(t));
        else localStorage.removeItem('openpak.equippedTheme');
      } catch {}
    } catch {
      // ignore if rewards service is unreachable
    }
  }, [client]);

  const syncRewardsSnapshot = useCallback(
    (r: Pick<RewardsSnapshot, 'ready' | 'badge'> & Partial<Pick<RewardsSnapshot, 'mine' | 'slots'>>) => {
      setRewardsReadyCount(Number(r?.ready ?? 0));
      setEquippedBadge(r?.badge ?? null);
      if (r?.slots) setEquippedTitle(r.slots.find(slot => slot.kind === 'title' && slot.id)?.name || null);
      if (Array.isArray(r?.mine)) {
        const list: OwnedShopTheme[] = [];
        for (const grp of r.mine) {
          for (const it of grp.items ?? []) {
            if (it.kind === 'theme') {
              list.push({ id: it.id, name: it.name, equipped: it.equipped });
            }
          }
        }
        setOwnedThemes(list);
      }
    },
    [],
  );

  const selectShopTheme = useCallback(
    async (themeId: string) => {
      setSwitchingTheme(true);
      try {
        await client.equipReward('theme', themeId);
        setPreviewTheme(null);
        await refreshTheme();
        setOwnedThemes((prev) => prev.map((it) => ({ ...it, equipped: it.id === themeId })));
      } finally {
        setSwitchingTheme(false);
      }
    },
    [client, refreshTheme],
  );

  const syncNetworkStatus = useCallback((status: NetworkStatusData) => {
    setServiceAlertCount(countDownServices(status));
  }, []);

  const refreshServiceAlerts = useCallback(async () => {
    try {
      const status = await client.getNetworkStatus();
      setServiceAlertCount(countDownServices(status));
    } catch {
      // ignore transient network errors
    }
  }, [client]);

  const markStaffLogsSeen = useCallback((events?: StaffLogEvent[]) => {
    const list = events ?? latestStaffLogsRef.current;
    if (events) latestStaffLogsRef.current = events;
    const uid = accountRef.current?.account_id;
    if (uid) {
      const watermark = buildStaffLogsWatermark(list) ?? { maxAtMs: Date.now(), keysAtMax: [] };
      writeLogsWatermark(uid, watermark);
    }
    setStaffLogsUnreadCount(0);
  }, []);

  const refreshStaffLogs = useCallback(async () => {
    try {
      const res = await client.getStaffLogs();
      const events = res.events ?? [];
      latestStaffLogsRef.current = events;
      if (
        routeRef.current.kind === 'staff' &&
        routeRef.current.tool === 'logs' &&
        document.visibilityState === 'visible'
      ) {
        markStaffLogsSeen(events);
        return;
      }
      setStaffLogsUnreadCount(
        countUnseenStaffLogs(events, readLogsWatermark(accountRef.current?.account_id)),
      );
    } catch {
      // ignore if staff logs are unavailable for this role
    }
  }, [client, markStaffLogsSeen]);

  const syncStaffTicketsCount = useCallback((openCount: number) => {
    setStaffOpenTicketsCount(Math.max(0, Math.trunc(Number(openCount) || 0)));
  }, []);

  const refreshStaffTicketsCount = useCallback(async () => {
    try {
      const res = await client.listStaffTickets('open');
      setStaffOpenTicketsCount((res?.tickets ?? []).length);
    } catch {
      // ignore if tickets endpoint is unavailable
    }
  }, [client]);

  const refreshRewards = useCallback(async () => {
    if (mobileCompanion()) return;
    try {
      const r = await client.getRewards();
      syncRewardsSnapshot(r);
    } catch {
      // ignore if rewards service is unreachable
    }
  }, [client, syncRewardsSnapshot]);

  const persistChannelPrefs = useCallback(
    async (games: number[], platforms: string[]) => {
      const seq = ++channelPrefsSeqRef.current;
      try {
        const saved = await client.saveChannelPrefs({ games, platforms });
        if (seq !== channelPrefsSeqRef.current || !accountRef.current) return;
        updatePrefs({
          subscribedGames: normalizeGameIds(saved.games ?? []),
          subscribedPlatforms: normalizePlatformSlugs(saved.platforms ?? []),
        });
      } catch {
        // Keep optimistic local preferences until the next server sync.
      }
    },
    [client, updatePrefs],
  );

  const syncChannelPrefs = useCallback(
    async (seedLocal?: { games: number[]; platforms: string[] }) => {
      const seq = channelPrefsSeqRef.current;
      try {
        const remote = await client.getChannelPrefs();
        if (seq !== channelPrefsSeqRef.current || !accountRef.current) return;
        if (remote.saved) {
          updatePrefs({
            subscribedGames: normalizeGameIds(remote.games ?? []),
            subscribedPlatforms: normalizePlatformSlugs(remote.platforms ?? []),
          });
          return;
        }
        const seedGames = normalizeGameIds(seedLocal?.games ?? []);
        const seedPlatforms = normalizePlatformSlugs(seedLocal?.platforms ?? []);
        if (seedGames.length > 0 || seedPlatforms.length > 0) {
          void persistChannelPrefs(seedGames, seedPlatforms);
        }
      } catch {
        // Ignore transient sync errors so offline/cached sidebar state stays usable.
      }
    },
    [client, persistChannelPrefs, updatePrefs],
  );

  const refreshAllInternal = useCallback(
    async (includeMe: boolean, syncChannels = true) => {
      const epoch = sessionEpochRef.current;
      await Promise.all([
        includeMe && client.token
          ? client
              .getMe()
              .then((me) => {
                if (client.token && epoch === sessionEpochRef.current) {
                  accountRef.current = me;
                  setAccount(me);
                }
              })
              .catch(() => {})
          : Promise.resolve(),
        refreshCommunity(),
        refreshFriends(),
        refreshInvitations(),
        refreshDmsAndGroups(),
        refreshMentions(),
        refreshPresence(),
        refreshLobbyCount(),
        refreshTheme(),
        refreshRewards(),
        syncChannels ? syncChannelPrefs() : Promise.resolve(),
        client
          .getCatalogue()
          .then((res) => setCatalogue(res.items ?? []))
          .catch(() => {}),
      ]);
    },
    [
      client,
      refreshCommunity,
      refreshDmsAndGroups,
      refreshFriends,
      refreshInvitations,
      refreshLobbyCount,
      refreshMentions,
      refreshPresence,
      refreshRewards,
      refreshTheme,
      syncChannelPrefs,
    ],
  );

  const refreshAll = useCallback(() => refreshAllInternal(true), [refreshAllInternal]);

  const hydrateSession = useCallback(
    async (token: string) => {
      const epoch = ++sessionEpochRef.current;
      setInboxOwner(null);
      client.setToken(token);
      const me = await client.getMe();
      if (epoch !== sessionEpochRef.current) return;
      accountRef.current = me;
      setAccount(me);
      const loaded = await loadAccountPrefs(me.account_id);
      if (epoch !== sessionEpochRef.current) return;
      if (loaded.companion) {
        setRouteState(current => current.kind === 'updates' ? { kind: 'companion', page: 'home' } : current);
        setMobileDrawerOpen(false);
      }
      await Promise.all([
        refreshAllInternal(false, false),
        syncChannelPrefs({
          games: loaded.subscribedGames,
          platforms: loaded.subscribedPlatforms,
        }),
      ]);
      if (epoch === sessionEpochRef.current) setInboxOwner(me.account_id);
    },
    [client, loadAccountPrefs, refreshAllInternal, syncChannelPrefs],
  );

  // Initial boot
  useEffect(() => {
    if (demoRequested && !demoClient) return;
    let alive = true;
    async function boot() {
      try {
        if (clientOverride) {
          await hydrateSession('client-override-token');
          return;
        }
        if (import.meta.env.DEV && demoRequested) {
          await hydrateSession('demo-token-468');
          return;
        }
        const saved = await platformBridge.getToken();
        if (saved && alive) {
          await hydrateSession(saved);
        }
      } catch {
        // A current 401 already resets the session in onUnauthorized.
        if (alive && client.token && !accountRef.current) setBootFailed(true);
      } finally {
        if (alive) setBooting(false);
      }
    }
    void boot();
    return () => {
      alive = false;
    };
  }, [bootAttempt, client, clientOverride, demoClient, demoRequested, hydrateSession, isDemo]);

  useEffect(() => {
    if (!bootFailed) return;
    const timer = window.setTimeout(retryBoot, 15000);
    window.addEventListener('online', retryBoot);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', retryBoot);
    };
  }, [bootFailed, retryBoot]);

  const accountId = account?.account_id ?? null;

  // Live WebSocket connection when authenticated (skip real WS in demo mode)
  useEffect(() => {
    if (!accountId || !client.token) {
      liveRef.current?.stop();
      setLiveConnected(false);
      return;
    }
    if (isDemo) {
      setLiveConnected(true);
      return;
    }
    const liveUrl = client.liveWsUrl() + (mobileCompanion() ? '?community_alerts=1' : '');
    const socket = liveRef.current ?? new LiveSocket();
    liveRef.current = socket;
    const unsubState = socket.onState(setLiveConnected);
    const unsubEv = socket.subscribe((ev) => {
      switch (ev.kind) {
        case 'ready':
          void refreshAll();
          break;
        case 'channel':
        case 'verse':
          void refreshCommunity();
          break;
        case 'channel-prefs':
          void syncChannelPrefs();
          break;
        case 'community-dm':
        case 'dm':
        case 'groups':
          void refreshDmsAndGroups();
          break;
        case 'friends':
          void refreshFriends();
          break;
        case 'mentions':
          void refreshMentions();
          break;
        case 'typing':
          setTypingPeers((prev) => ({ ...prev, [ev.peer]: Date.now() + 5000 }));
          break;
        case 'call':
          setIncomingRing({ code: ev.code, receivedAt: Date.now() });
          break;
        case 'call-stop':
          setIncomingRing((prev) => (prev?.code === ev.code ? null : prev));
          break;
      }
      for (const fn of liveListenersRef.current) fn(ev);
    });
    socket.start(liveUrl, client.token);
    // A mobile webview can resume with a half-open connection after suspension.
    let active = true;
    const resume = platformBridge.isMobile() ? CapApp.addListener('resume', () => {
      if (active && client.token && accountRef.current?.account_id === accountId) {
        socket.start(liveUrl, client.token);
      }
    }).catch(() => null) : null;
    return () => {
      active = false;
      void resume?.then((handle) => handle?.remove()).catch(() => {});
      unsubState();
      unsubEv();
      socket.stop();
    };
  }, [
    accountId,
    client,
    isDemo,
    refreshAll,
    refreshCommunity,
    refreshDmsAndGroups,
    refreshFriends,
    refreshMentions,
    syncChannelPrefs,
  ]);

  // Expire typing indicators
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTypingPeers((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        for (const [peer, until] of Object.entries(prev)) {
          if (until > now) next[peer] = until;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 1500);
    return () => window.clearInterval(timer);
  }, []);

  // Automatic 5-minute AFK idle detection + 35s presence heartbeat
  useEffect(() => {
    if (!accountId) return;
    let idleTimer: number | null = null;

    const resetIdle = () => {
      if (idleRef.current) {
        setIsIdle(false);
        void refreshPresence({ idle: false });
      }
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        setIsIdle(true);
        if (presenceModeRef.current === 'online') {
          void refreshPresence({ idle: true });
        }
      }, IDLE_TIMEOUT_MS);
    };

    resetIdle();
    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart'] as const;
    for (const ev of events) window.addEventListener(ev, resetIdle, { passive: true });
    const heartbeat = window.setInterval(() => {
      void refreshPresence();
      if (document.visibilityState === 'visible' && !liveConnectedRef.current) {
        void refreshFriends();
        void refreshCommunity();
        void refreshDmsAndGroups();
      }
    }, 35000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshCommunity();
        void refreshDmsAndGroups();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    const lobbyPulse = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshLobbyCount();
    }, 25000);

    return () => {
      for (const ev of events) window.removeEventListener(ev, resetIdle);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      window.clearInterval(heartbeat);
      window.clearInterval(lobbyPulse);
    };
  }, [accountId, refreshCommunity, refreshDmsAndGroups, refreshFriends, refreshLobbyCount, refreshPresence]);

  // Global keyboard shortcuts (Ctrl/Cmd+K quick switcher, Escape modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (accountRef.current) setQuickSwitcherOpen((o) => !o);
      } else if (e.key === 'Escape') {
        if (quickSwitcherOpen) setQuickSwitcherOpen(false);
        else if (cataloguePickerMode) setCataloguePickerMode(null);
        else if (profilePopover) setProfilePopover(null);
        else if (preferencesOpen) setPreferencesOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cataloguePickerMode, preferencesOpen, profilePopover, quickSwitcherOpen]);

  // Unread totals & tray/notification sync
  const dmUnreadTotal = useMemo(() => {
    const dmCount = dmConversations.reduce((sum, c) => sum + (c.unread || 0), 0);
    const groupCount = groups.reduce((sum, g) => sum + (g.muted ? 0 : g.unread || 0) + (g.joined ? 0 : 1), 0);
    return dmCount + groupCount + sharedUnread;
  }, [dmConversations, groups, sharedUnread]);

  const channelUnreadTotal = useMemo(() => {
    const chanCount = channels.reduce((sum, c) => {
      if (c.muted) return sum;
      if (typeof c.unread_count === 'number' && c.unread_count > 0) return sum + c.unread_count;
      return sum + (c.unread ? 1 : 0);
    }, 0);
    const gameCount = Object.values(gameUnreads).reduce(
      (sum, n) => sum + (Number.isFinite(n) && n > 0 ? n : 0),
      0,
    );
    return chanCount + gameCount;
  }, [channels, gameUnreads]);

  const mentionUnreadTotal = useMemo(
    () => mentions.filter((m) => !m.seen).length,
    [mentions],
  );

  const gameActivity = useGameActivity(accountId ?? undefined, catalogue, friends, roomSnapshot,
    prefs.gameAlerts, prefs.desktopNotifications && !booting && presenceMode !== 'dnd' && !channels.some((c) => c.app_muted),
    prefs.notificationDetail === 'type');
  const unreadTotal = dmUnreadTotal + channelUnreadTotal;
  const currentInbox = useMemo(() => mobileCompanion()
    ? inboxSnapshot(dmConversations, groups, channels.filter(c => c.name === 'updates'))
    : inboxSnapshot(dmConversations, groups, channels, gameUnreads),
    [dmConversations, groups, channels, gameUnreads]);

  useEffect(() => {
    const previous = previousInbox.current;
    previousInbox.current = accountId && inboxOwner === accountId ? { owner: accountId, inbox: currentInbox } : null;
    if (!accountId || inboxOwner !== accountId || previous?.owner !== accountId || !prefs.desktopNotifications ||
        presenceMode === 'dnd' || !document.hidden || previous.inbox === currentInbox) return;
    const alert = unreadNotification(previous.inbox, currentInbox, {
      owner: accountId, detail: prefs.notificationDetail, pushOn: pushStatus() === 'on',
      person: (id) => {
        const friend = friends.find((f) => f.account_id === id);
        return friend?.display_name || friend?.handle || members.find((m) => m.account_id === id)?.handle;
      },
      game: (id) => catalogue.find((g) => g.id === id)?.name,
    });
    if (alert) void platformBridge.notify(alert.title, alert.body, { accountId, route: alert.route });
  }, [accountId, inboxOwner, currentInbox, prefs.desktopNotifications, prefs.notificationDetail, presenceMode, friends, members, catalogue]);

  useEffect(() => platformBridge.onNotificationClick((target) => {
    const destination = localRoute(target, accountRef.current?.account_id ?? '', mobileCompanion());
    if (!destination) return;
    setPreferencesOpen(false);
    setQuickSwitcherOpen(false);
    setRoute(destination);
  }), [setPreferencesOpen, setRoute]);

  // Tray actions from Electron main process
  const markAllRead = useCallback(async () => {
    setChannels((prev) => prev.map((c) => ({ ...c, unread: false, unread_count: 0 })));
    setGameUnreads({});
    markStaffLogsSeen();
    await Promise.allSettled([
      client.community({ action: 'read_all' }),
      ...dmConversations
        .filter((c) => c.unread > 0 && c.newest?.id)
        .map((c) => client.markDmRead(c.peer, c.newest!.id)),
      ...groups
        .filter((g) => g.unread > 0 && g.latest?.id)
        .map((g) => client.chatGroups({ action: 'read', room: g.id, through: g.latest!.id })),
    ]);
    await Promise.all([refreshCommunity(), refreshDmsAndGroups()]);
  }, [client, dmConversations, groups, markStaffLogsSeen, refreshCommunity, refreshDmsAndGroups]);

  useEffect(() => {
    return platformBridge.onTrayAction((action) => {
      if (action === 'updates') setRoute({ kind: 'updates' });
      else if (action === 'dms') setRoute({ kind: 'dms' });
      else if (action === 'help') setRoute({ kind: 'channel', channel: 'help' });
      else if (action === 'voice') setRoute({ kind: 'voice' });
      else if (action === 'mark-all-read') void markAllRead();
      else if (action === 'toggle-dnd') {
        const next: PresenceMode = presenceModeRef.current === 'dnd' ? 'online' : 'dnd';
        setPresenceMode(next);
        void refreshPresence({ mode: next });
      }
    });
  }, [markAllRead, refreshPresence, setRoute]);

  const signIn = useCallback(
    async (email: string, password: string, persist = true) => {
      const res = await client.login(email, password);
      if (res.kind === 'token') {
        await platformBridge.setToken(res.token, persist);
        await hydrateSession(res.token);
      }
      return res;
    },
    [client, hydrateSession],
  );

  const restoreAndSignIn = useCallback(
    async (email: string, password: string, persist = true) => {
      const res = await client.restoreAccount(email, password);
      if (res.kind === 'token') {
        await platformBridge.setToken(res.token, persist);
        await hydrateSession(res.token);
      }
      return res;
    },
    [client, hydrateSession],
  );

  const completeTwoFactor = useCallback(
    async (challenge: string, code: string, persist = true) => {
      const res = await client.verifyTwoFactor(challenge, code);
      await platformBridge.setToken(res.token, persist);
      await hydrateSession(res.token);
    },
    [client, hydrateSession],
  );

  const signOut = useCallback(async () => {
    try {
      await disablePush(client);
      await client.logout();
    } catch {
      // Offline or expired session still resets locally.
    } finally {
      await resetSession();
    }
  }, [client, resetSession]);

  const setPresence = useCallback(
    async (mode: PresenceMode) => {
      setPresenceMode(mode);
      await refreshPresence({ mode, idle: mode === 'online' ? false : idleRef.current });
    },
    [refreshPresence],
  );

  const setGameAudience = useCallback(
    async (audience: GameAudience) => {
      setGameAudienceState(audience);
      await refreshPresence({ audience });
    },
    [refreshPresence],
  );

  const toggleSubscribedGame = useCallback(
    (gameId: number) => {
      const currentGames = normalizeGameIds(prefsRef.current.subscribedGames);
      const currentPlatforms = normalizePlatformSlugs(prefsRef.current.subscribedPlatforms);
      const currentPinned = normalizeGameIds(prefsRef.current.pinnedRailGames ?? []);
      const adding = !currentGames.includes(gameId);
      const nextGames = adding
        ? [...currentGames, gameId]
        : currentGames.filter((id) => id !== gameId);
      const nextPinned = adding ? currentPinned : currentPinned.filter((id) => id !== gameId);
      updatePrefs({ subscribedGames: nextGames, pinnedRailGames: nextPinned });
      void persistChannelPrefs(nextGames, currentPlatforms).then(() => {
        if (adding) return refreshCommunity();
      });
    },
    [persistChannelPrefs, refreshCommunity, updatePrefs],
  );

  const toggleSubscribedPlatform = useCallback(
    (slug: string) => {
      const [canonical] = normalizePlatformSlugs([slug]);
      if (!canonical) return;
      const currentGames = normalizeGameIds(prefsRef.current.subscribedGames);
      const currentPlatforms = normalizePlatformSlugs(prefsRef.current.subscribedPlatforms);
      const currentPinned = normalizePlatformSlugs(prefsRef.current.pinnedRailPlatforms ?? []);
      const adding = !currentPlatforms.includes(canonical);
      const nextPlatforms = adding
        ? [...currentPlatforms, canonical]
        : currentPlatforms.filter((s) => s !== canonical);
      const nextPinned = adding ? currentPinned : currentPinned.filter((s) => s !== canonical);
      updatePrefs({ subscribedPlatforms: nextPlatforms, pinnedRailPlatforms: nextPinned });
      void persistChannelPrefs(currentGames, nextPlatforms);
    },
    [persistChannelPrefs, updatePrefs],
  );

  const togglePinnedRailGame = useCallback(
    (gameId: number) => {
      const currentGames = normalizeGameIds(prefsRef.current.subscribedGames);
      const currentPlatforms = normalizePlatformSlugs(prefsRef.current.subscribedPlatforms);
      const currentPinned = normalizeGameIds(prefsRef.current.pinnedRailGames ?? []);
      const pinning = !currentPinned.includes(gameId);
      const nextPinned = pinning
        ? [...currentPinned, gameId]
        : currentPinned.filter((id) => id !== gameId);
      const needsSubscribe = pinning && !currentGames.includes(gameId);
      const nextGames = needsSubscribe ? [...currentGames, gameId] : currentGames;
      updatePrefs({ subscribedGames: nextGames, pinnedRailGames: nextPinned });
      if (needsSubscribe) {
        void persistChannelPrefs(nextGames, currentPlatforms).then(() => refreshCommunity());
      }
    },
    [persistChannelPrefs, refreshCommunity, updatePrefs],
  );

  const togglePinnedRailPlatform = useCallback(
    (slug: string) => {
      const [canonical] = normalizePlatformSlugs([slug]);
      if (!canonical) return;
      const currentGames = normalizeGameIds(prefsRef.current.subscribedGames);
      const currentPlatforms = normalizePlatformSlugs(prefsRef.current.subscribedPlatforms);
      const currentPinned = normalizePlatformSlugs(prefsRef.current.pinnedRailPlatforms ?? []);
      const pinning = !currentPinned.includes(canonical);
      const nextPinned = pinning
        ? [...currentPinned, canonical]
        : currentPinned.filter((s) => s !== canonical);
      const needsSubscribe = pinning && !currentPlatforms.includes(canonical);
      const nextPlatforms = needsSubscribe ? [...currentPlatforms, canonical] : currentPlatforms;
      updatePrefs({ subscribedPlatforms: nextPlatforms, pinnedRailPlatforms: nextPinned });
      if (needsSubscribe) {
        void persistChannelPrefs(currentGames, nextPlatforms);
      }
    },
    [persistChannelPrefs, updatePrefs],
  );

  const toggleSubscribedChannel = useCallback(
    (slug: string) => {
      const clean = (slug || '').trim().toLowerCase();
      if (!clean) return;
      const current = (prefsRef.current.subscribedChannels ?? [])
        .map((s) => s.trim().toLowerCase())
        .filter((s, idx, arr) => Boolean(s) && arr.indexOf(s) === idx);
      const next = current.includes(clean)
        ? current.filter((s) => s !== clean)
        : [...current, clean];
      updatePrefs({ subscribedChannels: next });
    },
    [updatePrefs],
  );

  const subscribeLive = useCallback((fn: (ev: LiveEvent) => void) => {
    liveListenersRef.current.add(fn);
    return () => {
      liveListenersRef.current.delete(fn);
    };
  }, []);

  const isStaff = useMemo(
    () =>
      roles.some((r) => ['admin', 'moderator', 'developer'].includes(r)) ||
      channels.some((c) => c.category === 'staff' && c.history),
    [channels, roles],
  );

  const canManageTickets = useMemo(
    () => roles.includes('admin') || channels.some((c) => c.name === 'tickets' && c.manage),
    [channels, roles],
  );

  // Live staff badges: Alerts (down services), Activity logs (unseen entries), Tickets (open count)
  useEffect(() => {
    if (!embeddedStaff() || !accountId || !isStaff) {
      setServiceAlertCount(0);
      setStaffLogsUnreadCount(0);
      setStaffOpenTicketsCount(0);
      latestStaffLogsRef.current = [];
      return;
    }

    const pollStaff = () => {
      void refreshServiceAlerts();
      void refreshStaffLogs();
      if (canManageTickets) void refreshStaffTicketsCount();
    };

    pollStaff();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') pollStaff();
    }, 35000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') pollStaff();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    accountId,
    canManageTickets,
    isStaff,
    refreshServiceAlerts,
    refreshStaffLogs,
    refreshStaffTicketsCount,
  ]);

  const effectiveStatus = presenceMode === 'online' && isIdle ? 'away' : presenceMode;

  const value: AppContextValue = {
    client,
    panelApi,
    isDemo,
    booting,
    retryBoot: bootFailed ? retryBoot : null,
    conversationsStale,
    account,
    liveConnected,
    route,
    setRoute,
    prefs,
    updatePrefs,
    lang,
    t,
    channels,
    gameUnreads,
    roles,
    snapshot,
    catalogue,
    friends,
    incomingRequests,
    outgoingRequests,
    blocked,
    invitations,
    rewardsReadyCount,
    equippedTitle,
    equippedBadge,
    ownedThemes,
    switchingTheme,
    selectShopTheme,
    refreshRewards,
    syncRewardsSnapshot,
    equippedTheme,
    previewTheme,
    setPreviewTheme,
    refreshTheme,
    serviceAlertCount,
    refreshServiceAlerts,
    syncNetworkStatus,
    staffLogsUnreadCount,
    refreshStaffLogs,
    markStaffLogsSeen,
    staffOpenTicketsCount,
    refreshStaffTicketsCount,
    syncStaffTicketsCount,
    dmConversations,
    groups,
    mentions,
    mentionAlert,
    dismissMentionAlert,
    members,
    presenceMode,
    effectiveStatus,
    isIdle,
    gameAudience,
    typingPeers,
    activeRoomCount,
    gameActivity,
    unreadTotal,
    dmUnreadTotal,
    mentionUnreadTotal,
    isStaff,
    canManageTickets,
    profilePopover,
    setProfilePopover,
    quickSwitcherOpen,
    setQuickSwitcherOpen,
    preferencesOpen,
    setPreferencesOpen,
    preferencesTab,
    openPreferences,
    cataloguePickerMode,
    setCataloguePickerMode,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    incomingRing,
    clearIncomingRing: () => setIncomingRing(null),
    signIn,
    completeTwoFactor,
    restoreAndSignIn,
    signOut,
    setPresence,
    setGameAudience,
    refreshAll,
    refreshCommunity,
    syncCommunityChannels,
    clearChannelUnread,
    clearGameUnread,
    refreshFriends,
    refreshInvitations,
    refreshDmsAndGroups,
    refreshMentions,
    markAllRead,
    toggleSubscribedGame,
    toggleSubscribedPlatform,
    togglePinnedRailGame,
    togglePinnedRailPlatform,
    toggleSubscribedChannel,
    subscribeLive,
  };

  return (
    <AppContext.Provider value={value}>
      <InterfaceText.Provider value={t}>{children}</InterfaceText.Provider>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function useOptionalApp(): AppContextValue | null {
  return useContext(AppContext);
}
