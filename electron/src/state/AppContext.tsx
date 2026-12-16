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
import { DemoOpenPakClient, isDemoMode } from '../api/mock';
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
  PresenceMode,
  PrivateGroup,
  RewardsSnapshot,
  ShopThemeTokens,
} from '../api/types';
import { resolveLanguage, translate, type ResolvedLanguage, type TranslationKey } from '../i18n';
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
  desktopNotifications: true,
  pttKey: '',
  audioInputId: '',
  audioOutputId: '',
};

const DEMO_DEFAULT_PREFS: LayoutPreferences = {
  ...DEFAULT_PREFS,
  subscribedGames: [29, 42],
  subscribedPlatforms: ['switch', 'wii-u'],
};

const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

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
  account: Account | null;
  liveConnected: boolean;
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  prefs: LayoutPreferences;
  updatePrefs: (patch: Partial<LayoutPreferences>) => void;
  lang: ResolvedLanguage;
  t: (key: TranslationKey) => string;
  channels: CommunityChannel[];
  roles: string[];
  snapshot: CommunitySnapshot | null;
  catalogue: CatalogueGame[];
  friends: Friend[];
  incomingRequests: Friend[];
  outgoingRequests: Friend[];
  blocked: BlockedAccount[];
  invitations: GameInvitation[];
  rewardsReadyCount: number;
  equippedBadge: { id?: string; name?: string; img?: string } | null;
  refreshRewards: () => Promise<void>;
  syncRewardsSnapshot: (snap: Pick<RewardsSnapshot, 'ready' | 'badge'>) => void;
  equippedTheme: ShopThemeTokens | null;
  previewTheme: ShopThemeTokens | null;
  setPreviewTheme: (theme: ShopThemeTokens | null) => void;
  refreshTheme: () => Promise<void>;
  dmConversations: DmConversation[];
  groups: PrivateGroup[];
  mentions: MentionItem[];
  members: CommunityMember[];
  presenceMode: PresenceMode;
  effectiveStatus: string;
  isIdle: boolean;
  gameAudience: GameAudience;
  typingPeers: Record<string, number>;
  activeRoomCount: number;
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
  cataloguePickerMode: 'games' | 'platforms' | null;
  setCataloguePickerMode: (mode: 'games' | 'platforms' | null) => void;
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
  refreshFriends: () => Promise<void>;
  refreshInvitations: () => Promise<void>;
  refreshDmsAndGroups: () => Promise<void>;
  refreshMentions: () => Promise<void>;
  markAllRead: () => Promise<void>;
  toggleSubscribedGame: (gameId: number) => void;
  toggleSubscribedPlatform: (slug: string) => void;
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
  const [booting, setBooting] = useState(true);
  const [liveConnected, setLiveConnected] = useState(false);
  const [route, setRouteState] = useState<AppRoute>({ kind: 'updates' });
  const [prefs, setPrefs] = useState<LayoutPreferences>(() => (isDemo ? DEMO_DEFAULT_PREFS : DEFAULT_PREFS));

  const [snapshot, setSnapshot] = useState<CommunitySnapshot | null>(null);
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [catalogue, setCatalogue] = useState<CatalogueGame[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<Friend[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<Friend[]>([]);
  const [blocked, setBlocked] = useState<BlockedAccount[]>([]);
  const [invitations, setInvitations] = useState<GameInvitation[]>([]);
  const [rewardsReadyCount, setRewardsReadyCount] = useState(0);
  const [equippedBadge, setEquippedBadge] = useState<{ id?: string; name?: string; img?: string } | null>(null);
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
  const [dmConversations, setDmConversations] = useState<DmConversation[]>([]);
  const [groups, setGroups] = useState<PrivateGroup[]>([]);
  const [mentions, setMentions] = useState<MentionItem[]>([]);
  const [members, setMembers] = useState<CommunityMember[]>([]);

  const [presenceMode, setPresenceMode] = useState<PresenceMode>('online');
  const [gameAudience, setGameAudienceState] = useState<GameAudience>('friends');
  const [isIdle, setIsIdle] = useState(false);
  const [typingPeers, setTypingPeers] = useState<Record<string, number>>({});
  const [activeRoomCount, setActiveRoomCount] = useState(0);

  const [profilePopover, setProfilePopover] = useState<ProfilePopoverTarget | null>(null);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [cataloguePickerMode, setCataloguePickerMode] = useState<'games' | 'platforms' | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [incomingRing, setIncomingRing] = useState<{ code: string; receivedAt: number } | null>(null);

  const liveRef = useRef<LiveSocket | null>(null);
  const catalogueRef = useRef<CatalogueGame[]>([]);
  catalogueRef.current = catalogue;
  const accountRef = useRef<Account | null>(null);
  accountRef.current = account;
  const idleRef = useRef(false);
  idleRef.current = isIdle;
  const presenceModeRef = useRef<PresenceMode>('online');
  presenceModeRef.current = presenceMode;
  const prevUnreadRef = useRef(0);

  const handleUnauthorized = useCallback(() => {
    liveRef.current?.stop();
    setAccount(null);
    setChannels([]);
    setSnapshot(null);
    setFriends([]);
    setDmConversations([]);
    setGroups([]);
    setMembers([]);
    setEquippedTheme(null);
    setPreviewTheme(null);
    setEquippedBadge(null);
    try { localStorage.removeItem('openpak.equippedTheme'); } catch {}
    void platformBridge.clearToken();
  }, []);

  const client = useMemo(() => {
    if (clientOverride) {
      clientOverride.onUnauthorized = handleUnauthorized;
      return clientOverride;
    }
    if (isDemoMode()) {
      const demo = new DemoOpenPakClient();
      demo.onUnauthorized = handleUnauthorized;
      return demo;
    }
    return new OpenPakClient({ onUnauthorized: handleUnauthorized });
  }, [clientOverride, handleUnauthorized]);

  const panelApi = useMemo(() => createPanelApi(client, () => catalogueRef.current), [client]);

  const setRoute = useCallback((next: AppRoute) => {
    setRouteState(next);
    setMobileDrawerOpen(false);
  }, []);

  const lang = useMemo(() => resolveLanguage(prefs.language), [prefs.language]);
  const t = useCallback((key: TranslationKey) => translate(lang, key), [lang]);

  // Apply theme class, active shop theme tokens, & document lang on root
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', prefs.theme === 'dark');
    root.classList.toggle('light', prefs.theme === 'light');
    root.lang = lang;
    applyShopTheme(previewTheme ?? equippedTheme, prefs.theme);
  }, [equippedTheme, lang, prefs.theme, previewTheme]);

  const updatePrefs = useCallback((patch: Partial<LayoutPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      const uid = accountRef.current?.account_id;
      if (uid) {
        void platformBridge.setPrefs(`layout.${uid}`, next);
      }
      return next;
    });
  }, []);

  const loadAccountPrefs = useCallback(async (uid: string) => {
    const base = isDemo ? DEMO_DEFAULT_PREFS : DEFAULT_PREFS;
    const saved = await platformBridge.getPrefs<Partial<LayoutPreferences>>(`layout.${uid}`);
    if (saved) {
      setPrefs({ ...base, ...saved });
    } else {
      setPrefs(base);
    }
  }, [isDemo]);

  const refreshCommunity = useCallback(
    async (channel?: string) => {
      try {
        const snap = await client.community({ action: 'list', ...(channel ? { channel } : {}) });
        setSnapshot(snap);
        if (Array.isArray(snap.channels)) setChannels(snap.channels);
        if (Array.isArray(snap.roles)) setRoles(snap.roles);
      } catch {
        // Community pilot may be unavailable for some accounts
      }
    },
    [client],
  );

  const refreshFriends = useCallback(async () => {
    try {
      const [fr, req, blk] = await Promise.all([
        client.getFriends(),
        client.getFriendRequests().catch(() => ({ incoming: [], outgoing: [] })),
        client.getBlocked().catch(() => ({ blocked: [] })),
      ]);
      setFriends(fr.friends ?? []);
      setIncomingRequests(req.incoming ?? []);
      setOutgoingRequests(req.outgoing ?? []);
      setBlocked(blk.blocked ?? []);
    } catch {
      // ignore transient errors
    }
  }, [client]);

  const refreshDmsAndGroups = useCallback(async () => {
    try {
      const [dms, grps] = await Promise.all([
        client.getDmConversations().catch(() => ({ conversations: [] })),
        client.listGroups().catch(() => ({ groups: [] })),
      ]);
      setDmConversations(dms.conversations ?? []);
      setGroups(grps.groups ?? []);
    } catch {
      // ignore
    }
  }, [client]);

  const refreshMentions = useCallback(async () => {
    try {
      const res = await client.getMentions({ private: true });
      setMentions(res.mentions ?? []);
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
      const data = await client.getLobbies();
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
      const res = await client.getInvitations();
      setInvitations(res.invitations ?? []);
    } catch {
      // ignore
    }
  }, [client]);

  const refreshTheme = useCallback(async () => {
    try {
      const t = await client.getEquippedTheme();
      setEquippedTheme(t);
      try {
        if (t) localStorage.setItem('openpak.equippedTheme', JSON.stringify(t));
        else localStorage.removeItem('openpak.equippedTheme');
      } catch {}
    } catch {
      // ignore if rewards service is unreachable
    }
  }, [client]);

  const syncRewardsSnapshot = useCallback((r: Pick<RewardsSnapshot, 'ready' | 'badge'>) => {
    setRewardsReadyCount(Number(r?.ready ?? 0));
    setEquippedBadge(r?.badge ?? null);
  }, []);

  const refreshRewards = useCallback(async () => {
    try {
      const r = await client.getRewards();
      syncRewardsSnapshot(r);
    } catch {
      // ignore if rewards service is unreachable
    }
  }, [client, syncRewardsSnapshot]);

  const refreshAllInternal = useCallback(
    async (includeMe: boolean) => {
      await Promise.all([
        includeMe && client.token
          ? client
              .getMe()
              .then((me) => {
                if (client.token) setAccount(me);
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
    ],
  );

  const refreshAll = useCallback(() => refreshAllInternal(true), [refreshAllInternal]);

  const hydrateSession = useCallback(
    async (token: string) => {
      client.setToken(token);
      const me = await client.getMe();
      setAccount(me);
      await loadAccountPrefs(me.account_id);
      await refreshAllInternal(false);
    },
    [client, loadAccountPrefs, refreshAllInternal],
  );

  // Initial boot
  useEffect(() => {
    let alive = true;
    async function boot() {
      try {
        if (isDemo) {
          await hydrateSession('demo-token-468');
          return;
        }
        const saved = await platformBridge.getToken();
        if (saved && alive) {
          await hydrateSession(saved);
        }
      } catch {
        if (alive) {
          setAccount(null);
          await platformBridge.clearToken();
        }
      } finally {
        if (alive) setBooting(false);
      }
    }
    void boot();
    return () => {
      alive = false;
    };
  }, [hydrateSession, isDemo]);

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
    const socket = liveRef.current ?? new LiveSocket();
    liveRef.current = socket;
    const unsubState = socket.onState(setLiveConnected);
    const unsubEv = socket.subscribe((ev) => {
      switch (ev.kind) {
        case 'ready':
          void refreshAll();
          break;
        case 'channel':
          void refreshCommunity();
          break;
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
    });
    socket.start(client.liveWsUrl(), client.token);
    return () => {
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
      if (document.visibilityState === 'visible') void refreshFriends();
    }, 35000);
    const lobbyPulse = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshLobbyCount();
    }, 25000);

    return () => {
      for (const ev of events) window.removeEventListener(ev, resetIdle);
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      window.clearInterval(heartbeat);
      window.clearInterval(lobbyPulse);
    };
  }, [accountId, refreshFriends, refreshLobbyCount, refreshPresence]);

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
    return dmCount + groupCount;
  }, [dmConversations, groups]);

  const channelUnreadTotal = useMemo(
    () => channels.filter((c) => c.unread && !c.muted).length,
    [channels],
  );

  const mentionUnreadTotal = useMemo(
    () => mentions.filter((m) => !m.seen).length,
    [mentions],
  );

  const unreadTotal = dmUnreadTotal + channelUnreadTotal;

  useEffect(() => {
    if (
      accountId &&
      prefs.desktopNotifications &&
      presenceMode !== 'dnd' &&
      unreadTotal > prevUnreadRef.current &&
      document.hidden
    ) {
      void platformBridge.notify('OpenPak Community', 'New Community activity');
    }
    prevUnreadRef.current = unreadTotal;
  }, [accountId, prefs.desktopNotifications, presenceMode, unreadTotal]);

  // Tray actions from Electron main process
  const markAllRead = useCallback(async () => {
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
  }, [client, dmConversations, groups, refreshCommunity, refreshDmsAndGroups]);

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
    liveRef.current?.stop();
    await client.logout();
    await platformBridge.clearToken();
    setAccount(null);
    setChannels([]);
    setSnapshot(null);
    setFriends([]);
    setDmConversations([]);
    setGroups([]);
    setMembers([]);
    setPreferencesOpen(false);
    setProfilePopover(null);
  }, [client]);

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
      updatePrefs({
        subscribedGames: prefs.subscribedGames.includes(gameId)
          ? prefs.subscribedGames.filter((id) => id !== gameId)
          : [...prefs.subscribedGames, gameId],
      });
    },
    [prefs.subscribedGames, updatePrefs],
  );

  const toggleSubscribedPlatform = useCallback(
    (slug: string) => {
      const canonical = slug === 'wiiu' ? 'wii-u' : slug === 'xbox360' ? 'xbox-360' : slug;
      const normalized = prefs.subscribedPlatforms
        .map((s) => (s === 'wiiu' ? 'wii-u' : s === 'xbox360' ? 'xbox-360' : s))
        .filter((s, idx, arr) => arr.indexOf(s) === idx);
      updatePrefs({
        subscribedPlatforms: normalized.includes(canonical)
          ? normalized.filter((s) => s !== canonical)
          : [...normalized, canonical],
      });
    },
    [prefs.subscribedPlatforms, updatePrefs],
  );

  const subscribeLive = useCallback((fn: (ev: LiveEvent) => void) => {
    if (!liveRef.current) return () => {};
    return liveRef.current.subscribe(fn);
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

  const effectiveStatus = presenceMode === 'online' && isIdle ? 'away' : presenceMode;

  const value: AppContextValue = {
    client,
    panelApi,
    isDemo,
    booting,
    account,
    liveConnected,
    route,
    setRoute,
    prefs,
    updatePrefs,
    lang,
    t,
    channels,
    roles,
    snapshot,
    catalogue,
    friends,
    incomingRequests,
    outgoingRequests,
    blocked,
    invitations,
    rewardsReadyCount,
    equippedBadge,
    refreshRewards,
    syncRewardsSnapshot,
    equippedTheme,
    previewTheme,
    setPreviewTheme,
    refreshTheme,
    dmConversations,
    groups,
    mentions,
    members,
    presenceMode,
    effectiveStatus,
    isIdle,
    gameAudience,
    typingPeers,
    activeRoomCount,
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
    refreshFriends,
    refreshInvitations,
    refreshDmsAndGroups,
    refreshMentions,
    markAllRead,
    toggleSubscribedGame,
    toggleSubscribedPlatform,
    subscribeLive,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function useOptionalApp(): AppContextValue | null {
  return useContext(AppContext);
}
