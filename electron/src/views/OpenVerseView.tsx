import { useInterfaceText } from '../i18n/interfaceText';
import { GameSessionPlanner } from '../components/GameSessionPlanner';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BellOff,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Flag,
  Flame,
  Gamepad2,
  Heart,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  SmilePlus,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Trophy,
  User,
  Video,
  X,
} from 'lucide-react';
import type { CalendarEvent, GameReportOption, GifItem, VerseFeed, VersePost } from '../api/types';
import { GameArt, isPakkaAuthor, PakkaBadge, UserAvatar } from '../components/BrandIcons';
import { useContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { GameHeroCard } from '../components/GameDetailCard';
import { MediaPicker } from '../components/MediaPicker';
import { MentionAutocomplete } from '../components/MentionAutocomplete';
import { EmojiPicker, FormattedText } from '../components/RichMessage';
import { IonFilterSelect, SectionTabs } from '../components/IonUI';
import { autoResizeTextarea, useAutoResizeTextarea } from '../hooks/useAutoResizeTextarea';
import { platformBridge } from '../platform/bridge';
import { useApp } from '../state/AppContext';
import {
  formatEventCode,
  formatEventCountdown,
  formatEventShortTime,
  selectChannelEvents,
} from '../utils/gameEvents';
import {
  buildMentionCandidates,
  detectMentionQuery,
  replaceMentionRange,
  type ExtraMentionUser,
  type MentionCandidate,
} from '../utils/mentions';
import './gaming.css';

const VERSE_ORIGIN = 'https://verse.openpak.org';
const VERSE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_RUNES = 280;
const MAX_REACTIONS = 20;
const MAX_VIDEO_BYTES = 16 * 1024 * 1024; // 16 MiB
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MiB

const REPORT_REASONS: Array<{ id: number; label: string }> = [
  { id: 11, label: 'Bullying or harassment' },
  { id: 12, label: 'Inappropriate content' },
  { id: 13, label: 'Spam or advertising' },
  { id: 15, label: 'Piracy' },
  { id: 20, label: 'Personal information' },
  { id: 23, label: 'Impersonation' },
  { id: 9, label: 'Something else' },
];

// Session-scoped draft store so drafts survive view errors or transient reloads.
const sessionDrafts = new Map<string, { text: string; spoiler: boolean }>();

function countRunes(text: string): number {
  return Array.from(text).length;
}

function safeVerseMediaUrl(raw: unknown, fallbackOrigin = VERSE_ORIGIN): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\s\\]/.test(trimmed) || trimmed.startsWith('//')) return null;
  if (trimmed.startsWith('/')) {
    if (/^\/(media|titles|static|cdn|avatars|posts)\//.test(trimmed)) {
      return `${fallbackOrigin}${trimmed}`;
    }
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.origin === 'https://openpak.org' ||
      parsed.origin === VERSE_ORIGIN
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function formatDateTime(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSetupLabel(opt: GameReportOption): string {
  if (opt.client === 'Original hardware') {
    return opt.os && opt.os !== opt.console ? `Original hardware · ${opt.os}` : 'Original hardware';
  }
  return opt.os ? `${opt.client} · ${opt.os}` : opt.client;
}

function InlineMedia({
  kind,
  src,
  alt,
  isDrawing = false,
  onOpenLightbox,
}: {
  kind: 'image' | 'video';
  src: string;
  alt: string;
  isDrawing?: boolean;
  onOpenLightbox?: (url: string, alt: string, isDrawing: boolean) => void;
}) {
  const ui = useInterfaceText();
  const [broken, setBroken] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const activeSrc = useMemo(() => {
    if (attempt === 0) return src;
    const sep = src.includes('?') ? '&' : '?';
    return `${src}${sep}_r=${attempt}`;
  }, [attempt, src]);

  if (broken) {
    return (
      <button
        type="button"
        className="gm-link-card"
        onClick={() => {
          setBroken(false);
          setAttempt((n) => n + 1);
        }}
      >
        {kind === 'video' ? <Video size={13} /> : <ImageIcon size={13} />}
        <span>{kind === 'video' ? ui("ui.Video failed to load · Retry") : ui("ui.Image failed to load · Retry")}</span>
        <RefreshCw size={12} />
      </button>
    );
  }

  if (kind === 'video') {
    return (
      <video
        key={activeSrc}
        className="gm-verse-video"
        src={activeSrc}
        controls
        preload="metadata"
        playsInline
        onError={() => setBroken(true)}
      />
    );
  }

  const img = (
    <img
      key={activeSrc}
      className={`gm-verse-img${isDrawing ? ' is-drawing' : ''}`}
      src={activeSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );

  if (onOpenLightbox) {
    return (
      <button
        type="button"
        className="gm-verse-img-btn"
        onClick={() => onOpenLightbox(activeSrc, alt, isDrawing)}
        aria-label={`View ${alt}`}
      >
        {img}
      </button>
    );
  }

  return img;
}

export function OpenVerseView({ gameId }: { gameId: number }) {
  const ui = useInterfaceText();
  const {
    client,
    account,
    booting,
    catalogue,
    channels,
    snapshot,
    prefs,
    gameUnreads,
    clearGameUnread,
    refreshCommunity,
    friends,
    members,
    isStaff,
    toggleSubscribedGame,
    setProfilePopover,
    setRoute,
  } = useApp();

  const game = useMemo(() => catalogue.find((g) => g.id === gameId), [catalogue, gameId]);
  const hasVerseCommunity = !game || Boolean(game.verse_url);
  const isPinned = prefs.subscribedGames.includes(gameId);
  const [showDetails, setShowDetails] = useState(false);
  const [liveOnlineCount, setLiveOnlineCount] = useState(0);
  const [lightbox, setLightbox] = useState<{ url: string; alt: string; isDrawing: boolean } | null>(null);
  const [copiedEventCodeId, setCopiedEventCodeId] = useState<string | null>(null);
  const [remindingEventId, setRemindingEventId] = useState<string | null>(null);
  const channelEvents = useMemo(
    () => selectChannelEvents(snapshot?.events, game),
    [snapshot?.events, game],
  );

  // Compatibility voting strip state
  const [compatOptions, setCompatOptions] = useState<GameReportOption[]>([]);
  const [selectedSetupKey, setSelectedSetupKey] = useState('');
  const [voting, setVoting] = useState(false);

  // Feed state
  const [feed, setFeed] = useState<VerseFeed | null>(null);
  const [sort, setSort] = useState<'fresh' | 'popular'>('fresh');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline thread expansion state
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(() => new Set());
  const [threadReplies, setThreadReplies] = useState<Record<string, VersePost[]>>({});
  const [threadLoading, setThreadLoading] = useState<Set<string>>(() => new Set());
  const [threadErrors, setThreadErrors] = useState<Record<string, string>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replySpoilers, setReplySpoilers] = useState<Record<string, boolean>>({});
  const [replyFiles, setReplyFiles] = useState<Record<string, File | null>>({});
  const [replySending, setReplySending] = useState<Record<string, boolean>>({});
  const [replyErrors, setReplyErrors] = useState<Record<string, string>>({});
  const [replyPickerPostId, setReplyPickerPostId] = useState<string | null>(null);
  const [composerPickerOpen, setComposerPickerOpen] = useState(false);

  // Post interaction state
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(() => new Set());
  const [reactingIds, setReactingIds] = useState<Set<string>>(() => new Set());
  const [emojiPickerPost, setEmojiPickerPost] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());

  // Report modal state
  const [reportTarget, setReportTarget] = useState<{ postId: string; isReply: boolean } | null>(null);
  const [reportReason, setReportReason] = useState<number>(11);
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // In-feed search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  // Composer state
  const draftKey = `${account?.account_id}:game:${gameId}:root`;
  const [draft, setDraft] = useState(() => sessionDrafts.get(draftKey)?.text ?? '');
  const [composerCursor, setComposerCursor] = useState(0);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [mentionDismissedAt, setMentionDismissedAt] = useState<number | null>(null);
  const [spoiler, setSpoiler] = useState(() => sessionDrafts.get(draftKey)?.spoiler ?? false);
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  const feedScrollRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replyFileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const replyTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const contextMenu = useContextMenu();
  useAutoResizeTextarea(composerRef, draft, { minHeight: 44, maxHeight: 110 });
  useLayoutEffect(() => {
    for (const [key, el] of Object.entries(replyTextareaRefs.current)) {
      if (el) autoResizeTextarea(el, { minHeight: 44, maxHeight: 110 });
      void key;
    }
  }, [replyDrafts, expandedThreads]);
  const expandedThreadsRef = useRef<Set<string>>(new Set());
  expandedThreadsRef.current = expandedThreads;
  const reqSeqRef = useRef(0);
  const gameUnreadRef = useRef(0);
  gameUnreadRef.current = gameUnreads[gameId] ?? 0;

  // Sync draft when switching game or thread
  useEffect(() => {
    const saved = sessionDrafts.get(draftKey);
    const nextText = saved?.text ?? '';
    setDraft(nextText);
    setComposerCursor(nextText.length);
    setMentionIdx(0);
    setMentionDismissedAt(null);
    setSpoiler(saved?.spoiler ?? false);
    setPickedFile(null);
    setComposerError(null);
  }, [draftKey]);

  useEffect(() => {
    sessionDrafts.set(draftKey, { text: draft, spoiler });
  }, [draftKey, draft, spoiler]);

  // Reset view navigation when gameId changes
  useEffect(() => {
    setSort('fresh');
    setPage(1);
    setExpandedThreads(new Set());
    setThreadReplies({});
    setThreadLoading(new Set());
    setThreadErrors({});
    setReplyDrafts({});
    setReplySpoilers({});
    setReplyFiles({});
    setReplySending({});
    setReplyErrors({});
    setReplyPickerPostId(null);
    setComposerPickerOpen(false);
    setShowDetails(false);
    setRevealedSpoilers(new Set());
    setEmojiPickerPost(null);
    setConfirmDeleteId(null);
    setReportTarget(null);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchIndex(0);
    setHighlightId(null);
    setLightbox(null);
    setCopiedEventCodeId(null);
    setRemindingEventId(null);
  }, [gameId]);

  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const handleCopyEventCode = useCallback((evId: string, code: string) => {
    try {
      void navigator.clipboard?.writeText(code);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
    setCopiedEventCodeId(evId);
    window.setTimeout(() => {
      setCopiedEventCodeId((cur) => (cur === evId ? null : cur));
    }, 1800);
  }, []);

  const handleToggleEventRemind = useCallback(
    async (ev: CalendarEvent) => {
      if (remindingEventId) return;
      setRemindingEventId(ev.id);
      try {
        await client.community({ action: ev.remind ? 'forget' : 'remind', event: ev.id });
        await refreshCommunity();
      } catch {
        // Keep existing reminder state on transient failure.
      } finally {
        setRemindingEventId(null);
      }
    },
    [client, refreshCommunity, remindingEventId],
  );

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  // Load inline compatibility options for this game
  useEffect(() => {
    let alive = true;
    void client
      .getGameReports()
      .then((res) => {
        if (!alive) return;
        const forGame = (res.options ?? []).filter((o) => o.game === gameId);
        setCompatOptions(forGame);
        if (forGame.length > 0) {
          setSelectedSetupKey((prev) => {
            const exists = forGame.some((o) => `${o.client}::${o.os}` === prev);
            return exists ? prev : `${forGame[0].client}::${forGame[0].os}`;
          });
        } else {
          setSelectedSetupKey('');
        }
      })
      .catch(() => {
        if (alive) setCompatOptions([]);
      });
    return () => {
      alive = false;
    };
  }, [client, gameId]);

  const activeCompat = useMemo(() => {
    if (!compatOptions.length) return null;
    return (
      compatOptions.find((o) => `${o.client}::${o.os}` === selectedSetupKey) ?? compatOptions[0]
    );
  }, [compatOptions, selectedSetupKey]);

  const castCompatVote = async (works: boolean) => {
    if (!activeCompat || voting) return;
    setVoting(true);
    try {
      const res = await client.getGameReports({
        game: gameId,
        client: activeCompat.client,
        os: activeCompat.os,
        works,
      });
      const forGame = (res.options ?? []).filter((o) => o.game === gameId);
      setCompatOptions(forGame);
    } catch {
      setComposerError('Could not save compatibility vote.');
    } finally {
      setVoting(false);
    }
  };

  // Load live online count for the current title
  useEffect(() => {
    if (!game) {
      setLiveOnlineCount(0);
      return;
    }
    let cancelled = false;
    const normText = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const tids = new Set(
      [game.title_id, ...(game.title_ids ?? [])]
        .filter((id): id is string => Boolean(id))
        .map((id) => id.trim().toLowerCase()),
    );
    const gName = normText(game.name);
    client
      .getLobbies()
      .then((snap) => {
        if (cancelled) return;
        let statusCount = 0;
        for (const st of snap.status_titles ?? []) {
          const stTid = (st.title_id || '').trim().toLowerCase();
          if ((stTid && tids.has(stTid)) || (st.name && normText(st.name) === gName)) {
            statusCount += st.players ?? 0;
          }
        }
        let playingCount = 0;
        for (const p of snap.playing ?? []) {
          if (normText(p.title) === gName) playingCount += p.players ?? 0;
        }
        let roomCount = 0;
        for (const entry of snap.games ?? []) {
          if (!entry.available || normText(entry.title) !== gName) continue;
          for (const r of entry.rooms ?? []) {
            roomCount += r.members?.length ?? r.players?.length ?? 0;
          }
        }
        const activeSet = new Set<string>();
        for (const ap of snap.active_players ?? []) {
          const apTid = (ap.title_id || '').trim().toLowerCase();
          if ((apTid && tids.has(apTid)) || (ap.title && normText(ap.title) === gName)) {
            activeSet.add(ap.account_id);
          }
        }
        setLiveOnlineCount(Math.max(statusCount, playingCount, roomCount, activeSet.size));
      })
      .catch(() => {
        if (!cancelled) setLiveOnlineCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [client, game]);

  const friendOnlineCount = useMemo(() => {
    if (!game) return 0;
    const normText = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const tids = new Set(
      [game.title_id, ...(game.title_ids ?? [])]
        .filter((id): id is string => Boolean(id))
        .map((id) => id.trim().toLowerCase()),
    );
    const gName = normText(game.name);
    return friends.filter((f) => {
      if (!f.online) return false;
      const ftid = (f.title_id || '').trim().toLowerCase();
      if (ftid && tids.has(ftid)) return true;
      return Boolean(f.title_name && normText(f.title_name) === gName);
    }).length;
  }, [friends, game]);

  const onlineCount = Math.max(liveOnlineCount, friendOnlineCount);

  const loadInlineThread = useCallback(
    async (rootId: string, background = false) => {
      if (!hasVerseCommunity) return;
      if (!background) {
        setThreadLoading((prev) => new Set(prev).add(rootId));
      }
      setThreadErrors((prev) => {
        if (!prev[rootId]) return prev;
        const next = { ...prev };
        delete next[rootId];
        return next;
      });
      try {
        const data: VerseFeed = await client.verse({
          game: gameId,
          action: 'thread',
          post: rootId,
          page: 1,
        });
        const all = Array.isArray(data?.posts) ? data.posts : [];
        const replies = all.filter((item) => String(item.id) !== rootId);
        setThreadReplies((prev) => ({ ...prev, [rootId]: replies }));
      } catch (err: any) {
        if (!background) {
          setThreadErrors((prev) => ({
            ...prev,
            [rootId]:
              typeof err?.message === 'string' && err.message.trim()
                ? err.message.trim()
                : 'Could not load replies.',
          }));
        }
      } finally {
        if (!background) {
          setThreadLoading((prev) => {
            const next = new Set(prev);
            next.delete(rootId);
            return next;
          });
        }
      }
    },
    [client, gameId, hasVerseCommunity],
  );

  const toggleThread = useCallback(
    (rootId: string) => {
      setExpandedThreads((prev) => {
        const next = new Set(prev);
        if (next.has(rootId)) {
          next.delete(rootId);
          setReplyPickerPostId((cur) => (cur === rootId ? null : cur));
        } else {
          next.add(rootId);
          if (!threadReplies[rootId]) {
            void loadInlineThread(rootId, false);
          }
        }
        return next;
      });
    },
    [loadInlineThread, threadReplies],
  );

  // Load OpenVerse feed
  const loadFeed = useCallback(
    async (background = false) => {
      const seq = ++reqSeqRef.current;
      if (booting) return;
      if (!hasVerseCommunity) {
        setFeed(null);
        setError(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (background) setRefreshing(true);
      else setLoading(true);
      try {
        const cmd: Record<string, unknown> = {
          game: gameId,
          action: sort,
          page,
        };
        const data: VerseFeed = await client.verse(cmd);
        if (seq !== reqSeqRef.current) return;
        setFeed(data);
        setError(null);
        if (page <= 1 && !background && gameUnreadRef.current > 0) {
          clearGameUnread(gameId);
          void refreshCommunity();
        }
        if (background && expandedThreadsRef.current.size > 0) {
          for (const openId of expandedThreadsRef.current) {
            void loadInlineThread(openId, true);
          }
        }
      } catch (err: any) {
        if (seq !== reqSeqRef.current) return;
        if (!background) {
          setError(
            typeof err?.message === 'string' && err.message.trim()
              ? err.message.trim()
              : 'Could not load OpenVerse feed.',
          );
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [booting, clearGameUnread, client, gameId, hasVerseCommunity, loadInlineThread, page, refreshCommunity, sort],
  );

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  // Periodic background refresh while visible
  useEffect(() => {
    if (!hasVerseCommunity) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadFeed(true);
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [hasVerseCommunity, loadFeed]);

  // Ctrl/Cmd+F shortcut for in-feed search & Escape to dismiss overlays
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (hasVerseCommunity && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if (e.key === 'Escape') {
        if (reportTarget) setReportTarget(null);
        else if (emojiPickerPost) setEmojiPickerPost(null);
        else if (confirmDeleteId) setConfirmDeleteId(null);
        else if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
          setHighlightId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteId, emojiPickerPost, reportTarget, searchOpen]);

  const posts = useMemo<VersePost[]>(() => {
    return Array.isArray(feed?.posts) ? feed.posts : [];
  }, [feed]);

  // Visible author handles for @mention hints
  const extraHandles = useMemo<ExtraMentionUser[]>(() => {
    const list: ExtraMentionUser[] = [];
    for (const p of posts) {
      const clean = String(p.author || '').trim().replace(/^@+/, '');
      if (!clean || p.official) continue;
      list.push({ handle: clean, avatarUrl: p.avatar });
    }
    return list;
  }, [posts]);

  const mentionMatch = useMemo(() => detectMentionQuery(draft, composerCursor), [composerCursor, draft]);
  const mentionSuggestions = useMemo(() => {
    if (!mentionMatch || mentionMatch.start === mentionDismissedAt) return [];
    return buildMentionCandidates({
      query: mentionMatch.query,
      isStaff,
      allowBroadcast: true,
      selfHandle: account?.handle,
      members,
      friends,
      extraHandles,
      catalogue,
      channels,
    });
  }, [account?.handle, catalogue, channels, extraHandles, friends, isStaff, members, mentionDismissedAt, mentionMatch]);

  const applyMention = (candidate: MentionCandidate) => {
    if (!mentionMatch) return;
    const { nextText, nextCursor } = replaceMentionRange(
      draft,
      mentionMatch.start,
      mentionMatch.end,
      candidate.tag,
    );
    setDraft(nextText);
    setComposerCursor(nextCursor);
    setMentionIdx(0);
    setMentionDismissedAt(null);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(nextCursor, nextCursor);
    });
  };

  // In-feed search matches (strictly skips unrevealed spoilers)
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!searchOpen || !q) return [];
    return posts.filter((p) => {
      const id = String(p.id);
      if (p.spoiler === true && !revealedSpoilers.has(id)) {
        return false;
      }
      return (
        String(p.author || '').toLowerCase().includes(q) ||
        String(p.body || '').toLowerCase().includes(q)
      );
    });
  }, [posts, revealedSpoilers, searchOpen, searchQuery]);

  const focusPost = useCallback((id: string) => {
    setHighlightId(id);
    const el = feedScrollRef.current?.querySelector(
      `[data-verse-post-id="${CSS.escape(id)}"]`,
    );
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const stepSearch = (delta: number) => {
    if (searchMatches.length === 0) return;
    const next = (searchIndex + delta + searchMatches.length) % searchMatches.length;
    setSearchIndex(next);
    focusPost(String(searchMatches[next].id));
  };

  const validateVerseFile = (file: File): string | null => {
    const lower = file.name.toLowerCase();
    const isMp4 = file.type === 'video/mp4' || lower.endsWith('.mp4');
    const isImage =
      ['image/gif', 'image/png', 'image/jpeg'].includes(file.type) ||
      /\.(gif|png|jpe?g)$/.test(lower);

    if (!isMp4 && !isImage) {
      return 'Only MP4 videos or GIF, PNG, and JPEG images are supported.';
    }
    if (file.size < 1) {
      return 'Selected file is empty.';
    }
    if (isMp4 && file.size > MAX_VIDEO_BYTES) {
      return 'MP4 video must be 16 MiB or smaller.';
    }
    if (isImage && file.size > MAX_IMAGE_BYTES) {
      return 'GIF, PNG, and JPEG attachments must be 8 MiB or smaller.';
    }
    return null;
  };

  // File picker validation: MP4 <= 16 MiB, GIF/PNG/JPEG <= 8 MiB
  const handlePickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateVerseFile(file);
    if (err) {
      setComposerError(err);
      return;
    }
    setPickedFile(file);
    setComposerError(null);
  };

  const handlePasteMedia = (
    e: ClipboardEvent<HTMLTextAreaElement>,
    onFile: (file: File) => void,
    onError: (msg: string) => void,
  ) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type === 'image/png' || item.type === 'image/gif' || item.type === 'image/jpeg') {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          const ext = item.type === 'image/gif' ? 'gif' : item.type === 'image/jpeg' ? 'jpg' : 'png';
          const stamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
          const file = new File([blob], `clipboard-${stamp}.${ext}`, { type: item.type });
          const err = validateVerseFile(file);
          if (err) onError(err);
          else onFile(file);
          return;
        }
      }
    }
  };

  const handlePickReplyFile = (rootId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateVerseFile(file);
    if (err) {
      setReplyErrors((prev) => ({ ...prev, [rootId]: err }));
      return;
    }
    setReplyFiles((prev) => ({ ...prev, [rootId]: file }));
    setReplyErrors((prev) => {
      const next = { ...prev };
      delete next[rootId];
      return next;
    });
  };

  // Publish top-level post (preserves draft & file on error)
  const handlePublish = async (override?: { body?: string; file?: File | null }) => {
    if (sending) return;
    const bodyText = override?.body !== undefined ? override.body : draft;
    const fileToSend = override?.file !== undefined ? override.file : pickedFile;
    const trimmed = bodyText.trim();
    const runes = countRunes(bodyText);
    if (runes > MAX_RUNES) {
      setComposerError(`Posts are limited to ${MAX_RUNES} characters.`);
      return;
    }
    if (!trimmed && !fileToSend) return;

    setSending(true);
    setComposerError(null);
    try {
      const cmd: Record<string, unknown> = {
        game: gameId,
        action: 'post',
        body: trimmed,
        spoiler,
      };
      if (fileToSend) {
        await client.verseUpload(cmd, fileToSend);
      } else {
        await client.verse(cmd);
      }

      if (override === undefined) {
        setDraft((current) => current === draft ? '' : current);
        setSpoiler(false);
        setPickedFile((current) => current === fileToSend ? null : current);
      }
      setComposerPickerOpen(false);
      setSort('fresh');
      setPage(1);
      await loadFeed(false);
    } catch (err: any) {
      setComposerError(
        typeof err?.message === 'string' && err.message.trim()
          ? err.message.trim()
          : 'Could not publish to OpenVerse. Your draft was kept.',
      );
    } finally {
      setSending(false);
    }
  };

  // Publish inline reply directly under root post
  const handlePublishReply = async (rootId: string, override?: { body?: string; file?: File | null }) => {
    if (replySending[rootId]) return;
    const bodyText = override?.body !== undefined ? override.body : (replyDrafts[rootId] ?? '');
    const fileToSend = override?.file !== undefined ? override.file : (replyFiles[rootId] ?? null);
    const trimmed = bodyText.trim();
    if (countRunes(bodyText) > MAX_RUNES) {
      setReplyErrors((prev) => ({ ...prev, [rootId]: `Replies are limited to ${MAX_RUNES} characters.` }));
      return;
    }
    if (!trimmed && !fileToSend) return;

    setReplySending((prev) => ({ ...prev, [rootId]: true }));
    setReplyErrors((prev) => {
      const next = { ...prev };
      delete next[rootId];
      return next;
    });
    try {
      const cmd: Record<string, unknown> = {
        game: gameId,
        action: 'reply',
        post: rootId,
        body: trimmed,
        spoiler: Boolean(replySpoilers[rootId]),
      };
      if (fileToSend) {
        await client.verseUpload(cmd, fileToSend);
      } else {
        await client.verse(cmd);
      }
      if (override === undefined) {
        setReplyDrafts((prev) => ({ ...prev, [rootId]: '' }));
        setReplySpoilers((prev) => ({ ...prev, [rootId]: false }));
        setReplyFiles((prev) => ({ ...prev, [rootId]: null }));
      }
      setReplyPickerPostId((cur) => (cur === rootId ? null : cur));
      setExpandedThreads((prev) => new Set(prev).add(rootId));
      setFeed((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((item) =>
                String(item.id) === rootId ? { ...item, replies: Number(item.replies ?? 0) + 1 } : item,
              ),
            }
          : prev,
      );
      await loadInlineThread(rootId, false);
    } catch (err: any) {
      setReplyErrors((prev) => ({
        ...prev,
        [rootId]:
          typeof err?.message === 'string' && err.message.trim()
            ? err.message.trim()
            : 'Could not send reply. Your draft was kept.',
      }));
    } finally {
      setReplySending((prev) => ({ ...prev, [rootId]: false }));
    }
  };

  const handleInsertTopEmoji = (emoji: string) => {
    const start = composerRef.current?.selectionStart ?? composerCursor;
    const end = composerRef.current?.selectionEnd ?? start;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    setDraft(next);
    const caret = start + emoji.length;
    setComposerCursor(caret);
    setComposerPickerOpen(false);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(caret, caret);
    });
  };

  const handlePickTopSticker = (token: string) => {
    setComposerPickerOpen(false);
    if (!draft.trim() && !pickedFile) {
      void handlePublish({ body: token, file: null });
      return;
    }
    const sep = draft && !draft.endsWith('\n') && !draft.endsWith(' ') ? ' ' : '';
    const next = `${draft}${sep}${token}`;
    setDraft(next);
    setComposerCursor(next.length);
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const handlePickTopGif = async (item: GifItem) => {
    try {
      const file = await client.fetchGifAsFile(item);
      setComposerPickerOpen(false);
      if (!draft.trim() && !pickedFile) {
        await handlePublish({ body: '', file });
      } else {
        setPickedFile(file);
      }
    } catch (err: any) {
      setComposerError(err?.message || 'Could not load selected GIF.');
    }
  };

  const handlePickReplyGif = async (rootId: string, item: GifItem) => {
    try {
      const file = await client.fetchGifAsFile(item);
      setReplyPickerPostId(null);
      if (!(replyDrafts[rootId] ?? '').trim() && !replyFiles[rootId]) {
        await handlePublishReply(rootId, { body: '', file });
      } else {
        setReplyFiles((prev) => ({ ...prev, [rootId]: file }));
      }
    } catch (err: any) {
      setReplyErrors((prev) => ({
        ...prev,
        [rootId]: err?.message || 'Could not load selected GIF.',
      }));
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionSuggestions.length > 0 && mentionMatch) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIdx((i) => (i + 1) % mentionSuggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIdx((i) => (i - 1 + mentionSuggestions.length) % mentionSuggestions.length);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        applyMention(mentionSuggestions[mentionIdx % mentionSuggestions.length]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMentionDismissedAt(mentionMatch.start);
        return;
      }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void handlePublish();
    }
  };

  // Hearts & Emoji reactions (up to 20 distinct emoji reactions per post)
  const handleToggleReaction = async (post: VersePost, emoji?: string) => {
    const id = String(post.id);
    if (reactingIds.has(id)) return;

    const isHeart = !emoji || emoji === '❤️';
    const existingEmojis = Object.entries(post.reactions ?? {}).filter(([, c]) => c > 0);
    const hasMyEmoji = emoji ? Boolean(post.myReactions?.[emoji]) : false;

    if (
      !isHeart &&
      emoji &&
      !hasMyEmoji &&
      !post.reactions?.[emoji] &&
      existingEmojis.length >= MAX_REACTIONS
    ) {
      setComposerError(`Posts can have at most ${MAX_REACTIONS} distinct emoji reactions.`);
      setEmojiPickerPost(null);
      return;
    }

    setReactingIds((prev) => new Set(prev).add(id));
    setEmojiPickerPost(null);
    try {
      const cmd: Record<string, unknown> = {
        game: gameId,
        action: isHeart
          ? post.yeahed
            ? 'unyeah'
            : 'yeah'
          : hasMyEmoji
            ? 'unreact'
            : 'react',
        post: id,
      };
      if (!isHeart && emoji) cmd.emoji = emoji;
      const result: VerseFeed = await client.verse(cmd);
      const updated = Array.isArray(result?.posts)
        ? result.posts.find((item) => String(item.id) === id)
        : null;
      if (updated) {
        const patchPost = (item: VersePost) =>
          String(item.id) === id
            ? {
                ...item,
                yeahed: updated.yeahed,
                yeahs: updated.yeahs,
                reactions: updated.reactions,
                myReactions: updated.myReactions,
              }
            : item;
        setFeed((prev) => (prev ? { ...prev, posts: prev.posts.map(patchPost) } : prev));
        setThreadReplies((prev) => {
          let changed = false;
          const next: Record<string, VersePost[]> = {};
          for (const [root, list] of Object.entries(prev)) {
            if (list.some((item) => String(item.id) === id)) {
              next[root] = list.map(patchPost);
              changed = true;
            } else {
              next[root] = list;
            }
          }
          return changed ? next : prev;
        });
      } else {
        await loadFeed(true);
      }
    } catch {
      setComposerError('Could not update reaction. Try again.');
    } finally {
      setReactingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  // Delete post/reply
  const handleDeletePost = async (id: string, parentRootId?: string) => {
    setConfirmDeleteId(null);
    try {
      const res = await client.verse({
        game: gameId,
        action: 'delete',
        post: id,
      });
      if (parentRootId && res?.deleted === id) {
        setThreadReplies((prev) => ({
          ...prev,
          [parentRootId]: (prev[parentRootId] ?? []).filter((item) => String(item.id) !== id),
        }));
        setFeed((prev) =>
          prev
            ? {
                ...prev,
                posts: prev.posts.map((item) =>
                  String(item.id) === parentRootId
                    ? { ...item, replies: Math.max(0, Number(item.replies ?? 0) - 1) }
                    : item,
                ),
              }
            : prev,
        );
        return;
      }
      if (res?.deleted === id) {
        setExpandedThreads((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
      await loadFeed(false);
    } catch {
      setComposerError('Could not delete post. Refreshing…');
      await loadFeed(true);
    }
  };

  // Submit private report
  const handleSubmitReport = async () => {
    if (!reportTarget || reportBusy) return;
    if (countRunes(reportNote) > MAX_RUNES) {
      setReportError(`Shorten your note to ${MAX_RUNES} characters.`);
      return;
    }
    setReportBusy(true);
    setReportError(null);
    try {
      const res = await client.verse({
        game: gameId,
        action: 'report',
        post: reportTarget.postId,
        reason: reportReason,
        body: reportNote.trim(),
      });
      if (res?.reported && res.reported !== reportTarget.postId) {
        throw new Error('Report unconfirmed');
      }
      setReportedIds((prev) => new Set(prev).add(reportTarget.postId));
      setReportTarget(null);
      setReportNote('');
    } catch {
      setReportError('Could not submit report. Check your connection and try again.');
    } finally {
      setReportBusy(false);
    }
  };

  // Author click -> setProfilePopover
  const openAuthorProfile = (post: VersePost) => {
    const cleanHandle = String(post.author || '').trim().replace(/^@+/, '');
    const matchedFriend = friends.find(
      (f) => f.handle && f.handle.toLowerCase() === cleanHandle.toLowerCase(),
    );
    const matchedMember = members.find(
      (m) => m.handle && m.handle.toLowerCase() === cleanHandle.toLowerCase(),
    );
    const avatarUrl =
      safeVerseMediaUrl(post.avatar) ??
      client.mediaUrl(post.avatar) ??
      matchedFriend?.avatar_url ??
      matchedMember?.avatar_url ??
      null;
    setProfilePopover({
      accountId: matchedFriend?.account_id ?? matchedMember?.account_id ?? cleanHandle,
      fallbackHandle: cleanHandle || 'OpenVerse member',
      fallbackAvatarUrl: avatarUrl,
      role: post.official ? 'official' : matchedMember?.role,
      status: matchedFriend?.status ?? matchedMember?.status,
      game: game?.name,
    });
  };

  const canWrite = hasVerseCommunity && feed?.writable === true;

  useEffect(() => {
    if (!canWrite || searchOpen) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) return;
    if (typeof document !== 'undefined' && document.querySelector('[role="dialog"]')) return;
    const raf = window.requestAnimationFrame(() => {
      const el = composerRef.current;
      if (!el || el.disabled) return;
      if (document.querySelector('[role="dialog"]')) return;
      el.focus({ preventScroll: true });
      const end = el.value.length;
      el.setSelectionRange(end, end);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [gameId, canWrite]);

  const canReact = feed?.canReact === true;
  const canReactEmoji = feed?.canReactEmoji === true;
  const hasMore = feed?.more === true && page < 10000;
  const runeCount = countRunes(draft);
  const overLimit = runeCount > MAX_RUNES;
  const activeSearchTerm = searchOpen ? searchQuery.trim() : '';

  return (
    <section className="gm-view" aria-label={ui("ui.OpenVerse community")}>
      {/* Inline Game Compatibility Voting Strip */}
      {activeCompat && (
        <div className="gm-compat-strip" aria-label={ui("ui.Game compatibility voting")}>
          <span className="gm-compat-label">{ui("ui.Compatibility:")}</span>
          {compatOptions.length > 1 ? (
            <IonFilterSelect
              ariaLabel="Choose tested client and OS setup"
              value={`${activeCompat.client}::${activeCompat.os}`}
              onChange={setSelectedSetupKey}
              options={compatOptions.map((o) => ({ value: `${o.client}::${o.os}`, label: formatSetupLabel(o) }))}
            />
          ) : (
            <span className="badge">{formatSetupLabel(activeCompat)}</span>
          )}

          <div className="gm-vote-group">
            <button
              type="button"
              className={`gm-vote-btn ${activeCompat.mine === 'works' ? 'is-works-active' : ''}`}
              aria-pressed={activeCompat.mine === 'works'}
              disabled={voting}
              onClick={() => void castCompatVote(true)}
            >
              <ThumbsUp size={12} />
              {ui("ui.Worked ·")} {activeCompat.works}
            </button>
            <button
              type="button"
              className={`gm-vote-btn ${activeCompat.mine === 'broken' ? 'is-broken-active' : ''}`}
              aria-pressed={activeCompat.mine === 'broken'}
              disabled={voting}
              onClick={() => void castCompatVote(false)}
            >
              <ThumbsDown size={12} />
              {ui("ui.Didn’t work ·")} {activeCompat.broken}
            </button>
          </div>

          <div className="gm-toolbar-spacer" />

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setRoute({ kind: 'reports' })}
          >
            {ui("ui.All reports")}
          </button>
        </div>
      )}

      {/* Feed Controls Toolbar */}
      <div className="gm-toolbar">
        <GameArt src={game?.art_url} size={22} radius={5} />
        {!hasVerseCommunity ? (
          <>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setRoute({ kind: 'reports' })}
            >
              <ArrowLeft size={13} />
              {ui("ui.All games")}
            </button>
            <strong style={{ fontSize: 13 }}>{game?.name}</strong>
          </>
        ) : (
          <SectionTabs
            placement="top"
            ariaLabel="Feed sort"
            value={sort}
            onChange={(next) => {
              setSort(next);
              setPage(1);
            }}
            items={[
              { value: 'fresh', label: 'Latest', icon: <Clock size={13} /> },
              { value: 'popular', label: 'Popular', icon: <Flame size={13} /> },
            ]}
          />
        )}

        {hasVerseCommunity && page > 1 && <span className="badge">{ui("ui.Page")} {page}</span>}

        <div className="gm-toolbar-spacer" />

        <button
          type="button"
          className={`btn btn-sm ${isPinned ? 'btn-ghost' : 'btn-primary'}`}
          onClick={() => toggleSubscribedGame(gameId)}
          title={isPinned ? ui("ui.Remove from sidebar") : ui("ui.Add to sidebar")}
        >
          {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
          {isPinned ? ui("ui.Remove from sidebar") : ui("ui.Add to sidebar")}
        </button>

        {hasVerseCommunity && (
          <>
            <button
              type="button"
              className={`icon-btn ${searchOpen ? 'is-active' : ''}`}
              title={ui("ui.Search feed (Ctrl+F)")}
              aria-label={ui("ui.Search feed")}
              onClick={() => {
                setSearchOpen((open) => {
                  const next = !open;
                  if (next) requestAnimationFrame(() => searchInputRef.current?.focus());
                  else {
                    setSearchQuery('');
                    setHighlightId(null);
                  }
                  return next;
                });
              }}
            >
              <Search size={15} />
            </button>

            <button
              type="button"
              className="icon-btn"
              title={ui("ui.Refresh feed")}
              aria-label={ui("ui.Refresh feed")}
              disabled={loading || refreshing}
              onClick={() => {
                void loadFeed(true);
                void refreshCommunity();
              }}
            >
              <RefreshCw size={14} className={refreshing ? 'gm-spin' : ''} />
            </button>
          </>
        )}
      </div>

      {/* Collapsible In-Feed Search */}
      {hasVerseCommunity && searchOpen && (
        <div className="gm-verse-searchbar">
          <label className="gm-search-box" style={{ maxWidth: 'none' }}>
            <Search size={13} />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={`Search posts on page ${page}…`}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  stepSearch(e.shiftKey ? -1 : 1);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  stepSearch(1);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  stepSearch(-1);
                } else if (e.key === 'Escape') {
                  setSearchOpen(false);
                  setSearchQuery('');
                  setHighlightId(null);
                }
              }}
            />
          </label>
          <span className="gm-search-count">
            {searchMatches.length === 0
              ? '0 / 0'
              : `${Math.min(searchIndex + 1, searchMatches.length)} / ${searchMatches.length}`}
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label={ui("ui.Previous match")}
            title={ui("ui.Previous match")}
            disabled={searchMatches.length === 0}
            onClick={() => stepSearch(-1)}
          >
            <ChevronUp size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={ui("ui.Next match")}
            title={ui("ui.Next match")}
            disabled={searchMatches.length === 0}
            onClick={() => stepSearch(1)}
          >
            <ChevronDown size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={ui("ui.Close search")}
            title={ui("ui.Close search")}
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
              setHighlightId(null);
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Main Feed Timeline */}
      <div className="gm-scroll" ref={feedScrollRef}>
        <div className="gm-inner gm-verse-inner">
          {game && <GameSessionPlanner game={game} canWrite={canWrite} onDraft={(text) => {
            if (sending) return;
            const next = draft ? draft + '\n' + text : text;
            if (countRunes(next) > MAX_RUNES) {
              setComposerError('Make space in your draft before adding an invitation.');
              return;
            }
            setDraft(next);
            setComposerCursor(next.length);
            requestAnimationFrame(() => composerRef.current?.focus());
          }} />}
          {game && (
            <div className="gm-verse-overview">
              {hasVerseCommunity ? (
                <GameHeroCard
                  game={game}
                  onlineCount={onlineCount}
                  collapsible
                  expanded={showDetails}
                  onToggleExpanded={() => setShowDetails((prev) => !prev)}
                />
              ) : (
                <GameHeroCard game={game} onlineCount={onlineCount} />
              )}
            </div>
          )}

          {game && hasVerseCommunity && channelEvents.length > 0 && (
            <div className="gm-channel-events" aria-label={ui("ui.Game events")}>
              {channelEvents.map(({ event: ev, isLive, startMs, endMs }) => {
                const countdown = formatEventCountdown({ isLive, startMs, endMs });
                const shortTime = formatEventShortTime(isLive ? endMs : startMs);
                const isCopied = copiedEventCodeId === ev.id;
                const isBusyRemind = remindingEventId === ev.id;
                const formattedCode = ev.code ? formatEventCode(ev.code) : '';
                return (
                  <article
                    key={ev.id}
                    className={`gm-channel-event${isLive ? ' is-live' : ''}`}
                  >
                    <div className="gm-channel-event-emblem" aria-hidden="true">
                      <span className="gm-channel-event-icon">
                        <Trophy size={19} />
                      </span>
                    </div>

                    <div className="gm-channel-event-main">
                      <div className="gm-channel-event-body">
                        <div className="gm-channel-event-meta">
                          <span className={`badge ${isLive ? 'gm-status-live' : 'badge-teal'}`}>
                            {isLive ? <span className="gm-live-dot" aria-hidden="true" /> : <Clock size={11} aria-hidden="true" />}
                            {isLive ? ui("ui.Live now") : ui("ui.Upcoming")}
                          </span>
                          <span className="gm-channel-event-countdown">
                            {countdown} · {shortTime}
                          </span>
                        </div>
                        <strong className="gm-channel-event-title">{ev.title}</strong>
                        {ev.detail && <div className="gm-channel-event-detail">{ev.detail}</div>}
                      </div>

                      <div className="gm-channel-event-actions">
                        {ev.code && (
                          <button
                            type="button"
                            className={`gm-channel-event-code-btn${isCopied ? ' is-copied' : ''}`}
                            title={ui("ui.Copy tournament / room code")}
                            aria-label={
                              isCopied
                                ? `Copied ${formattedCode}`
                                : `Copy code ${formattedCode}`
                            }
                            onClick={() => handleCopyEventCode(ev.id, ev.code!)}
                          >
                            <span className="gm-channel-event-code-meta">
                              <span className="gm-channel-event-code-label">
                                {isCopied ? ui("ui.Copied") : ui("ui.Code")}
                              </span>
                              <span className="gm-channel-event-code-val">{formattedCode}</span>
                            </span>
                            {isCopied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                          </button>
                        )}
                        {(!isLive || ev.remind) && (
                          <button
                            type="button"
                            className={`btn btn-sm ${ev.remind ? 'btn-primary' : 'btn-ghost'}`}
                            disabled={isBusyRemind}
                            onClick={() => void handleToggleEventRemind(ev)}
                          >
                            {ev.remind ? <BellOff size={12} /> : <Bell size={12} />}
                            {ev.remind ? ui("ui.Reminded") : ui("ui.Remind me")}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => setRoute({ kind: 'calendar' })}
                        >
                          <Calendar size={12} />
                          {ui("ui.Calendar")}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {!hasVerseCommunity ? (
            <div className="gm-banner" role="status">
              <MessageSquare size={15} />
              <span className="gm-banner-text">
                {ui("ui.OpenVerse community posts open once a game reaches beta or live.")}
              </span>
            </div>
          ) : (
            <>
              {Number(feed?.unavailable ?? 0) > 0 && (
            <div className="gm-banner is-warn" role="status">
              <AlertCircle size={15} />
              <span className="gm-banner-text">
                {ui("ui.Some posts are hidden while their authors are being verified.")}
              </span>
            </div>
          )}

          {loading && !feed ? (
            <div className="empty-state" role="status">
              <RefreshCw size={22} className="gm-spin" />
              <strong>{ui("ui.Loading OpenVerse feed…")}</strong>
            </div>
          ) : error && !feed ? (
            <div className="empty-state" role="alert">
              <AlertCircle size={24} />
              <strong>{ui("ui.Couldn’t load OpenVerse")}</strong>
              <p>{error}</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void loadFeed(false)}
              >
                {ui("ui.Retry")}
              </button>
            </div>
          ) : posts.length === 0 ? (
            <div className="empty-state">
              <Gamepad2 size={24} />
              <strong>{ui("ui.No posts yet")}</strong>
              <p>
                {canWrite
                  ? ui("ui.Start the conversation in this game’s OpenVerse community.")
                  : ui("ui.No posts found on this page.")}
              </p>
            </div>
          ) : (
            <div className="gm-verse-feed">
              {posts.map((post) => {
                const renderPostNode = (targetPost: VersePost, opts: { isReply: boolean; rootId: string }) => {
                  const id = String(targetPost.id);
                  const cleanAuthor = String(targetPost.author || '').trim().replace(/^@+/, '');
                  const authorDisplay = targetPost.official ? cleanAuthor || 'Pakka' : `@${cleanAuthor || 'member'}`;
                  const isHiddenSpoiler = targetPost.spoiler === true && !revealedSpoilers.has(id);
                  const isHighlighted = highlightId === id;
                  const isBusyReact = reactingIds.has(id);
                  const isReported = reportedIds.has(id);
                  const isConfirmDelete = confirmDeleteId === id;
                  const replyCount = Number(targetPost.replies ?? 0);
                  const isExpanded = !opts.isReply && expandedThreads.has(id);
                  const avatarUrl = safeVerseMediaUrl(targetPost.avatar) ?? client.mediaUrl(targetPost.avatar);

                  const reactionEntries = Object.entries(targetPost.reactions ?? {}).filter(
                    ([, count]) => typeof count === 'number' && count > 0,
                  );
                  const canAddNewEmoji = reactionEntries.length < MAX_REACTIONS;

                  const inlineImages: Array<{ src: string; isDrawing: boolean }> = [];
                  const inlineVideos: string[] = [];
                  const pushImage = (src: string, isDrawing: boolean) => {
                    if (!inlineImages.some((i) => i.src === src)) {
                      inlineImages.push({ src, isDrawing });
                    }
                  };

                  const rawAttachment = targetPost.attachment as unknown;
                  if (rawAttachment === true && VERSE_ID_RE.test(id)) {
                    pushImage(`${VERSE_ORIGIN}/posts/${id}/media`, false);
                  } else if (typeof rawAttachment === 'string') {
                    const safe = safeVerseMediaUrl(rawAttachment) ?? client.mediaUrl(rawAttachment);
                    if (safe) pushImage(safe, false);
                  }

                  const rawVideo = targetPost.video as unknown;
                  if (rawVideo === true && VERSE_ID_RE.test(id)) {
                    inlineVideos.push(`${VERSE_ORIGIN}/posts/${id}/video`);
                  } else if (typeof rawVideo === 'string') {
                    const safe = safeVerseMediaUrl(rawVideo) ?? client.mediaUrl(rawVideo);
                    if (safe) inlineVideos.push(safe);
                  }

                  if (typeof targetPost.drawing === 'string' && targetPost.drawing) {
                    const safe = safeVerseMediaUrl(targetPost.drawing) ?? client.mediaUrl(targetPost.drawing);
                    if (safe) pushImage(safe, true);
                  }
                  if (typeof targetPost.image === 'string' && targetPost.image) {
                    const safe = safeVerseMediaUrl(targetPost.image) ?? client.mediaUrl(targetPost.image);
                    if (safe) pushImage(safe, targetPost.image.includes('/paintings/'));
                  }

                  return (
                    <div
                      key={id}
                      data-verse-post-id={id}
                      className={[
                        opts.isReply ? 'gm-verse-reply-card' : 'gm-verse-post',
                        isHighlighted ? 'is-highlighted' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onContextMenu={(e) => {
                        const sel = window.getSelection?.()?.toString().trim() || '';
                        const items: ContextMenuItem[] = [];
                        if (sel) {
                          items.push(
                            {
                              id: 'ov-copy-sel',
                              label: 'Copy selection',
                              icon: <Copy size={14} />,
                              onSelect: () => {
                                void platformBridge.copyText(sel);
                              },
                            },
                            { kind: 'separator' },
                          );
                        }
                        if (canReact) {
                          items.push({
                            id: 'ov-heart',
                            label: targetPost.yeahed ? 'Remove heart' : 'Heart',
                            icon: <Heart size={14} fill={targetPost.yeahed ? 'currentColor' : 'none'} />,
                            onSelect: () => void handleToggleReaction(targetPost),
                          });
                        }
                        if (canWrite) {
                          items.push({
                            id: 'ov-reply',
                            label: 'Reply',
                            icon: <MessageSquare size={14} />,
                            onSelect: () => {
                              if (!opts.isReply && !expandedThreads.has(id)) {
                                toggleThread(id);
                              }
                              requestAnimationFrame(() => {
                                replyTextareaRefs.current[opts.rootId]?.focus();
                              });
                            },
                          });
                        }
                        if (!isHiddenSpoiler && targetPost.body) {
                          items.push({
                            id: 'ov-copy-text',
                            label: 'Copy text',
                            icon: <Copy size={14} />,
                            onSelect: () => {
                              void platformBridge.copyText(targetPost.body);
                            },
                          });
                        }
                        items.push(
                          { kind: 'separator' },
                          {
                            id: 'ov-profile',
                            label: `View ${authorDisplay} profile`,
                            icon: <User size={14} />,
                            onSelect: () => openAuthorProfile(targetPost),
                          },
                        );
                        if (targetPost.canReport && !targetPost.canDelete && !isReported) {
                          items.push({
                            id: 'ov-report',
                            label: opts.isReply ? 'Report reply' : 'Report post',
                            icon: <Flag size={14} />,
                            onSelect: () => {
                              setReportReason(11);
                              setReportNote('');
                              setReportError(null);
                              setReportTarget({ postId: id, isReply: opts.isReply });
                            },
                          });
                        }
                        if (canWrite && targetPost.canDelete && !targetPost.official) {
                          items.push(
                            { kind: 'separator' },
                            {
                              id: 'ov-delete',
                              label: opts.isReply ? 'Delete reply' : 'Delete post',
                              icon: <Trash2 size={14} />,
                              danger: true,
                              onSelect: () => setConfirmDeleteId(id),
                            },
                          );
                        }
                        contextMenu.open(e, items);
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => openAuthorProfile(targetPost)}
                        aria-label={`View profile for ${authorDisplay}`}
                        style={{ alignSelf: 'flex-start' }}
                      >
                        <UserAvatar
                          label={authorDisplay}
                          url={avatarUrl}
                          size={opts.isReply ? 26 : 32}
                          isPakka={isPakkaAuthor(undefined, cleanAuthor, targetPost.official)}
                        />
                      </button>

                      <div className="gm-verse-post-main">
                        <div className="gm-verse-post-head">
                          <button
                            type="button"
                            className={`gm-verse-author ${targetPost.official ? 'is-official' : ''}`}
                            onClick={() => openAuthorProfile(targetPost)}
                          >
                            {authorDisplay}
                          </button>
                          {targetPost.official && <PakkaBadge />}
                          {targetPost.created && (
                            <span className="gm-verse-time">{formatDateTime(targetPost.created)}</span>
                          )}
                        </div>

                        {isHiddenSpoiler ? (
                          <button
                            type="button"
                            className="gm-spoiler-gate"
                            onClick={() =>
                              setRevealedSpoilers((prev) => new Set(prev).add(id))
                            }
                          >
                            <Eye size={14} />
                            {ui("ui.Spoiler · Click to reveal")}
                          </button>
                        ) : (
                          <>
                            {targetPost.body && (
                              <div className="gm-verse-body">
                                <FormattedText text={targetPost.body} query={activeSearchTerm} />
                              </div>
                            )}

                            {(inlineImages.length > 0 || inlineVideos.length > 0) && (
                              <div className="gm-verse-media">
                                {inlineImages.map(({ src, isDrawing }) => (
                                  <InlineMedia
                                    key={src}
                                    kind="image"
                                    src={src}
                                    alt={isDrawing ? `Drawing by ${authorDisplay}` : `Media by ${authorDisplay}`}
                                    isDrawing={isDrawing}
                                    onOpenLightbox={(url, alt, drawing) =>
                                      setLightbox({ url, alt, isDrawing: drawing })
                                    }
                                  />
                                ))}
                                {inlineVideos.map((src) => (
                                  <InlineMedia
                                    key={src}
                                    kind="video"
                                    src={src}
                                    alt={`Video by ${authorDisplay}`}
                                  />
                                ))}
                              </div>
                            )}
                          </>
                        )}

                        <div className="gm-verse-foot">
                          {(canReact || targetPost.yeahs > 0) && (
                            <button
                              type="button"
                              className={`gm-react-pill is-heart ${targetPost.yeahed ? 'is-mine' : ''}`}
                              disabled={!canReact || isBusyReact}
                              onClick={() => void handleToggleReaction(targetPost)}
                              title={targetPost.yeahed ? ui("ui.Remove heart") : ui("ui.Heart post")}
                            >
                              <Heart size={12} fill={targetPost.yeahed ? 'currentColor' : 'none'} />
                              <span>{targetPost.yeahs}</span>
                            </button>
                          )}

                          {reactionEntries.map(([emoji, count]) => {
                            const mine = Boolean(targetPost.myReactions?.[emoji]);
                            return (
                              <button
                                key={emoji}
                                type="button"
                                className={`gm-react-pill ${mine ? 'is-mine' : ''}`}
                                disabled={!canReactEmoji || isBusyReact}
                                onClick={() => void handleToggleReaction(targetPost, emoji)}
                              >
                                <span>{emoji}</span>
                                <span>{count}</span>
                              </button>
                            );
                          })}

                          {canReactEmoji && (
                            <div className="gm-emoji-wrap">
                              <button
                                type="button"
                                className="gm-react-pill"
                                disabled={isBusyReact || !canAddNewEmoji}
                                title={
                                  canAddNewEmoji
                                    ? ui("ui.Add emoji reaction")
                                    : `Limit of ${MAX_REACTIONS} reactions reached`
                                }
                                aria-label={ui("ui.Add emoji reaction")}
                                onClick={() =>
                                  setEmojiPickerPost((curr) => (curr === id ? null : id))
                                }
                              >
                                <SmilePlus size={12} />
                              </button>
                              {emojiPickerPost === id && (
                                <div className="gm-emoji-popover">
                                  <EmojiPicker
                                    onSelect={(emoji) => void handleToggleReaction(targetPost, emoji)}
                                    onClose={() => setEmojiPickerPost(null)}
                                  />
                                </div>
                              )}
                            </div>
                          )}

                          {!opts.isReply && (canWrite || replyCount > 0) && (
                            <button
                              type="button"
                              className={`gm-react-pill${isExpanded ? ' is-mine' : ''}`}
                              aria-expanded={isExpanded}
                              onClick={() => toggleThread(id)}
                            >
                              <MessageSquare size={12} />
                              <span>
                                {replyCount === 1
                                  ? '1 reply'
                                  : replyCount > 1
                                    ? `${replyCount} replies`
                                    : ui("ui.Reply")}
                              </span>
                            </button>
                          )}

                          <div className="gm-post-actions">
                            {!isHiddenSpoiler && targetPost.body && (
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ color: copiedPostId === id ? 'var(--teal)' : undefined }}
                                title={copiedPostId === id ? ui("ui.Copied") : ui("ui.Copy text")}
                                aria-label={copiedPostId === id ? ui("ui.Copied") : ui("ui.Copy text")}
                                onClick={() => {
                                  void platformBridge.copyText(targetPost.body);
                                  setCopiedPostId(id);
                                  window.setTimeout(
                                    () => setCopiedPostId((curr) => (curr === id ? null : curr)),
                                    1400,
                                  );
                                }}
                              >
                                {copiedPostId === id ? <Check size={13} /> : <Copy size={13} />}
                              </button>
                            )}
                            {targetPost.canReport && !targetPost.canDelete && (
                              <button
                                type="button"
                                className="icon-btn"
                                disabled={isReported}
                                title={isReported ? ui("ui.Reported") : opts.isReply ? ui("ui.Report reply") : ui("ui.Report post")}
                                aria-label={isReported ? ui("ui.Reported") : opts.isReply ? ui("ui.Report reply") : ui("ui.Report post")}
                                onClick={() => {
                                  setReportReason(11);
                                  setReportNote('');
                                  setReportError(null);
                                  setReportTarget({ postId: id, isReply: opts.isReply });
                                }}
                              >
                                <Flag size={13} />
                              </button>
                            )}
                            {canWrite && targetPost.canDelete && !targetPost.official && (
                              <button
                                type="button"
                                className="icon-btn is-danger"
                                title={ui("ui.Delete")}
                                aria-label={ui("ui.Delete")}
                                onClick={() => setConfirmDeleteId(id)}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>

                        {isConfirmDelete && (
                          <div className="gm-confirm-row">
                            <span>{opts.isReply ? ui("ui.Delete your reply?") : ui("ui.Delete your post?")}</span>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => void handleDeletePost(id, opts.isReply ? opts.rootId : undefined)}
                            >
                              {ui("ui.Delete")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              {ui("ui.Cancel")}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                };

                const rootId = String(post.id);
                const isExpanded = expandedThreads.has(rootId);
                const replies = threadReplies[rootId] ?? [];
                const isLoadingThread = threadLoading.has(rootId);
                const threadErr = threadErrors[rootId];
                const rDraft = replyDrafts[rootId] ?? '';
                const rSpoiler = Boolean(replySpoilers[rootId]);
                const rFile = replyFiles[rootId] ?? null;
                const rSending = Boolean(replySending[rootId]);
                const rErr = replyErrors[rootId];
                const rRunes = countRunes(rDraft);
                const rOver = rRunes > MAX_RUNES;

                return (
                  <article key={rootId} className="gm-verse-thread-group">
                    {renderPostNode(post, { isReply: false, rootId })}

                    {isExpanded && (
                      <div className="gm-verse-inline-thread" aria-label={ui("ui.Thread replies")}>
                        {isLoadingThread && replies.length === 0 ? (
                          <div className="gm-verse-thread-status">
                            <RefreshCw size={12} className="gm-spin" />
                            <span>{ui("ui.Loading replies…")}</span>
                          </div>
                        ) : threadErr ? (
                          <div className="gm-banner is-error">
                            <AlertCircle size={13} />
                            <span className="gm-banner-text">{threadErr}</span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void loadInlineThread(rootId, false)}
                            >
                              {ui("ui.Retry")}
                            </button>
                          </div>
                        ) : replies.length === 0 ? (
                          <div className="gm-verse-thread-status">{ui("ui.No replies yet.")}</div>
                        ) : (
                          <div className="gm-verse-reply-list">
                            {replies.map((reply) => renderPostNode(reply, { isReply: true, rootId }))}
                          </div>
                        )}

                        {canWrite && (
                          <div className="gm-verse-inline-composer">
                            {rErr && (
                              <div className="gm-banner is-error" role="alert">
                                <AlertCircle size={13} />
                                <span className="gm-banner-text">{rErr}</span>
                              </div>
                            )}
                            {rFile && (
                              <div className="gm-file-chip">
                                <ImageIcon size={12} />
                                <span>
                                  {rFile.name} ({formatBytes(rFile.size)})
                                </span>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  style={{ width: 18, height: 18 }}
                                  aria-label={ui("ui.Remove reply attachment")}
                                  onClick={() => setReplyFiles((prev) => ({ ...prev, [rootId]: null }))}
                                >
                                  <X size={11} />
                                </button>
                              </div>
                            )}
                            <textarea
                              ref={(el) => {
                                replyTextareaRefs.current[rootId] = el;
                                if (el) autoResizeTextarea(el, { minHeight: 44, maxHeight: 110 });
                              }}
                              rows={2}
                              value={rDraft}
                              placeholder={ui("ui.Write an inline reply… (Ctrl+Enter to send)")}
                              aria-label={ui("ui.Inline reply")}
                              onChange={(e) => {
                                const val = e.target.value;
                                setReplyDrafts((prev) => ({ ...prev, [rootId]: val }));
                                autoResizeTextarea(e.currentTarget, { minHeight: 44, maxHeight: 110 });
                              }}
                              onPaste={(e) =>
                                handlePasteMedia(
                                  e,
                                  (file) => setReplyFiles((prev) => ({ ...prev, [rootId]: file })),
                                  (msg) => setReplyErrors((prev) => ({ ...prev, [rootId]: msg })),
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                  e.preventDefault();
                                  void handlePublishReply(rootId);
                                }
                              }}
                            />
                            <div className="gm-composer-bar">
                              <div className="gm-composer-left">
                                <input
                                  ref={(el) => {
                                    replyFileInputsRef.current[rootId] = el;
                                  }}
                                  type="file"
                                  accept="video/mp4,image/gif,image/png,image/jpeg,.mp4,.gif,.png,.jpg,.jpeg"
                                  style={{ display: 'none' }}
                                  onChange={(e) => handlePickReplyFile(rootId, e)}
                                />
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label={ui("ui.Attach reply media")}
                                  title={ui("ui.Attach MP4 (≤16 MiB) or GIF/PNG/JPEG (≤8 MiB)")}
                                  onClick={() => replyFileInputsRef.current[rootId]?.click()}
                                >
                                  <Paperclip size={13} />
                                </button>
                                <span className="gm-emoji-wrap">
                                  <button
                                    type="button"
                                    className={`icon-btn ${replyPickerPostId === rootId ? 'is-active' : ''}`}
                                    aria-label={ui("ui.Reply emoji, GIFs, and stickers")}
                                    title={ui("ui.Emoji, GIFs, and stickers")}
                                    onClick={() =>
                                      setReplyPickerPostId((cur) => (cur === rootId ? null : rootId))
                                    }
                                  >
                                    <SmilePlus size={13} />
                                  </button>
                                  {replyPickerPostId === rootId && (
                                    <div className="gm-emoji-popover">
                                      <MediaPicker
                                        onSelectEmoji={(emoji) => {
                                          setReplyDrafts((prev) => ({
                                            ...prev,
                                            [rootId]: `${prev[rootId] ?? ''}${emoji}`,
                                          }));
                                          setReplyPickerPostId(null);
                                        }}
                                        onSelectSticker={(token) => {
                                          if (!rDraft.trim() && !rFile) {
                                            void handlePublishReply(rootId, { body: token, file: null });
                                          } else {
                                            const sep = rDraft && !rDraft.endsWith(' ') && !rDraft.endsWith('\n') ? ' ' : '';
                                            setReplyDrafts((prev) => ({ ...prev, [rootId]: `${rDraft}${sep}${token}` }));
                                            setReplyPickerPostId(null);
                                          }
                                        }}
                                        onSelectGif={(item) => void handlePickReplyGif(rootId, item)}
                                        onClose={() => setReplyPickerPostId(null)}
                                      />
                                    </div>
                                  )}
                                </span>
                                <button
                                  type="button"
                                  className={`chip ${rSpoiler ? 'is-active' : ''}`}
                                  aria-pressed={rSpoiler}
                                  onClick={() =>
                                    setReplySpoilers((prev) => ({ ...prev, [rootId]: !prev[rootId] }))
                                  }
                                >
                                  {rSpoiler ? <EyeOff size={11} /> : <Eye size={11} />}
                                  {ui("ui.Spoiler")}
                                </button>
                              </div>
                              <div className="gm-composer-right">
                                <span className={`gm-rune-counter ${rOver ? 'is-over' : ''}`}>
                                  {rRunes}/{MAX_RUNES}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={rSending || rOver || (!rDraft.trim() && !rFile)}
                                  onClick={() => void handlePublishReply(rootId)}
                                >
                                  <Send size={12} />
                                  {rSending ? ui("ui.Sending…") : ui("ui.Reply")}
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* Pagination (Newer / Older) */}
          {(page > 1 || hasMore) && (
            <div className="gm-pagination">
              {page > 1 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {ui("ui.Newer posts")}
                </button>
              )}
              {hasMore && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {ui("ui.Older posts (page")} {page + 1})
                </button>
              )}
            </div>
          )}
            </>
          )}
        </div>
      </div>

      {/* Post & Reply Composer */}
      {canWrite ? (
        <div className="gm-composer">
          {composerError && (
            <div className="gm-banner is-error" role="alert">
              <AlertCircle size={14} />
              <span className="gm-banner-text">{composerError}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={ui("ui.Dismiss error")}
                onClick={() => setComposerError(null)}
              >
                <X size={13} />
              </button>
            </div>
          )}

          <MentionAutocomplete
            items={mentionSuggestions}
            selectedIndex={mentionIdx}
            onSelect={applyMention}
          />

          {pickedFile && (
            <div className="gm-file-chip">
              {pickedFile.type === 'video/mp4' || pickedFile.name.toLowerCase().endsWith('.mp4') ? (
                <Video size={13} />
              ) : (
                <ImageIcon size={13} />
              )}
              <span>
                {pickedFile.name} ({formatBytes(pickedFile.size)})
              </span>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 20, height: 20 }}
                aria-label={ui("ui.Remove attachment")}
                onClick={() => setPickedFile(null)}
              >
                <X size={12} />
              </button>
            </div>
          )}

          <div className="gm-composer-box">
            <textarea
              ref={composerRef}
              rows={2}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setComposerCursor(e.target.selectionStart ?? e.target.value.length);
                setMentionIdx(0);
                setMentionDismissedAt(null);
                if (composerError) setComposerError(null);
              }}
              onClick={(e) => {
                setComposerCursor(e.currentTarget.selectionStart ?? draft.length);
              }}
              onKeyUp={(e) => {
                setComposerCursor(e.currentTarget.selectionStart ?? draft.length);
              }}
              onKeyDown={handleComposerKeyDown}
              onPaste={(e) =>
                handlePasteMedia(e, (file) => setPickedFile(file), (msg) => setComposerError(msg))
              }
              placeholder={ui("ui.Write a public post on OpenVerse… (Ctrl+Enter to send)")}
            />
            <div className="gm-composer-bar">
              <div className="gm-composer-left">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,image/gif,image/png,image/jpeg,.mp4,.gif,.png,.jpg,.jpeg"
                  style={{ display: 'none' }}
                  onChange={handlePickFile}
                />
                <button
                  type="button"
                  className={`btn btn-ghost btn-sm ${pickedFile ? 'is-active' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  title={ui("ui.Attach MP4 (≤16 MiB) or GIF/PNG/JPEG (≤8 MiB)")}
                >
                  <Paperclip size={13} />
                  {ui("ui.Media")}
                </button>
                <span className="gm-emoji-wrap">
                  <button
                    type="button"
                    className={`icon-btn ${composerPickerOpen ? 'is-active' : ''}`}
                    aria-label={ui("ui.Emoji, GIFs, and stickers")}
                    title={ui("ui.Emoji, GIFs, and stickers")}
                    onClick={() => setComposerPickerOpen((o) => !o)}
                  >
                    <SmilePlus size={14} />
                  </button>
                  {composerPickerOpen && (
                    <div className="gm-emoji-popover">
                      <MediaPicker
                        onSelectEmoji={handleInsertTopEmoji}
                        onSelectSticker={handlePickTopSticker}
                        onSelectGif={(item) => void handlePickTopGif(item)}
                        onClose={() => setComposerPickerOpen(false)}
                      />
                    </div>
                  )}
                </span>
                <button
                  type="button"
                  className={`chip ${spoiler ? 'is-active' : ''}`}
                  aria-pressed={spoiler}
                  onClick={() => setSpoiler((s) => !s)}
                >
                  {spoiler ? <EyeOff size={12} /> : <Eye size={12} />}
                  {ui("ui.Spoiler")}
                </button>
              </div>

              <div className="gm-composer-right">
                <span className={`gm-rune-counter ${overLimit ? 'is-over' : ''}`}>
                  {runeCount}/{MAX_RUNES}
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={sending || overLimit || (!draft.trim() && !pickedFile)}
                  onClick={() => void handlePublish()}
                >
                  <Send size={13} />
                  {sending ? ui("ui.Posting…") : ui("ui.Post")}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : feed ? (
        <div className="gm-composer">
          <div className="gm-banner">
            <ShieldAlert size={14} />
            <span className="gm-banner-text">
              {ui("ui.This OpenVerse community is currently read-only for your account.")}
            </span>
          </div>
        </div>
      ) : null}

      {/* In-App Media Lightbox */}
      {lightbox && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.alt}
          onClick={() => setLightbox(null)}
        >
          <div className="gm-lightbox-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="gm-lightbox-head">
              <span className="truncate">{lightbox.alt}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={ui("ui.Close image preview")}
                onClick={() => setLightbox(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="gm-lightbox-stage">
              <img
                src={lightbox.url}
                alt={lightbox.alt}
                referrerPolicy="no-referrer"
                className={`gm-lightbox-img${lightbox.isDrawing ? ' is-drawing' : ''}`}
              />
            </div>
          </div>
        </div>
      )}

      {/* Private Report Modal */}
      {reportTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="verse-report-title"
          onClick={() => !reportBusy && setReportTarget(null)}
        >
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 id="verse-report-title">
                {ui("ui.Report")} {reportTarget.isReply ? 'reply' : 'post'} {ui("ui.privately")}
              </h3>
              <button
                type="button"
                className="icon-btn"
                aria-label={ui("ui.Close")}
                disabled={reportBusy}
                onClick={() => setReportTarget(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ marginTop: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
                {ui("ui.Reports are sent privately to OpenPak moderators and are never visible to other players.")}
              </p>

              <div className="gm-report-reasons" role="radiogroup" aria-label={ui("ui.Report reason")}>
                {REPORT_REASONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    role="radio"
                    aria-checked={reportReason === r.id}
                    className={`gm-report-option ${reportReason === r.id ? 'is-selected' : ''}`}
                    onClick={() => setReportReason(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                  {ui("ui.Optional note (")}{countRunes(reportNote)}/{MAX_RUNES})
                </span>
                <textarea
                  className="textarea"
                  rows={3}
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  placeholder={ui("ui.Add helpful context for moderators…")}
                />
              </label>

              {reportError && (
                <div className="gm-banner is-error" style={{ marginTop: 10 }} role="alert">
                  <AlertCircle size={14} />
                  <span className="gm-banner-text">{reportError}</span>
                </div>
              )}
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn-sm"
                disabled={reportBusy}
                onClick={() => setReportTarget(null)}
              >
                {ui("ui.Cancel")}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={reportBusy || countRunes(reportNote) > MAX_RUNES}
                onClick={() => void handleSubmitReport()}
              >
                {reportBusy ? ui("ui.Submitting…") : ui("ui.Submit report")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
