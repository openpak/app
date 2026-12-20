import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Bell,
  BellOff,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Flame,
  Gamepad2,
  Heart,
  History,
  Image as ImageIcon,
  Link2,
  Lock,
  Megaphone,
  MessageSquare,
  Paperclip,
  Pin,
  PinOff,
  RefreshCw,
  Reply,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldAlert,
  SmilePlus,
  Trash2,
  User,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { isPakkaAuthor, PakkaBadge, PLATFORM_CATALOGUE, UserAvatar } from '../components/BrandIcons';
import { useContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { MentionAutocomplete } from '../components/MentionAutocomplete';
import { MediaPicker } from '../components/MediaPicker';
import { useAutoResizeTextarea } from '../hooks/useAutoResizeTextarea';
import {
  EmojiPicker,
  FormattedText,
  applyFormattingShortcut,
} from '../components/RichMessage';
import { platformBridge } from '../platform/bridge';
import {
  buildMentionCandidates,
  detectMentionQuery,
  replaceMentionRange,
  type ExtraMentionUser,
  type MentionCandidate,
} from '../utils/mentions';
import type {
  CalendarEvent,
  CommunityAnnouncement,
  CommunityChannel,
  CommunityPost,
  CommunitySnapshot,
  GifItem,
  VerseFeed,
  VersePost,
} from '../api/types';
import './messaging.css';

export interface ChannelViewProps {
  channelName: string;
  highlightPostId?: number;
}

interface PendingAttachment {
  name: string;
  size: number;
  base64: string;
}

interface LightboxState {
  url: string;
  filename: string;
  zoom: number;
  panX: number;
  panY: number;
}

interface ShareModalState {
  post: CommunityPost;
  authorLabel: string;
}

const OPENPAK_ORIGIN = 'https://openpak.org';
const VERSE_ORIGIN = 'https://verse.openpak.org';
const MAX_TEXT_ATTACHMENT_BYTES = 1048576; // 1 MiB
const MAX_MEDIA_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MiB
const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_. ()-]*\.(png|jpe?g|gif|log|txt)$/i;
const IMAGE_FILENAME_RE = /\.(png|jpe?g|gif)$/i;
const REDUNDANT_ATTACHMENT_BODY_RE = /^Attachment(?::\s*.+)?$/;
const POST_LINK_RE = /(^|\n)openpak:\/\/post\/(?:[^/\s]+\/)?([1-9][0-9]{0,18})$/;

const channelDrafts = new Map<string, string>();

export function clearChannelDrafts(): void {
  channelDrafts.clear();
}
const SPOILER_RE = /\|\|([\s\S]*?)(?:\|\||$)/g;
const VERSE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const VERSE_REPORT_REASONS: Array<{ id: number; label: string }> = [
  { id: 11, label: 'Bullying or harassment' },
  { id: 12, label: 'Inappropriate content' },
  { id: 13, label: 'Spam or advertising' },
  { id: 15, label: 'Piracy' },
  { id: 20, label: 'Personal information' },
  { id: 23, label: 'Impersonation' },
  { id: 9, label: 'Something else' },
];

function makeNonce(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function countRunes(text: string): number {
  return Array.from(text).length;
}

function redactSpoilers(text: string): string {
  return (text || '').replace(SPOILER_RE, '[spoiler]');
}

function formatHandle(raw?: string | null, fallback = '@member'): string {
  if (!raw) return fallback;
  const clean = raw.trim().replace(/^@+/, '');
  return clean ? `@${clean}` : fallback;
}

function parseTimestamp(raw: unknown): Date | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const d = new Date(raw > 1e12 ? raw : raw * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function formatClock(date: Date | null): string {
  if (!date) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateTime(date: Date | null): string {
  if (!date) return '';
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} · ${formatClock(date)}`;
}

function formatDayLabel(date: Date | null): string {
  if (!date) return '';
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(date, now)) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return 'Yesterday';
  return date.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

function safeOpenPakMediaUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\s\\]/.test(trimmed)) return null;
  if (trimmed.startsWith('/media/') && !trimmed.startsWith('//')) {
    return `${OPENPAK_ORIGIN}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin === OPENPAK_ORIGIN && parsed.pathname.startsWith('/media/')) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function safeVerseExternalUrl(pathOrId: string, kind: 'path' | 'media' | 'video'): string | null {
  if (kind === 'media' || kind === 'video') {
    if (!VERSE_ID_RE.test(pathOrId)) return null;
    return `${VERSE_ORIGIN}/posts/${pathOrId}/${kind}`;
  }
  const trimmed = pathOrId.trim();
  if (!trimmed || /[\s\\]/.test(trimmed) || trimmed.startsWith('//')) return null;
  if (['/cdn/', '/avatars/', '/static/', '/posts/'].some((p) => trimmed.startsWith(p))) {
    return `${VERSE_ORIGIN}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin === VERSE_ORIGIN) return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + step)));
  }
  return btoa(chunks.join(''));
}

function base64ToUint8Array(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function guessMime(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'text/plain;charset=utf-8';
}

function ChannelAttachment({
  filename,
  size,
  onDownload,
  onOpenLightbox,
}: {
  filename: string;
  size?: number;
  onDownload: () => Promise<Uint8Array>;
  onOpenLightbox: (url: string, filename: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const isImage = IMAGE_FILENAME_RE.test(filename);

  useEffect(() => {
    if (!isImage) return;
    let active = true;
    let created: string | null = null;
    void onDownload()
      .then((bytes) => {
        if (!active) return;
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: guessMime(filename) });
        created = URL.createObjectURL(blob);
        setThumbUrl(created);
      })
      .catch(() => {
        // Keep manual preview/download fallback
      });
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [filename, isImage]);

  useEffect(() => {
    return () => {
      if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    };
  }, [thumbUrl]);

  const handleSave = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const bytes = await onDownload();
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: guessMime(filename) });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      setError('Attachment unavailable');
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    if (busy || !isImage) return;
    if (thumbUrl) {
      URL.revokeObjectURL(thumbUrl);
      setThumbUrl(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const bytes = await onDownload();
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: guessMime(filename) });
      setThumbUrl(URL.createObjectURL(blob));
    } catch {
      setError('Preview unavailable');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="msg-attach-wrap">
      <div className="msg-attach-bar">
        <button
          type="button"
          className="msg-attach-card"
          onClick={() => void handleSave()}
          disabled={busy}
        >
          {isImage ? <ImageIcon size={14} /> : <FileText size={14} />}
          <span className="msg-attach-name">{filename}</span>
          {typeof size === 'number' && size > 0 && (
            <span className="msg-attach-size">{Math.ceil(size / 1024)} KB</span>
          )}
          <Download size={13} />
        </button>
        {isImage && (
          <button
            type="button"
            className="chip"
            onClick={() => void handlePreview()}
            disabled={busy}
          >
            {thumbUrl ? <EyeOff size={12} /> : <Eye size={12} />}
            {thumbUrl ? 'Hide' : 'Preview'}
          </button>
        )}
      </div>
      {thumbUrl && (
        <button
          type="button"
          className="msg-attach-thumb-btn"
          onClick={() => onOpenLightbox(thumbUrl, filename)}
          title="Click to zoom"
        >
          <img src={thumbUrl} alt={filename} className="msg-attach-thumb" />
        </button>
      )}
      {error && <span className="msg-time">{error}</span>}
    </div>
  );
}

function stripUpdateTitlePrefix(title: string): string {
  let out = (title || '').trim();
  while (out) {
    const lower = out.toLowerCase();
    if (lower.startsWith('@everyone')) {
      out = out.slice('@everyone'.length).replace(/^[ \t:\-–—·]+/, '');
    } else if (lower.startsWith('@here')) {
      out = out.slice('@here'.length).replace(/^[ \t:\-–—·]+/, '');
    } else {
      break;
    }
  }
  return out.trim();
}

function normalizeUpdateMatch(text: string): string {
  return stripUpdateTitlePrefix(text)
    .replace(/(\*\*|__|~~|[#*`])/g, '')
    .replace(/(?:\u2026|\.\.\.)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isDuplicateVerseUpdate(
  verseBody: string,
  fullEntries: Array<{ titleNorm: string; combinedNorm: string }>,
): boolean {
  const norm = normalizeUpdateMatch(verseBody);
  if (!norm) return true;
  const firstLine = normalizeUpdateMatch(verseBody.split('\n')[0] || '');
  const prefix = norm.slice(0, 48);
  return fullEntries.some((entry) => {
    if (!entry.titleNorm && !entry.combinedNorm) return false;
    if (
      entry.titleNorm &&
      (norm === entry.titleNorm ||
        norm.startsWith(entry.titleNorm) ||
        (firstLine.length >= 16 && entry.titleNorm.includes(firstLine)))
    ) {
      return true;
    }
    if (
      entry.combinedNorm &&
      (entry.combinedNorm.startsWith(norm) ||
        (prefix.length >= 40 && entry.combinedNorm.startsWith(prefix)))
    ) {
      return true;
    }
    return false;
  });
}

function collectUpdateImages(image?: unknown, images?: unknown): string[] {
  const out: string[] = [];
  const push = (val: unknown) => {
    if (typeof val !== 'string') return;
    const trimmed = val.trim();
    if (trimmed && !out.includes(trimmed)) out.push(trimmed);
  };
  if (Array.isArray(images)) {
    for (const entry of images) push(entry);
  }
  push(image);
  return out;
}

function PakkaNewsImage({
  image,
  alt,
  baseUrl,
  token,
  inGallery = false,
  onOpen,
}: {
  image?: string;
  alt: string;
  baseUrl: string;
  token: string | null;
  inGallery?: boolean;
  onOpen: (url: string, filename: string) => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!image || typeof image !== 'string') return;
    const trimmed = image.trim();
    if (!trimmed) return;
    let active = true;
    let created: string | null = null;

    // Direct safe OpenPak media path or authenticated news archive image
    const isDirect = trimmed.startsWith('https://openpak.org/') || trimmed.startsWith('/media/') || trimmed.startsWith('/static/');
    const url = isDirect
      ? trimmed.startsWith('/') ? `${baseUrl}${trimmed}` : trimmed
      : `${baseUrl}/api/v1/me/community/news?image=${encodeURIComponent(trimmed)}`;

    if (isDirect) {
      setBlobUrl(url);
      return;
    }

    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    fetch(url, { headers })
      .then((res) => {
        if (!res.ok) throw new Error('Image unavailable');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        created = URL.createObjectURL(blob);
        setBlobUrl(created);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [baseUrl, image, token]);

  if (!image || failed || !blobUrl) return null;

  return (
    <button
      type="button"
      className="msg-update-img-btn"
      onClick={() => onOpen(blobUrl, alt || 'Announcement image')}
      title="View full image"
    >
      <img
        src={blobUrl}
        alt={alt}
        loading="lazy"
        className={`msg-update-img${inGallery ? ' is-gallery' : ''}`}
        onError={() => setFailed(true)}
      />
    </button>
  );
}

export function ChannelView({ channelName, highlightPostId }: ChannelViewProps) {
  const {
    client,
    account,
    channels,
    catalogue,
    members,
    friends,
    prefs,
    isStaff,
    setProfilePopover,
    refreshCommunity,
    clearChannelUnread,
    toggleSubscribedPlatform,
    subscribeLive,
  } = useApp();

  const channelMeta: CommunityChannel | undefined = useMemo(
    () => channels.find((c) => c.name === channelName),
    [channels, channelName],
  );
  const channelMetaRef = useRef<CommunityChannel | undefined>(undefined);
  channelMetaRef.current = channelMeta;

  const platformSlug =
    channelName === 'wiiu' ? 'wii-u' : channelName === 'xbox360' ? 'xbox-360' : channelName;
  const isPlatformChannel =
    channelMeta?.category === 'platforms' ||
    PLATFORM_CATALOGUE.some((p) => p.slug === platformSlug);
  const isPlatformPinned = prefs.subscribedPlatforms.some(
    (raw) => (raw === 'wiiu' ? 'wii-u' : raw === 'xbox360' ? 'xbox-360' : raw) === platformSlug,
  );

  const isUpdates = channelName === 'updates';
  const isRules = channelName === 'rules';
  const isVerseBacked = Boolean(
    !isUpdates &&
      !isRules &&
      channelMeta?.verse_url &&
      channelMeta.private !== true &&
      channelMeta.history !== false,
  );

  const [earlierMessages, setEarlierMessages] = useState(false);
  const mode: 'updates' | 'rules' | 'verse' | 'chat' = isUpdates
    ? 'updates'
    : isRules
      ? 'rules'
      : isVerseBacked && !earlierMessages
        ? 'verse'
        : 'chat';

  // Community chat / updates / rules state
  const [snap, setSnap] = useState<CommunitySnapshot | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [newsItems, setNewsItems] = useState<any[]>([]);
  const [updatesVersePosts, setUpdatesVersePosts] = useState<VersePost[]>([]);
  const [rulesDoc, setRulesDoc] = useState<{ title?: string; body?: string; date?: string } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // OpenVerse state
  const [verseFeed, setVerseFeed] = useState<VerseFeed | null>(null);
  const [verseSort, setVerseSort] = useState<'fresh' | 'popular'>('fresh');
  const [versePage, setVersePage] = useState(1);
  const [verseThread, setVerseThread] = useState<string | null>(null);
  const [verseSpoiler, setVerseSpoiler] = useState(false);
  const [verseFile, setVerseFile] = useState<File | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(() => new Set());
  const [versePickerPostId, setVersePickerPostId] = useState<string | null>(null);
  const [reactingIds, setReactingIds] = useState<Set<string>>(() => new Set());
  const [reportedPosts, setReportedPosts] = useState<Set<string>>(() => new Set());

  // Report modal (OpenVerse)
  const [reportModal, setReportModal] = useState<{ postId: string; isReply: boolean } | null>(null);
  const [reportReason, setReportReason] = useState<number>(11);
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Cross-channel share modal
  const [shareModal, setShareModal] = useState<ShareModalState | null>(null);
  const [shareDest, setShareDest] = useState('');
  const [shareNote, setShareNote] = useState('');
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  // Mute menu popover
  const [muteMenuOpen, setMuteMenuOpen] = useState(false);
  const [muteBusy, setMuteBusy] = useState(false);

  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [highlightId, setHighlightId] = useState<string | number | null>(null);

  // Inline confirm & copy
  const [confirmAction, setConfirmAction] = useState<{
    kind: 'remove' | 'report' | 'verse-delete';
    id: string | number;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Composer state
  const [draft, setDraftState] = useState(() => channelDrafts.get(channelName) ?? '');
  const setDraft = useCallback(
    (next: string | ((prev: string) => string)) => {
      setDraftState((prev) => {
        const value = typeof next === 'function' ? next(prev) : next;
        if (value) channelDrafts.set(channelName, value);
        else channelDrafts.delete(channelName);
        return value;
      });
    },
    [channelName],
  );
  const [composerCursor, setComposerCursor] = useState(0);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [mentionDismissedAt, setMentionDismissedAt] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: number; author: string; preview: string } | null>(
    null,
  );
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [composerPickerOpen, setComposerPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [scrolledUp, setScrolledUp] = useState(false);

  // Lightbox
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const panDragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  // Refs
  const feedRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const contextMenu = useContextMenu();
  useAutoResizeTextarea(composerRef, draft, { minHeight: 22, maxHeight: 92 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const muteMenuRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const shouldSnapBottomRef = useRef(true);
  const nonceRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const readThroughRef = useRef(0);

  // Reset state when channel changes
  useEffect(() => {
    setEarlierMessages(false);
    setSnap(null);
    setPosts([]);
    setUpdatesVersePosts([]);
    setVerseFeed(null);
    setVerseSort('fresh');
    setVersePage(1);
    setVerseThread(null);
    setVerseSpoiler(false);
    setVerseFile(null);
    setDraftState(channelDrafts.get(channelName) ?? '');
    setComposerCursor(0);
    setMentionIdx(0);
    setMentionDismissedAt(null);
    setReplyTo(null);
    setAttachment(null);
    setComposerPickerOpen(false);
    setSendError(null);
    setConfirmAction(null);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchIndex(0);
    setHighlightId(null);
    setMuteMenuOpen(false);
    setShareModal(null);
    setReportModal(null);
    nonceRef.current = null;
    readThroughRef.current = 0;
    shouldSnapBottomRef.current = true;
    isNearBottomRef.current = true;
  }, [channelName]);

  // Close mute menu on outside click
  useEffect(() => {
    if (!muteMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (muteMenuRef.current && !muteMenuRef.current.contains(e.target as Node)) {
        setMuteMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [muteMenuOpen]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setScrolledUp(false);
  }, []);

  const focusMessageById = useCallback((id: string | number) => {
    setHighlightId(id);
    requestAnimationFrame(() => {
      const el = feedRef.current?.querySelector(`[data-msg-id="${CSS.escape(String(id))}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }, []);

  // Load channel data
  const loadChannel = useCallback(
    async (opts: { background?: boolean; before?: number } = {}) => {
      const seq = ++loadSeqRef.current;
      if (opts.background) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        if (mode === 'updates' || mode === 'rules') {
          const [communityData, newsData] = await Promise.all([
            client.community({ action: 'list', channel: channelName }),
            client.getNews().catch(() => ({ items: [], rules: null })),
          ]);
          if (seq !== loadSeqRef.current) return;
          const sorted = [...(communityData.posts ?? [])].sort((a, b) => Number(a.id) - Number(b.id));
          setSnap(communityData);
          setPosts(sorted);
          setNewsItems(Array.isArray(newsData?.items) ? newsData.items : []);
          setRulesDoc(newsData?.rules && typeof newsData.rules === 'object' ? newsData.rules : null);

          const ch = communityData.channels?.find((c) => c.name === channelName);
          if (mode === 'updates' && (ch?.verse_url || channelMetaRef.current?.verse_url)) {
            const verseData = await client
              .verse({ channel: 'updates', action: 'fresh', page: 1 })
              .catch(() => null);
            if (seq !== loadSeqRef.current) return;
            setUpdatesVersePosts(Array.isArray(verseData?.posts) ? verseData.posts : []);
          } else {
            setUpdatesVersePosts([]);
          }

          const meta = channelMetaRef.current;
          if (
            ch?.unread ||
            (ch?.unread_count ?? 0) > 0 ||
            meta?.unread ||
            (meta?.unread_count ?? 0) > 0
          ) {
            clearChannelUnread(channelName);
            client
              .community({
                action: 'read',
                channel: channelName,
                post: sorted[sorted.length - 1]?.id ?? 0,
              })
              .then(() => refreshCommunity())
              .catch(() => {});
          }
        } else if (mode === 'verse') {
          const cmd: Record<string, unknown> = {
            channel: channelName,
            action: verseThread ? 'thread' : verseSort,
            page: versePage,
          };
          if (verseThread) cmd.post = verseThread;
          const data = await client.verse(cmd);
          if (seq !== loadSeqRef.current) return;
          setVerseFeed(data);
          if (versePage <= 1 && !opts.background) {
            const cur = channelMetaRef.current;
            if (cur?.unread || (cur?.unread_count ?? 0) > 0) {
              clearChannelUnread(channelName);
              void refreshCommunity();
            }
          }
        } else {
          const cmd: Record<string, unknown> = {
            action: 'list',
            channel: channelName,
          };
          if (opts.before) cmd.before = opts.before;
          const data = await client.community(cmd);
          if (seq !== loadSeqRef.current) return;

          const sorted = [...(data.posts ?? [])].sort((a, b) => Number(a.id) - Number(b.id));
          setSnap(data);
          setPosts((prev) => {
            if (opts.before) {
              const byId = new Map<number, CommunityPost>();
              for (const p of sorted) byId.set(p.id, p);
              for (const p of prev) byId.set(p.id, p);
              return Array.from(byId.values()).sort((a, b) => a.id - b.id);
            }
            if (opts.background && prev.length > 0 && sorted.length > 0) {
              const oldestFreshId = sorted[0].id;
              const earlier = prev.filter((p) => p.id < oldestFreshId);
              if (earlier.length > 0) {
                const byId = new Map<number, CommunityPost>();
                for (const p of earlier) byId.set(p.id, p);
                for (const p of sorted) byId.set(p.id, p);
                return Array.from(byId.values()).sort((a, b) => a.id - b.id);
              }
            }
            return sorted;
          });

          const ch = data.channels?.find((c) => c.name === channelName);
          const maxId = sorted[sorted.length - 1]?.id ?? 0;
          if (
            (ch?.unread || (ch?.unread_count ?? 0) > 0) &&
            (maxId > readThroughRef.current || maxId === 0) &&
            isNearBottomRef.current &&
            document.visibilityState === 'visible'
          ) {
            readThroughRef.current = maxId;
            clearChannelUnread(channelName);
            client
              .community({ action: 'read', channel: channelName, post: maxId })
              .then(() => refreshCommunity())
              .catch(() => {
                readThroughRef.current = 0;
              });
          }
        }
      } catch (err: any) {
        if (seq === loadSeqRef.current && !opts.background) {
          setError(err?.message || `Could not load #${channelName}.`);
        }
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [channelName, clearChannelUnread, client, mode, refreshCommunity, versePage, verseSort, verseThread],
  );

  useEffect(() => {
    void loadChannel();
  }, [loadChannel]);

  // Focus post linked via openpak://post/<channel>/<id>
  useEffect(() => {
    if (!highlightPostId || loading) return;
    if (!posts.some((p) => p.id === highlightPostId)) return;
    shouldSnapBottomRef.current = false;
    focusMessageById(highlightPostId);
  }, [focusMessageById, highlightPostId, loading, posts]);

  // Live updates
  useEffect(() => {
    return subscribeLive((ev) => {
      if (
        (ev.kind === 'channel' && mode !== 'verse') ||
        (ev.kind === 'verse' && (mode === 'verse' || mode === 'updates'))
      ) {
        void loadChannel({ background: true });
      }
    });
  }, [loadChannel, mode, subscribeLive]);

  // Snap to bottom on chat load / new posts
  useEffect(() => {
    if (loading) return;
    if (mode === 'updates' || mode === 'rules') return;
    if (mode === 'verse' && verseSort === 'popular' && !verseThread) return;
    if (shouldSnapBottomRef.current || isNearBottomRef.current) {
      shouldSnapBottomRef.current = false;
      requestAnimationFrame(() => scrollToBottom('auto'));
    }
  }, [loading, mode, posts.length, verseFeed?.posts?.length, verseSort, verseThread, scrollToBottom]);

  // Keyboard shortcuts (Ctrl/Cmd+F, Escape)
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if (e.key === 'Escape') {
        if (lightbox) setLightbox(null);
        else if (shareModal) setShareModal(null);
        else if (reportModal) setReportModal(null);
        else if (muteMenuOpen) setMuteMenuOpen(false);
        else if (versePickerPostId) setVersePickerPostId(null);
        else if (confirmAction) setConfirmAction(null);
        else if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
        } else if (replyTo) {
          setReplyTo(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmAction, lightbox, muteMenuOpen, replyTo, reportModal, searchOpen, shareModal, versePickerPostId]);

  const activeChannel: CommunityChannel | undefined = useMemo(
    () => snap?.channels?.find((c) => c.name === channelName) ?? channelMeta,
    [snap?.channels, channelName, channelMeta],
  );

  const canWriteChat =
    mode === 'chat' && !earlierMessages && activeChannel?.write === true;
  const canReactChat = mode === 'chat' && !earlierMessages && activeChannel?.react === true;
  const canManageChat = mode === 'chat' && activeChannel?.manage === true;
  const canWriteVerse = mode === 'verse' && verseFeed?.writable === true;

  // Writable destinations for Cross-channel Share modal
  const shareDestinations = useMemo(() => {
    const sourceList = snap?.channels ?? channels;
    return sourceList.filter(
      (c) =>
        c.name !== channelName &&
        c.write === true &&
        !c.verse_url &&
        c.name !== 'updates' &&
        c.name !== 'rules',
    );
  }, [snap?.channels, channels, channelName]);

  // Author resolution
  const resolvePostAuthor = useCallback(
    (post: CommunityPost) => {
      if (isPakkaAuthor(post.author, post.handle, post.official)) {
        return {
          accountId: post.author,
          label: 'Pakka',
          avatarUrl: './pakka.png',
          isSelf: false,
          isOfficial: true,
        };
      }
      const isSelf =
        post.own === true || (Boolean(account?.account_id) && post.author === account?.account_id);
      if (isSelf && account) {
        return {
          accountId: account.account_id,
          label: formatHandle(account.handle, account.display_name || 'You'),
          avatarUrl: account.avatar_url ?? null,
          isSelf: true,
          isOfficial: false,
        };
      }
      const m = members.find((x) => x.account_id === post.author);
      const f = friends.find((x) => x.account_id === post.author);
      const handle = post.handle || m?.handle || f?.handle || f?.display_name;
      return {
        accountId: post.author,
        label: formatHandle(handle, 'Community member'),
        avatarUrl: post.avatar_url || m?.avatar_url || f?.avatar_url || null,
        isSelf: false,
        isOfficial: Boolean(post.official),
      };
    },
    [account, friends, members],
  );

  const openProfile = (opts: {
    accountId: string;
    handle: string;
    avatarUrl?: string | null;
  }) => {
    const clean = opts.handle.replace(/^@+/, '');
    const m = members.find((x) => x.account_id === opts.accountId || x.handle.toLowerCase() === clean.toLowerCase());
    setProfilePopover({
      accountId: m?.account_id || opts.accountId,
      fallbackHandle: clean,
      fallbackAvatarUrl: opts.avatarUrl ?? m?.avatar_url ?? null,
      role: m?.role,
      status: m?.status,
      game: m?.game,
    });
  };

  // Ordered OpenVerse posts
  const versePostsOrdered = useMemo<VersePost[]>(() => {
    const list = Array.isArray(verseFeed?.posts) ? [...verseFeed.posts] : [];
    if (verseThread) return list;
    if (verseSort === 'fresh') return list.reverse();
    return list;
  }, [verseFeed, verseSort, verseThread]);

  const channelExtraHandles = useMemo<ExtraMentionUser[]>(() => {
    const list: ExtraMentionUser[] = [];
    for (const p of versePostsOrdered) {
      const clean = String(p.author || '').trim().replace(/^@+/, '');
      if (clean && !p.official) list.push({ handle: clean, avatarUrl: p.avatar });
    }
    for (const p of posts) {
      const clean = String(p.handle || '').trim().replace(/^@+/, '');
      if (clean && !isPakkaAuthor(p.author, p.handle, p.official)) {
        list.push({ handle: clean, avatarUrl: p.avatar_url });
      }
    }
    return list;
  }, [posts, versePostsOrdered]);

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
      extraHandles: channelExtraHandles,
      catalogue,
      channels,
    });
  }, [account?.handle, catalogue, channelExtraHandles, channels, friends, isStaff, members, mentionDismissedAt, mentionMatch]);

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
    nonceRef.current = null;
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(nextCursor, nextCursor);
    });
  };

  // Active & upcoming events for matching game/platform channel (never Updates — events live in Calendar)
  const activeEvents = useMemo<CalendarEvent[]>(() => {
    if (isUpdates || isRules) return [];
    const now = Date.now();
    const list = Array.isArray(snap?.events) ? snap.events : [];
    return list.filter((ev) => {
      const endMs = parseTimestamp(ev.end)?.getTime() ?? 0;
      if (endMs <= now) return false;
      return ev.channel === channelName;
    });
  }, [snap?.events, isUpdates, isRules, channelName]);

  const unifiedUpdates = useMemo(() => {
    if (mode !== 'updates') return [];
    const announcements = snap?.announcements ?? [];
    const fullEntries: Array<{ titleNorm: string; combinedNorm: string }> = [];

    type UnifiedUpdateEntry =
      | {
          kind: 'announcement';
          id: string;
          date: Date | null;
          dateMs: number | null;
          order: number;
          ann: CommunityAnnouncement;
          title: string;
          images: string[];
        }
      | {
          kind: 'news';
          id: string;
          date: Date | null;
          dateMs: number | null;
          order: number;
          item: any;
          title: string;
          images: string[];
        }
      | {
          kind: 'verse';
          id: string;
          date: Date | null;
          dateMs: number | null;
          order: number;
          post: VersePost;
        };

    const entries: UnifiedUpdateEntry[] = [];
    let order = 0;

    announcements.forEach((ann, idx) => {
      const cleanedTitle = stripUpdateTitlePrefix(ann.title || '');
      const date = parseTimestamp(ann.date);
      fullEntries.push({
        titleNorm: normalizeUpdateMatch(cleanedTitle),
        combinedNorm: normalizeUpdateMatch(`${cleanedTitle} ${ann.body || ''}`),
      });
      entries.push({
        kind: 'announcement',
        id: `ann-${ann.key || ann.title || idx}`,
        date,
        dateMs: date ? date.getTime() : null,
        order: order++,
        ann,
        title: cleanedTitle,
        images: collectUpdateImages(ann.image, ann.images),
      });
    });

    newsItems.forEach((item, idx) => {
      const cleanedTitle = stripUpdateTitlePrefix(item.title || '');
      const date = parseTimestamp(item.date);
      fullEntries.push({
        titleNorm: normalizeUpdateMatch(cleanedTitle),
        combinedNorm: normalizeUpdateMatch(`${cleanedTitle} ${item.body || ''}`),
      });
      entries.push({
        kind: 'news',
        id: `news-${item.key || item.title || idx}`,
        date,
        dateMs: date ? date.getTime() : null,
        order: order++,
        item,
        title: cleanedTitle || 'OpenPak Update',
        images: collectUpdateImages(item.image, item.images),
      });
    });

    updatesVersePosts.forEach((post) => {
      if (isDuplicateVerseUpdate(post.body || '', fullEntries)) return;
      const date = parseTimestamp(post.created);
      entries.push({
        kind: 'verse',
        id: `uverse-${post.id}`,
        date,
        dateMs: date ? date.getTime() : null,
        order: order++,
        post,
      });
    });

    entries.sort((a, b) => {
      if (a.dateMs !== null && b.dateMs !== null) {
        if (b.dateMs !== a.dateMs) return b.dateMs - a.dateMs;
        return a.order - b.order;
      }
      if (a.dateMs !== null) return -1;
      if (b.dateMs !== null) return 1;
      return a.order - b.order;
    });
    return entries;
  }, [mode, newsItems, snap?.announcements, updatesVersePosts]);

  // Search matches across active view
  const searchMatches = useMemo<Array<{ id: string | number }>>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!searchOpen || !q) return [];
    if (mode === 'verse') {
      return versePostsOrdered
        .filter((p) => {
          if (p.author.toLowerCase().includes(q)) return true;
          if (p.spoiler && !revealedSpoilers.has(p.id)) return false;
          return (p.body || '').toLowerCase().includes(q);
        })
        .map((p) => ({ id: p.id }));
    }
    if (mode === 'updates') {
      const hits: Array<{ id: string | number }> = [];
      for (const entry of unifiedUpdates) {
        const hay =
          entry.kind === 'announcement'
            ? `${entry.title} ${entry.ann.body || ''}`
            : entry.kind === 'news'
              ? `${entry.title} ${entry.item.body || ''}`
              : `${entry.post.author || ''} ${entry.post.body || ''}`;
        if (hay.toLowerCase().includes(q)) {
          hits.push({ id: entry.id });
        }
      }
      return hits;
    }
    return posts
      .filter((p) => redactSpoilers(p.body || '').toLowerCase().includes(q))
      .map((p) => ({ id: p.id }));
  }, [mode, posts, revealedSpoilers, searchOpen, searchQuery, unifiedUpdates, versePostsOrdered]);

  const stepSearch = (delta: number) => {
    if (searchMatches.length === 0) return;
    const next = (searchIndex + delta + searchMatches.length) % searchMatches.length;
    setSearchIndex(next);
    focusMessageById(searchMatches[next].id);
  };

  // Notification mute toggle
  const toggleMuteScope = async (scope: 'channel' | 'category' | 'app') => {
    if (muteBusy || !activeChannel) return;
    const currentlyMuted =
      scope === 'channel'
        ? Boolean(activeChannel.channel_muted)
        : scope === 'category'
          ? Boolean(activeChannel.category_muted)
          : Boolean(activeChannel.app_muted);

    setMuteBusy(true);
    try {
      const cmd: Record<string, unknown> = {
        action: currentlyMuted ? 'unmute' : 'mute',
        channel: channelName,
        scope,
      };
      if (scope === 'category') cmd.target = activeChannel.category;
      const updated = await client.community(cmd);
      setSnap((prev) => (prev ? { ...prev, channels: updated.channels } : updated));
      await refreshCommunity();
    } catch (err: any) {
      setError(err?.message || 'Could not update mute settings.');
    } finally {
      setMuteBusy(false);
    }
  };

  // Community actions (dismiss_welcome, remind/forget, like/unlike, pin/unpin, remove, report)
  const runCommunityAction = async (action: string, extra: Record<string, unknown> = {}) => {
    try {
      const data = await client.community({
        action,
        channel: channelName,
        ...extra,
      });
      setConfirmAction(null);
      setSnap(data);
      if (Array.isArray(data.posts)) {
        setPosts([...data.posts].sort((a, b) => a.id - b.id));
      }
      if (action === 'dismiss_welcome') {
        await refreshCommunity();
      }
    } catch (err: any) {
      setSendError(err?.message || 'Action could not be completed.');
    }
  };

  // Attachment selection (chat & OpenVerse)
  const attachFile = async (file: File, forcedName?: string) => {
    const filename = forcedName || file.name;
    if (mode === 'verse') {
      const lower = filename.toLowerCase();
      const isMp4 = file.type === 'video/mp4' || lower.endsWith('.mp4');
      const isImg =
        ['image/gif', 'image/png', 'image/jpeg'].includes(file.type) ||
        /\.(gif|png|jpe?g)$/.test(lower);
      if (!isMp4 && !isImg) {
        setSendError('Only MP4 videos or GIF, PNG, and JPEG images are supported on OpenVerse.');
        return;
      }
      if (file.size < 1) {
        setSendError('Selected file is empty.');
        return;
      }
      if (isMp4 && file.size > 16 * 1024 * 1024) {
        setSendError('MP4 video must be 16 MiB or smaller for OpenVerse.');
        return;
      }
      if (isImg && file.size > 8 * 1024 * 1024) {
        setSendError('GIF, PNG, and JPEG attachments must be 8 MiB or smaller for OpenVerse.');
        return;
      }
      setVerseFile(file);
      setSendError(null);
      return;
    }
    const isImg = IMAGE_FILENAME_RE.test(filename);
    const maxBytes = isImg ? MAX_MEDIA_ATTACHMENT_BYTES : MAX_TEXT_ATTACHMENT_BYTES;
    if (
      file.size < 1 ||
      file.size > maxBytes ||
      filename.length > 96 ||
      !SAFE_FILENAME_RE.test(filename)
    ) {
      setSendError('Choose a PNG, JPEG, or GIF up to 4 MiB, or TXT/LOG up to 1 MiB, with a simple filename.');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      if (buf.byteLength < 1 || buf.byteLength > maxBytes) {
        setSendError(isImg ? 'Image/GIF exceeds 4 MiB limit.' : 'File exceeds 1 MiB limit.');
        return;
      }
      setAttachment({ name: filename, size: buf.byteLength, base64: arrayBufferToBase64(buf) });
      nonceRef.current = null;
      setSendError(null);
    } catch {
      setSendError('Could not read file.');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void attachFile(file);
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type === 'image/png' || item.type === 'image/gif' || item.type === 'image/jpeg') {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          const ext = item.type === 'image/gif' ? 'gif' : item.type === 'image/jpeg' ? 'jpg' : 'png';
          const stamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
          void attachFile(blob, `clipboard-${stamp}.${ext}`);
          return;
        }
      }
    }
  };

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (!canWriteChat && !canWriteVerse) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) void attachFile(file);
  };

  const sendDirectPayload = async (bodyText: string, fileAttachment?: PendingAttachment | null) => {
    if (sending) return;
    if (mode === 'verse' && canWriteVerse) {
      setSending(true);
      setSendError(null);
      try {
        const cmd: Record<string, unknown> = {
          channel: channelName,
          action: verseThread ? 'reply' : 'post',
          body: bodyText,
          spoiler: verseSpoiler,
        };
        if (verseThread) cmd.post = verseThread;
        await client.verse(cmd);
        setComposerPickerOpen(false);
        shouldSnapBottomRef.current = true;
        if (!verseThread) {
          setVerseSort('fresh');
          setVersePage(1);
        }
        await loadChannel({ background: false });
      } catch (err: any) {
        setSendError(err?.message || 'Could not publish to OpenVerse.');
      } finally {
        setSending(false);
      }
      return;
    }
    if (mode === 'chat' && canWriteChat) {
      nonceRef.current ??= makeNonce();
      setSending(true);
      setSendError(null);
      try {
        const cmd: Record<string, unknown> = {
          action: 'send',
          channel: channelName,
          body: bodyText || 'Attachment',
          nonce: nonceRef.current,
          post: replyTo?.id ?? 0,
        };
        if (fileAttachment) {
          cmd.filename = fileAttachment.name;
          cmd.attachment = fileAttachment.base64;
        }
        const data = await client.community(cmd);
        nonceRef.current = null;
        setReplyTo(null);
        setComposerPickerOpen(false);
        shouldSnapBottomRef.current = true;
        setSnap(data);
        if (Array.isArray(data.posts)) {
          setPosts([...data.posts].sort((a, b) => a.id - b.id));
        }
      } catch (err: any) {
        setSendError(err?.message || 'Delivery unconfirmed. Retry sending.');
      } finally {
        setSending(false);
      }
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    const start = composerRef.current?.selectionStart ?? composerCursor;
    const end = composerRef.current?.selectionEnd ?? start;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    setDraft(next);
    const caret = start + emoji.length;
    setComposerCursor(caret);
    nonceRef.current = null;
    setComposerPickerOpen(false);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(caret, caret);
    });
  };

  const handlePickSticker = (token: string) => {
    setComposerPickerOpen(false);
    if (!draft.trim() && !attachment && !verseFile) {
      void sendDirectPayload(token);
      return;
    }
    const sep = draft && !draft.endsWith('\n') && !draft.endsWith(' ') ? ' ' : '';
    const next = `${draft}${sep}${token}`;
    setDraft(next);
    setComposerCursor(next.length);
    nonceRef.current = null;
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const handlePickGif = async (item: GifItem) => {
    try {
      const file = await client.fetchGifAsFile(item);
      setComposerPickerOpen(false);
      if (mode === 'verse') {
        if (!draft.trim() && !verseFile) {
          setSending(true);
          setSendError(null);
          try {
            const cmd: Record<string, unknown> = {
              channel: channelName,
              action: verseThread ? 'reply' : 'post',
              body: '',
              spoiler: verseSpoiler,
            };
            if (verseThread) cmd.post = verseThread;
            await client.verseUpload(cmd, file);
            shouldSnapBottomRef.current = true;
            await loadChannel({ background: false });
          } catch (err: any) {
            setSendError(err?.message || 'Could not publish GIF.');
          } finally {
            setSending(false);
          }
          return;
        }
        await attachFile(file);
        return;
      }
      if (file.size > MAX_MEDIA_ATTACHMENT_BYTES) {
        setSendError('Selected GIF exceeds 4 MiB chat limit.');
        return;
      }
      const buf = await file.arrayBuffer();
      const pending: PendingAttachment = {
        name: file.name,
        size: buf.byteLength,
        base64: arrayBufferToBase64(buf),
      };
      if (!draft.trim() && !attachment) {
        await sendDirectPayload('Attachment', pending);
      } else {
        setAttachment(pending);
        nonceRef.current = null;
      }
    } catch (err: any) {
      setSendError(err?.message || 'Could not load selected GIF.');
    }
  };

  // Send message / OpenVerse post
  const handleSend = async () => {
    if (sending) return;
    const trimmed = draft.trim();

    if (mode === 'verse') {
      if (!canWriteVerse || (!trimmed && !verseFile)) return;
      if (countRunes(trimmed) > 280) {
        setSendError('OpenVerse posts are limited to 280 characters.');
        return;
      }
      setSending(true);
      setSendError(null);
      try {
        const cmd: Record<string, unknown> = {
          channel: channelName,
          action: verseThread ? 'reply' : 'post',
          body: trimmed,
          spoiler: verseSpoiler,
        };
        if (verseThread) cmd.post = verseThread;
        if (verseFile) {
          await client.verseUpload(cmd, verseFile);
        } else {
          await client.verse(cmd);
        }
        setDraft('');
        setVerseSpoiler(false);
        setVerseFile(null);
        shouldSnapBottomRef.current = true;
        if (!verseThread) {
          setVerseSort('fresh');
          setVersePage(1);
        }
        await loadChannel({ background: false });
      } catch (err: any) {
        setSendError(err?.message || 'Could not publish to OpenVerse.');
      } finally {
        setSending(false);
      }
      return;
    }

    if (mode === 'chat' && canWriteChat) {
      if (!trimmed && !attachment) return;
      if (trimmed.length > 1000) {
        setSendError('Messages are limited to 1000 characters.');
        return;
      }
      nonceRef.current ??= makeNonce();
      setSending(true);
      setSendError(null);
      try {
        const cmd: Record<string, unknown> = {
          action: 'send',
          channel: channelName,
          body: trimmed || 'Attachment',
          nonce: nonceRef.current,
          post: replyTo?.id ?? 0,
        };
        if (attachment) {
          cmd.filename = attachment.name;
          cmd.attachment = attachment.base64;
        }
        const data = await client.community(cmd);
        nonceRef.current = null;
        setDraft('');
        setReplyTo(null);
        setAttachment(null);
        shouldSnapBottomRef.current = true;
        setSnap(data);
        if (Array.isArray(data.posts)) {
          setPosts([...data.posts].sort((a, b) => a.id - b.id));
        }
      } catch (err: any) {
        setSendError(err?.message || 'Delivery unconfirmed. Retry sending.');
      } finally {
        setSending(false);
      }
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
    if ((e.ctrlKey || e.metaKey) && composerRef.current) {
      const handled = applyFormattingShortcut(
        composerRef.current,
        e.key,
        e.shiftKey,
        draft,
        (next) => {
          setDraft(next);
          nonceRef.current = null;
        },
      );
      if (handled) {
        e.preventDefault();
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  // Cross-channel share submit
  const handleShareSubmit = async () => {
    if (!shareModal || !shareDest || shareBusy) return;
    setShareBusy(true);
    setShareError(null);
    try {
      const note = shareNote.trim();
      const link = `openpak://post/${encodeURIComponent(channelName)}/${shareModal.post.id}`;
      const body = note ? `${note}\n${link}` : link;
      await client.community({
        action: 'send',
        channel: shareDest,
        body,
      });
      setShareModal(null);
      setShareNote('');
    } catch (err: any) {
      setShareError(err?.message || 'Could not share post to that channel.');
    } finally {
      setShareBusy(false);
    }
  };

  // Download community attachment
  const downloadCommunityAttachment = async (postId: number, expectedName: string): Promise<Uint8Array> => {
    const data: any = await client.community({
      action: 'download',
      channel: channelName,
      post: postId,
    });
    const encoded = data?.attachment;
    if (
      (data?.filename && data.filename !== expectedName) ||
      !SAFE_FILENAME_RE.test(expectedName) ||
      typeof encoded !== 'string' ||
      encoded.length > 1398104
    ) {
      throw new Error('Invalid attachment');
    }
    return base64ToUint8Array(encoded);
  };

  // OpenVerse mutations
  const toggleVerseReaction = async (post: VersePost, emoji?: string) => {
    if (reactingIds.has(post.id)) return;
    const isHeart = !emoji || emoji === '❤️';
    const active = isHeart ? post.yeahed : Boolean(post.myReactions?.[emoji!]);

    setReactingIds((prev) => new Set(prev).add(post.id));
    setVersePickerPostId(null);
    try {
      const cmd: Record<string, unknown> = {
        channel: channelName,
        action: isHeart ? (active ? 'unyeah' : 'yeah') : active ? 'unreact' : 'react',
        post: post.id,
      };
      if (!isHeart && emoji) cmd.emoji = emoji;
      const result = await client.verse(cmd);
      const updated = Array.isArray(result?.posts)
        ? result.posts.find((item: VersePost) => item.id === post.id)
        : null;
      if (updated) {
        setVerseFeed((prev) =>
          prev
            ? {
                ...prev,
                posts: prev.posts.map((item) =>
                  item.id === post.id
                    ? {
                        ...item,
                        yeahed: updated.yeahed,
                        yeahs: updated.yeahs,
                        reactions: updated.reactions,
                        myReactions: updated.myReactions,
                      }
                    : item,
                ),
              }
            : prev,
        );
      }
    } catch (err: any) {
      setSendError(err?.message || 'Could not update reaction.');
    } finally {
      setReactingIds((prev) => {
        const next = new Set(prev);
        next.delete(post.id);
        return next;
      });
    }
  };

  const deleteVersePost = async (id: string) => {
    setConfirmAction(null);
    try {
      await client.verse({ channel: channelName, action: 'delete', post: id });
      if (verseThread === id) setVerseThread(null);
      await loadChannel({ background: false });
    } catch (err: any) {
      setSendError(err?.message || 'Could not delete OpenVerse post.');
    }
  };

  const submitVerseReport = async () => {
    if (!reportModal || reportBusy) return;
    if (countRunes(reportNote) > 280) {
      setReportError('Keep your note under 280 characters.');
      return;
    }
    setReportBusy(true);
    setReportError(null);
    try {
      await client.verse({
        channel: channelName,
        action: 'report',
        post: reportModal.postId,
        reason: reportReason,
        body: reportNote.trim(),
      });
      setReportedPosts((prev) => new Set(prev).add(reportModal.postId));
      setReportModal(null);
      setReportNote('');
    } catch (err: any) {
      setReportError(err?.message || 'Could not submit report.');
    } finally {
      setReportBusy(false);
    }
  };

  const copyText = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1400);
  };

  const postById = useMemo(() => {
    const map = new Map<number, CommunityPost>();
    for (const p of posts) map.set(p.id, p);
    return map;
  }, [posts]);

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = dist < 72;
    isNearBottomRef.current = near;
    setScrolledUp(!near && el.scrollHeight > el.clientHeight + 120);
  };

  // Lightbox drag handlers
  const handleLightboxMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!lightbox || lightbox.zoom <= 1) return;
    panDragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: lightbox.panX,
      origY: lightbox.panY,
    };
  };

  const handleLightboxMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!panDragRef.current.active) return;
    const dx = e.clientX - panDragRef.current.startX;
    const dy = e.clientY - panDragRef.current.startY;
    setLightbox((prev) =>
      prev ? { ...prev, panX: panDragRef.current.origX + dx, panY: panDragRef.current.origY + dy } : null,
    );
  };

  const handleLightboxMouseUp = () => {
    panDragRef.current.active = false;
  };

  /* ── Render Modes ──────────────────────────────────────────────────────── */

  const renderEventCard = (ev: CalendarEvent) => {
    const start = parseTimestamp(ev.start);
    const end = parseTimestamp(ev.end);
    const now = Date.now();
    const isLive = Boolean(start && end && start.getTime() <= now && now < end.getTime());
    const when =
      start && end
        ? `${formatDateTime(start)} – ${formatClock(end)}`
        : start
          ? formatDateTime(start)
          : '';

    return (
      <article key={ev.id} className={`msg-event-card ${isLive ? 'is-live' : ''}`}>
        <div className="msg-event-meta">
          <span className={`badge ${isLive ? 'badge-teal' : ''}`}>
            {isLive ? '● Live now' : 'Upcoming'}
          </span>
          {ev.game && <span>{ev.game}</span>}
          {when && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Calendar size={11} /> {when}
            </span>
          )}
        </div>
        <h4 className="msg-event-title">{ev.title}</h4>
        {ev.detail && (
          <div className="msg-body">
            <FormattedText text={ev.detail} query={searchOpen ? searchQuery : undefined} />
          </div>
        )}
        {ev.code && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="msg-event-code">Room code: {ev.code}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => copyText(`ev-${ev.id}`, ev.code!)}
            >
              {copiedKey === `ev-${ev.id}` ? <Check size={12} /> : <Copy size={12} />}
              {copiedKey === `ev-${ev.id}` ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
        <div className="msg-foot">
          <button
            type="button"
            className={`chip ${ev.remind ? 'is-active' : ''}`}
            onClick={() =>
              void runCommunityAction(ev.remind ? 'forget' : 'remind', { event: ev.id })
            }
          >
            {ev.remind ? <BellOff size={12} /> : <Bell size={12} />}
            {ev.remind ? 'Remove reminder' : 'Remind me'}
          </button>
        </div>
      </article>
    );
  };

  const renderAnnouncementCard = (
    id: string,
    ann: CommunityAnnouncement,
    cleanedTitle: string,
    date: Date | null,
    images: string[],
  ) => {
    const isEdited = typeof ann.revision === 'number' && ann.revision > 1;
    const isCancelled = ann.cancelled === true;

    return (
      <article
        key={id}
        data-msg-id={id}
        className={[
          'msg-pakka-card',
          isCancelled ? 'is-cancelled' : '',
          highlightId === id ? 'is-highlighted' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="msg-pakka-head">
          <UserAvatar label="Pakka" size={28} isPakka />
          <strong style={{ fontSize: 13 }}>Pakka</strong>
          <PakkaBadge />
          {ann.source && <span className="badge">{ann.source}</span>}
          {date && <span className="msg-time">{formatDateTime(date)}</span>}
          {typeof ann.revision === 'number' && ann.revision > 0 && (
            <span className="badge">
              rev {ann.revision}
              {isEdited ? ' · edited' : ''}
            </span>
          )}
          {isCancelled && <span className="badge badge-danger">Cancelled</span>}
        </div>
        {cleanedTitle && (
          <h3 className="msg-pakka-title">
            <FormattedText text={cleanedTitle} query={searchOpen ? searchQuery : undefined} />
          </h3>
        )}
        {ann.body && (
          <div className="msg-body">
            <FormattedText text={ann.body} query={searchOpen ? searchQuery : undefined} />
          </div>
        )}
        {images.length > 0 && (
          <div className={`msg-update-gallery${images.length > 1 ? ' is-multi' : ''}`}>
            {images.map((img) => (
              <PakkaNewsImage
                key={img}
                image={img}
                alt={cleanedTitle || 'Announcement'}
                baseUrl={client.baseUrl}
                token={client.token}
                inGallery={images.length > 1}
                onOpen={(url, filename) => setLightbox({ url, filename, zoom: 1, panX: 0, panY: 0 })}
              />
            ))}
          </div>
        )}
      </article>
    );
  };

  const renderUpdatesView = () => {
    const hasAnything = snap?.welcome === true || unifiedUpdates.length > 0;

    return (
      <div className="view-narrow">
        {snap?.welcome === true && (
          <article className="msg-pakka-card is-welcome">
            <div className="msg-pakka-head">
              <UserAvatar label="Pakka" size={28} isPakka />
              <strong style={{ fontSize: 13.5 }}>Welcome to OpenPak</strong>
              <PakkaBadge />
              <span className="msg-time">Only visible to you</span>
            </div>
            <div className="msg-body">
              Link your consoles in Account settings, follow your favorite games from the sidebar,
              and join live rooms in Find players. Keep private credentials and friend codes out of
              public channels.
            </div>
            <div className="msg-foot">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void runCommunityAction('dismiss_welcome')}
              >
                Dismiss
              </button>
            </div>
          </article>
        )}

        {unifiedUpdates.length > 0 && (
          <>
            <div className="msg-section-label">Latest Updates</div>
            {unifiedUpdates.map((entry) => {
              if (entry.kind === 'announcement') {
                return renderAnnouncementCard(
                  entry.id,
                  entry.ann,
                  entry.title,
                  entry.date,
                  entry.images,
                );
              }
              if (entry.kind === 'news') {
                const { item, title, date, images, id } = entry;
                return (
                  <article
                    key={id}
                    data-msg-id={id}
                    className={`msg-pakka-card ${highlightId === id ? 'is-highlighted' : ''}`}
                  >
                    <div className="msg-pakka-head">
                      <UserAvatar label="Pakka" size={26} isPakka />
                      <strong style={{ fontSize: 13 }}>Pakka</strong>
                      <PakkaBadge />
                      {date && <span className="msg-time">{formatDateTime(date)}</span>}
                    </div>
                    <h3 className="msg-pakka-title">
                      <FormattedText text={title} query={searchOpen ? searchQuery : undefined} />
                    </h3>
                    {item.body && (
                      <div className="msg-body">
                        <FormattedText
                          text={item.body}
                          query={searchOpen ? searchQuery : undefined}
                        />
                      </div>
                    )}
                    {images.length > 0 && (
                      <div className={`msg-update-gallery${images.length > 1 ? ' is-multi' : ''}`}>
                        {images.map((img) => (
                          <PakkaNewsImage
                            key={img}
                            image={img}
                            alt={title || 'Update image'}
                            baseUrl={client.baseUrl}
                            token={client.token}
                            inGallery={images.length > 1}
                            onOpen={(url, filename) =>
                              setLightbox({ url, filename, zoom: 1, panX: 0, panY: 0 })
                            }
                          />
                        ))}
                      </div>
                    )}
                  </article>
                );
              }

              const { post: p, date, id } = entry;
              const authorLabel = formatHandle(p.author, '@member');
              const isOfficial = p.official === true;
              const avatarUrl =
                typeof p.avatar === 'string' && p.avatar
                  ? safeVerseExternalUrl(p.avatar, 'path') ?? safeOpenPakMediaUrl(p.avatar)
                  : null;
              const inlineImages: string[] = [];
              const inlineVideos: string[] = [];
              if ((p as any).attachment === true) {
                const u = safeVerseExternalUrl(p.id, 'media');
                if (u) inlineImages.push(u);
              } else if (typeof p.attachment === 'string' && p.attachment) {
                const u = safeVerseExternalUrl(p.attachment, 'path') ?? safeOpenPakMediaUrl(p.attachment);
                if (u) inlineImages.push(u);
              }
              if (p.video === true) {
                const u = safeVerseExternalUrl(p.id, 'video');
                if (u) inlineVideos.push(u);
              } else if (typeof p.video === 'string' && p.video) {
                const u = safeVerseExternalUrl(p.video, 'path') ?? safeOpenPakMediaUrl(p.video);
                if (u) inlineVideos.push(u);
              }
              if (typeof p.image === 'string' && p.image) {
                const u = safeVerseExternalUrl(p.image, 'path') ?? safeOpenPakMediaUrl(p.image);
                if (u && !inlineImages.includes(u)) inlineImages.push(u);
              }
              return (
                <article
                  key={id}
                  data-msg-id={id}
                  className={`msg-pakka-card ${highlightId === id ? 'is-highlighted' : ''}`}
                >
                  <div className="msg-pakka-head">
                    <UserAvatar
                      label={authorLabel}
                      url={avatarUrl}
                      size={26}
                      isPakka={isPakkaAuthor(undefined, authorLabel, isOfficial)}
                    />
                    <strong style={{ fontSize: 13 }}>
                      {isPakkaAuthor(undefined, authorLabel, isOfficial) ? 'Pakka' : authorLabel}
                    </strong>
                    {isOfficial && <PakkaBadge />}
                    {date && <span className="msg-time">{formatDateTime(date)}</span>}
                  </div>
                  {p.body && (
                    <div className="msg-body">
                      <FormattedText
                        text={p.body}
                        query={searchOpen ? searchQuery : undefined}
                      />
                    </div>
                  )}
                  {inlineImages.length > 0 && (
                    <div className={`msg-update-gallery${inlineImages.length > 1 ? ' is-multi' : ''}`}>
                      {inlineImages.map((url) => (
                        <button
                          key={url}
                          type="button"
                          className="msg-update-img-btn"
                          onClick={() =>
                            setLightbox({
                              url,
                              filename: 'Update media',
                              zoom: 1,
                              panX: 0,
                              panY: 0,
                            })
                          }
                        >
                          <img
                            src={url}
                            alt="Update media"
                            className={`msg-update-img${inlineImages.length > 1 ? ' is-gallery' : ''}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                  {inlineVideos.map((url) => (
                    <video
                      key={url}
                      src={url}
                      controls
                      preload="metadata"
                      playsInline
                      style={{
                        display: 'block',
                        marginTop: 6,
                        maxWidth: 'min(480px, 100%)',
                        maxHeight: 340,
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-subtle)',
                        background: '#000',
                      }}
                    />
                  ))}
                </article>
              );
            })}
          </>
        )}

        {!hasAnything && !loading && (
          <div className="empty-state">
            <Megaphone size={22} />
            <strong>No updates yet</strong>
            <p>Official announcements and events from Pakka will appear here.</p>
          </div>
        )}
      </div>
    );
  };

  const renderRulesView = () => (
    <div className="view-narrow">
      {rulesDoc ? (
        <article className="msg-pakka-card">
          <div className="msg-pakka-head">
            <UserAvatar label="Pakka" size={28} isPakka />
            <strong style={{ fontSize: 13.5 }}>Pakka</strong>
            <PakkaBadge />
            {rulesDoc.date && (
              <span className="msg-time">Updated {formatDateTime(parseTimestamp(rulesDoc.date))}</span>
            )}
          </div>
          <h3 className="msg-pakka-title">{rulesDoc.title || 'OpenPak Community Rules'}</h3>
          <div className="msg-body">
            <FormattedText
              text={rulesDoc.body || ''}
              query={searchOpen ? searchQuery : undefined}
            />
          </div>
        </article>
      ) : !loading ? (
        <div className="empty-state">
          <ShieldAlert size={22} />
          <strong>Community Rules</strong>
          <p>Synchronized rules from Pakka are currently unavailable.</p>
        </div>
      ) : null}
    </div>
  );

  const renderVerseFeed = () => {
    const canReact = verseFeed?.canReact === true;
    const canReactEmoji = verseFeed?.canReactEmoji === true;
    const isTopDown = verseSort === 'popular' && !verseThread;
    const hasMore = verseFeed?.more === true && versePage < 10000;

    return (
      <div className={`msg-feed-stack ${isTopDown ? 'is-top-down' : ''}`}>
        {!verseThread && verseSort === 'fresh' && hasMore && (
          <div className="msg-load-more-row">
            <button
              type="button"
              className="btn btn-sm"
              disabled={loading}
              onClick={() => setVersePage((p) => p + 1)}
            >
              Older posts (page {versePage + 1})
            </button>
          </div>
        )}

        {versePostsOrdered.length === 0 && !loading ? (
          <div className="empty-state">
            <Gamepad2 size={22} />
            <strong>No posts yet</strong>
            <p>
              {canWriteVerse
                ? `Start the first OpenVerse discussion in #${channelName}.`
                : 'No OpenVerse posts found on this page.'}
            </p>
          </div>
        ) : (
          versePostsOrdered.map((p) => {
            const authorLabel = formatHandle(p.author, '@member');
            const isOfficial = p.official === true;
            const created = parseTimestamp(p.created);
            const isHiddenSpoiler = p.spoiler === true && !revealedSpoilers.has(p.id);
            const avatarUrl =
              (typeof p.avatar === 'string' && p.avatar
                ? safeVerseExternalUrl(p.avatar, 'path') ?? safeOpenPakMediaUrl(p.avatar)
                : null);
            const isBusyReact = reactingIds.has(p.id);
            const isReported = reportedPosts.has(p.id);
            const isRoot = Boolean(verseThread && p.id === verseThread);
            const isConfirmDel = confirmAction?.kind === 'verse-delete' && confirmAction.id === p.id;
            const hasPicker = versePickerPostId === p.id;
            const emojiEntries = Object.entries(p.reactions ?? {}).filter(
              ([, count]) => typeof count === 'number' && count > 0,
            );

            const inlineImages: Array<{ url: string; isDrawing: boolean }> = [];
            const inlineVideos: string[] = [];
            const pushVerseImage = (url: string, isDrawing: boolean) => {
              if (!inlineImages.some((item) => item.url === url)) {
                inlineImages.push({ url, isDrawing });
              }
            };
            if ((p as any).attachment === true) {
              const u = safeVerseExternalUrl(p.id, 'media');
              if (u) pushVerseImage(u, false);
            } else if (typeof p.attachment === 'string' && p.attachment) {
              const ext = safeVerseExternalUrl(p.attachment, 'path') ?? safeOpenPakMediaUrl(p.attachment);
              if (ext) pushVerseImage(ext, false);
            }
            if (p.video === true) {
              const u = safeVerseExternalUrl(p.id, 'video');
              if (u) inlineVideos.push(u);
            } else if (typeof p.video === 'string' && p.video) {
              const u = safeVerseExternalUrl(p.video, 'path') ?? safeOpenPakMediaUrl(p.video);
              if (u) inlineVideos.push(u);
            }
            if (typeof p.drawing === 'string' && p.drawing) {
              const u = safeVerseExternalUrl(p.drawing, 'path') ?? safeOpenPakMediaUrl(p.drawing);
              if (u) pushVerseImage(u, true);
            }
            if (typeof p.image === 'string' && p.image) {
              const u = safeVerseExternalUrl(p.image, 'path') ?? safeOpenPakMediaUrl(p.image);
              if (u) pushVerseImage(u, p.image.includes('/paintings/'));
            }

            return (
              <div
                key={p.id}
                data-msg-id={p.id}
                className={[
                  'msg-row',
                  'is-group-start',
                  isRoot ? 'is-thread-root' : '',
                  highlightId === p.id ? 'is-highlighted' : '',
                  hasPicker ? 'has-open-picker' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onContextMenu={(e) => {
                  const sel = window.getSelection?.()?.toString().trim() || '';
                  const items: ContextMenuItem[] = [];
                  if (sel) {
                    items.push(
                      {
                        id: 'vc-copy-sel',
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
                      id: 'vc-heart',
                      label: p.yeahed ? 'Remove heart' : 'Heart',
                      icon: <Heart size={14} fill={p.yeahed ? 'currentColor' : 'none'} />,
                      onSelect: () => void toggleVerseReaction(p),
                    });
                  }
                  if (!verseThread && (canWriteVerse || (p.replies ?? 0) > 0)) {
                    items.push({
                      id: 'vc-reply',
                      label: 'Open thread / Reply',
                      icon: <MessageSquare size={14} />,
                      onSelect: () => {
                        shouldSnapBottomRef.current = true;
                        setVerseThread(p.id);
                        setSearchOpen(false);
                        setSearchQuery('');
                      },
                    });
                  }
                  if (!isHiddenSpoiler && p.body) {
                    items.push({
                      id: 'vc-copy-text',
                      label: 'Copy post text',
                      icon: <Copy size={14} />,
                      onSelect: () => copyText(`v-${p.id}`, p.body),
                    });
                  }
                  items.push(
                    { kind: 'separator' },
                    {
                      id: 'vc-profile',
                      label: `View ${authorLabel} profile`,
                      icon: <User size={14} />,
                      onSelect: () =>
                        openProfile({
                          accountId: p.author,
                          handle: p.author,
                          avatarUrl,
                        }),
                    },
                  );
                  if (p.canReport && !p.canDelete && !isReported) {
                    items.push({
                      id: 'vc-report',
                      label: 'Report post',
                      icon: <Flag size={14} />,
                      onSelect: () => {
                        setReportReason(11);
                        setReportNote('');
                        setReportError(null);
                        setReportModal({ postId: p.id, isReply: Boolean(verseThread && !isRoot) });
                      },
                    });
                  }
                  if (canWriteVerse && p.canDelete && !isOfficial) {
                    items.push(
                      { kind: 'separator' },
                      {
                        id: 'vc-delete',
                        label: 'Delete post',
                        icon: <Trash2 size={14} />,
                        danger: true,
                        onSelect: () => setConfirmAction({ kind: 'verse-delete', id: p.id }),
                      },
                    );
                  }
                  contextMenu.open(e, items);
                }}
              >
                <div className="msg-gutter">
                  <button
                    type="button"
                    className="msg-avatar-btn"
                    onClick={() =>
                      openProfile({
                        accountId: p.author,
                        handle: p.author,
                        avatarUrl,
                      })
                    }
                    aria-label={`View profile for ${authorLabel}`}
                  >
                    <UserAvatar
                      label={authorLabel}
                      url={avatarUrl}
                      size={32}
                      isPakka={isPakkaAuthor(undefined, authorLabel, isOfficial)}
                    />
                  </button>
                </div>

                <div className="msg-main">
                  <div className="msg-head">
                    <button
                      type="button"
                      className="msg-author"
                      onClick={() =>
                        openProfile({
                          accountId: p.author,
                          handle: p.author,
                          avatarUrl,
                        })
                      }
                    >
                      {authorLabel}
                    </button>
                    {isOfficial && <PakkaBadge />}
                    {created && <span className="msg-time">{formatDateTime(created)}</span>}
                  </div>

                  {isHiddenSpoiler ? (
                    <div>
                      <button
                        type="button"
                        className="msg-spoiler-gate"
                        onClick={() => setRevealedSpoilers((prev) => new Set(prev).add(p.id))}
                      >
                        <Eye size={13} /> Reveal spoiler
                      </button>
                    </div>
                  ) : (
                    <>
                      {p.body && (
                        <div className="msg-body">
                          <FormattedText
                            text={p.body}
                            query={searchOpen ? searchQuery : undefined}
                          />
                        </div>
                      )}
                      {inlineImages.map(({ url, isDrawing }) => (
                        <button
                          key={url}
                          type="button"
                          className="msg-attach-thumb-btn"
                          onClick={() =>
                            setLightbox({
                              url,
                              filename: isDrawing ? `Drawing by ${authorLabel}` : `Media by ${authorLabel}`,
                              zoom: 1,
                              panX: 0,
                              panY: 0,
                            })
                          }
                        >
                          <img
                            src={url}
                            alt={isDrawing ? `Drawing by ${authorLabel}` : 'Post media'}
                            className="msg-attach-thumb"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            style={
                              isDrawing
                                ? {
                                    background: '#fff',
                                    width: 'min(420px, 100%)',
                                    aspectRatio: '320 / 120',
                                    imageRendering: 'pixelated',
                                  }
                                : undefined
                            }
                          />
                        </button>
                      ))}
                      {inlineVideos.map((url) => (
                        <video
                          key={url}
                          src={url}
                          controls
                          preload="metadata"
                          playsInline
                          style={{
                            display: 'block',
                            marginTop: 6,
                            maxWidth: 'min(480px, 100%)',
                            maxHeight: 340,
                            borderRadius: 'var(--radius-md)',
                            border: '1px solid var(--border-subtle)',
                            background: '#000',
                          }}
                        />
                      ))}
                    </>
                  )}

                  <div className="msg-foot">
                    {(canReact || p.yeahs > 0) && (
                      <button
                        type="button"
                        className={`msg-react-pill is-heart ${p.yeahed ? 'is-mine' : ''}`}
                        disabled={!canReact || isBusyReact}
                        onClick={() => void toggleVerseReaction(p)}
                      >
                        <Heart size={12} fill={p.yeahed ? 'currentColor' : 'none'} />
                        <span>{p.yeahs}</span>
                      </button>
                    )}

                    {emojiEntries.map(([emoji, count]) => {
                      const mine = Boolean(p.myReactions?.[emoji]);
                      return (
                        <button
                          key={emoji}
                          type="button"
                          className={`msg-react-pill ${mine ? 'is-mine' : ''}`}
                          disabled={!canReactEmoji || isBusyReact}
                          onClick={() => void toggleVerseReaction(p, emoji)}
                        >
                          <span>{emoji}</span>
                          <span>{count}</span>
                        </button>
                      );
                    })}

                    {canReactEmoji && (
                      <span className="msg-picker-anchor">
                        <button
                          type="button"
                          className="msg-react-pill"
                          disabled={isBusyReact}
                          title="Add reaction"
                          onClick={() => setVersePickerPostId((c) => (c === p.id ? null : p.id))}
                        >
                          <SmilePlus size={12} />
                        </button>
                        {hasPicker && (
                          <div className="msg-picker-float">
                            <EmojiPicker
                              onSelect={(emoji) => void toggleVerseReaction(p, emoji)}
                              onClose={() => setVersePickerPostId(null)}
                            />
                          </div>
                        )}
                      </span>
                    )}

                    {!verseThread && (canWriteVerse || (p.replies ?? 0) > 0) && (
                      <button
                        type="button"
                        className="chip"
                        onClick={() => {
                          shouldSnapBottomRef.current = true;
                          setVerseThread(p.id);
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                      >
                        <MessageSquare size={11} />
                        {p.replies === 1
                          ? '1 reply'
                          : (p.replies ?? 0) > 1
                            ? `${p.replies} replies`
                            : 'Reply'}
                      </button>
                    )}
                  </div>

                  {isConfirmDel && (
                    <div className="msg-confirm-bar">
                      <span>{verseThread && !isRoot ? 'Delete your reply?' : 'Delete your post?'}</span>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void deleteVersePost(p.id)}
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setConfirmAction(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                <div className="msg-actions">
                  {canReact && (
                    <button
                      type="button"
                      className={`icon-btn ${p.yeahed ? 'is-active' : ''}`}
                      title={p.yeahed ? 'Remove heart' : 'Heart'}
                      onClick={() => void toggleVerseReaction(p)}
                    >
                      <Heart size={14} fill={p.yeahed ? 'currentColor' : 'none'} />
                    </button>
                  )}
                  {!isHiddenSpoiler && p.body && (
                    <button
                      type="button"
                      className="icon-btn"
                      title="Copy text"
                      onClick={() => copyText(`v-${p.id}`, p.body)}
                    >
                      {copiedKey === `v-${p.id}` ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  )}
                  {p.canReport && !p.canDelete && (
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={isReported}
                      title={isReported ? 'Reported' : 'Report post'}
                      onClick={() => {
                        setReportReason(11);
                        setReportNote('');
                        setReportError(null);
                        setReportModal({ postId: p.id, isReply: Boolean(verseThread && !isRoot) });
                      }}
                    >
                      <Flag size={14} />
                    </button>
                  )}
                  {canWriteVerse && p.canDelete && !isOfficial && (
                    <button
                      type="button"
                      className="icon-btn is-danger"
                      title="Delete post"
                      onClick={() => setConfirmAction({ kind: 'verse-delete', id: p.id })}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}

        {!verseThread && (versePage > 1 || (verseSort === 'popular' && hasMore)) && (
          <div className="msg-load-more-row" style={{ gap: 8 }}>
            {versePage > 1 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setVersePage((p) => Math.max(1, p - 1))}
              >
                Newer posts
              </button>
            )}
            {verseSort === 'popular' && hasMore && (
              <button type="button" className="btn btn-sm" onClick={() => setVersePage((p) => p + 1)}>
                Older posts
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderStandardChat = () => {
    const olderCursor = Number(snap?.older ?? 0);

    if (posts.length === 0 && activeEvents.length === 0 && !loading) {
      return (
        <div className="empty-state">
          <MessageSquare size={22} />
          <strong>No messages yet</strong>
          <p>
            {earlierMessages
              ? `No archived messages found in #${channelName}.`
              : canWriteChat
                ? `Start the conversation in #${channelName}.`
                : `Nothing posted in #${channelName} yet.`}
          </p>
        </div>
      );
    }

    let lastDay = '';
    let lastAuthor = '';
    let lastMs = 0;

    return (
      <div className="msg-feed-stack">
        {olderCursor > 0 && (
          <div className="msg-load-more-row">
            <button
              type="button"
              className="btn btn-sm"
              disabled={loading || refreshing}
              onClick={() => void loadChannel({ before: olderCursor })}
            >
              Load earlier
            </button>
          </div>
        )}

        {activeEvents.map(renderEventCard)}

        {posts.map((p) => {
          const { accountId, label: authorLabel, avatarUrl, isSelf, isOfficial } = resolvePostAuthor(p);
          const created = parseTimestamp(p.created || p.at);
          const createdMs = created?.getTime() ?? 0;
          const day = formatDayLabel(created);
          const showDay = Boolean(day && day !== lastDay);
          const replyRefId = Number(p.reply_to ?? (p as any).reply ?? 0);
          const hasReply = replyRefId > 0;
          const isGrouped =
            !showDay &&
            !hasReply &&
            !p.pinned &&
            lastAuthor === p.author &&
            Math.abs(createdMs - lastMs) < 5 * 60 * 1000;

          if (day) lastDay = day;
          lastAuthor = p.author;
          lastMs = createdMs;

          const rawBody = p.body || '';
          const postLinkMatch = POST_LINK_RE.exec(rawBody);
          const sharedPostId = postLinkMatch?.[2];
          const sharedPreview = sharedPostId ? (snap?.previews?.[sharedPostId] as any) : null;
          const noteBody = postLinkMatch ? rawBody.replace(POST_LINK_RE, '') : rawBody;

          const replyTarget = hasReply ? postById.get(replyRefId) : undefined;
          const replyPreview = replyTarget
            ? redactSpoilers(replyTarget.body).replace(/\s+/g, ' ').trim().slice(0, 96)
            : `Reply to #${replyRefId}`;

          const isConfirming = confirmAction?.id === p.id;

          return (
            <div key={p.id}>
              {showDay && <div className="msg-day-divider">{day}</div>}
              <div
                data-msg-id={p.id}
                className={[
                  'msg-row',
                  isGrouped ? 'is-grouped' : 'is-group-start',
                  highlightId === p.id ? 'is-highlighted' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onContextMenu={(e) => {
                  const sel = window.getSelection?.()?.toString().trim() || '';
                  const mention = `@${authorLabel.replace(/^@+/, '')}`;
                  const items: ContextMenuItem[] = [];
                  if (sel) {
                    items.push(
                      {
                        id: 'chm-copy-sel',
                        label: 'Copy selection',
                        icon: <Copy size={14} />,
                        onSelect: () => {
                          void platformBridge.copyText(sel);
                        },
                      },
                      { kind: 'separator' },
                    );
                  }
                  if (canReactChat) {
                    items.push({
                      id: 'chm-heart',
                      label: p.liked ? 'Remove heart' : 'Heart',
                      icon: <Heart size={14} fill={p.liked ? 'currentColor' : 'none'} />,
                      onSelect: () =>
                        void runCommunityAction(p.liked ? 'unlike' : 'like', { post: p.id }),
                    });
                  }
                  if (canWriteChat) {
                    items.push({
                      id: 'chm-reply',
                      label: 'Reply',
                      icon: <Reply size={14} />,
                      onSelect: () => {
                        setReplyTo({
                          id: p.id,
                          author: authorLabel,
                          preview: redactSpoilers(noteBody).replace(/\s+/g, ' ').trim().slice(0, 90),
                        });
                        composerRef.current?.focus();
                      },
                    });
                  }
                  if (shareDestinations.length > 0) {
                    items.push({
                      id: 'chm-share',
                      label: 'Share to another channel',
                      icon: <Share2 size={14} />,
                      onSelect: () => {
                        setShareModal({ post: p, authorLabel });
                        setShareDest(shareDestinations[0].name);
                        setShareNote('');
                        setShareError(null);
                      },
                    });
                  }
                  items.push(
                    {
                      id: 'chm-copy-text',
                      label: 'Copy message text',
                      icon: <Copy size={14} />,
                      onSelect: () => copyText(`c-${p.id}`, noteBody),
                    },
                    {
                      id: 'chm-copy-link',
                      label: 'Copy message link',
                      icon: <Link2 size={14} />,
                      onSelect: () => {
                        void platformBridge.copyText(
                          `openpak://post/${encodeURIComponent(channelName)}/${p.id}`,
                        );
                      },
                    },
                    { kind: 'separator' },
                    {
                      id: 'chm-profile',
                      label: 'View author profile',
                      icon: <User size={14} />,
                      onSelect: () => openProfile({ accountId, handle: authorLabel, avatarUrl }),
                    },
                    {
                      id: 'chm-copy-author',
                      label: `Copy ${mention}`,
                      icon: <Copy size={14} />,
                      onSelect: () => {
                        void platformBridge.copyText(mention);
                      },
                    },
                  );
                  if (canManageChat && !earlierMessages) {
                    items.push(
                      { kind: 'separator' },
                      {
                        id: 'chm-pin',
                        label: p.pinned ? 'Unpin' : 'Pin',
                        icon: p.pinned ? <PinOff size={14} /> : <Pin size={14} />,
                        onSelect: () =>
                          void runCommunityAction(p.pinned ? 'unpin' : 'pin', { post: p.id }),
                      },
                    );
                  }
                  if ((!isSelf || canManageChat) && !earlierMessages) {
                    items.push({ kind: 'separator' });
                  }
                  if (!isSelf && !earlierMessages) {
                    items.push({
                      id: 'chm-report',
                      label: 'Report',
                      icon: <Flag size={14} />,
                      onSelect: () => setConfirmAction({ kind: 'report', id: p.id }),
                    });
                  }
                  if ((isSelf || canManageChat) && !earlierMessages) {
                    items.push({
                      id: 'chm-remove',
                      label: 'Remove',
                      icon: <Trash2 size={14} />,
                      danger: true,
                      onSelect: () => setConfirmAction({ kind: 'remove', id: p.id }),
                    });
                  }
                  contextMenu.open(e, items);
                }}
              >
                <div className="msg-gutter">
                  {isGrouped ? (
                    <span className="msg-mini-time">{formatClock(created)}</span>
                  ) : (
                    <button
                      type="button"
                      className="msg-avatar-btn"
                      onClick={() => openProfile({ accountId, handle: authorLabel, avatarUrl })}
                      aria-label={`View profile for ${authorLabel}`}
                    >
                      <UserAvatar
                        label={authorLabel}
                        url={avatarUrl}
                        size={32}
                        isPakka={isOfficial}
                      />
                    </button>
                  )}
                </div>

                <div className="msg-main">
                  {hasReply && (
                    <button
                      type="button"
                      className="msg-reply-ref"
                      onClick={() => replyTarget && focusMessageById(replyTarget.id)}
                    >
                      <Reply size={11} />
                      <span className="msg-reply-ref-text">{replyPreview}</span>
                    </button>
                  )}

                  {!isGrouped && (
                    <div className="msg-head">
                      <button
                        type="button"
                        className={`msg-author ${isSelf ? 'is-self' : ''}`}
                        onClick={() => openProfile({ accountId, handle: authorLabel, avatarUrl })}
                      >
                        {authorLabel}
                      </button>
                      {isOfficial && <PakkaBadge />}
                      {created && <span className="msg-time">{formatClock(created)}</span>}
                      {p.pinned && (
                        <span className="badge badge-teal">
                          <Pin size={10} /> Pinned
                        </span>
                      )}
                    </div>
                  )}

                  {noteBody.trim() &&
                    !(p.filename && IMAGE_FILENAME_RE.test(p.filename) && REDUNDANT_ATTACHMENT_BODY_RE.test(noteBody.trim())) && (
                    <div className="msg-body">
                      <FormattedText
                        text={noteBody}
                        query={searchOpen ? searchQuery : undefined}
                      />
                    </div>
                  )}

                  {sharedPostId && (
                    <div className="msg-shared-card">
                      {sharedPreview ? (
                        <>
                          <div className="msg-shared-head">
                            <Share2 size={11} />
                            <span>
                              #{String(sharedPreview.channel || 'channel')} · Post #{sharedPostId}
                            </span>
                          </div>
                          <div className="msg-shared-excerpt">
                            {redactSpoilers(
                              String(sharedPreview.excerpt ?? sharedPreview.body ?? ''),
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="msg-shared-excerpt">
                          Original post unavailable (removed or restricted channel).
                        </div>
                      )}
                    </div>
                  )}

                  {p.filename && (
                    <ChannelAttachment
                      filename={p.filename}
                      size={p.size}
                      onDownload={() => downloadCommunityAttachment(p.id, p.filename!)}
                      onOpenLightbox={(url, filename) =>
                        setLightbox({ url, filename, zoom: 1, panX: 0, panY: 0 })
                      }
                    />
                  )}

                  {(canReactChat || (p.likes ?? 0) > 0) && (
                    <div className="msg-foot">
                      <button
                        type="button"
                        className={`msg-react-pill is-heart ${p.liked ? 'is-mine' : ''}`}
                        disabled={!canReactChat}
                        onClick={() =>
                          void runCommunityAction(p.liked ? 'unlike' : 'like', { post: p.id })
                        }
                      >
                        <Heart size={12} fill={p.liked ? 'currentColor' : 'none'} />
                        <span>{p.likes ?? 0}</span>
                      </button>
                    </div>
                  )}

                  {isConfirming && (
                    <div className="msg-confirm-bar">
                      <span>
                        {confirmAction.kind === 'remove'
                          ? 'Remove this message?'
                          : 'Report this message to moderators?'}
                      </span>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() =>
                          void runCommunityAction(
                            confirmAction.kind === 'remove' ? 'remove' : 'report',
                            { post: p.id },
                          )
                        }
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setConfirmAction(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                <div className="msg-actions">
                  {canReactChat && (
                    <button
                      type="button"
                      className={`icon-btn ${p.liked ? 'is-active' : ''}`}
                      title={p.liked ? 'Remove heart' : 'Heart'}
                      onClick={() =>
                        void runCommunityAction(p.liked ? 'unlike' : 'like', { post: p.id })
                      }
                    >
                      <Heart size={14} fill={p.liked ? 'currentColor' : 'none'} />
                    </button>
                  )}
                  {canWriteChat && (
                    <button
                      type="button"
                      className="icon-btn"
                      title="Reply"
                      onClick={() => {
                        setReplyTo({
                          id: p.id,
                          author: authorLabel,
                          preview: redactSpoilers(noteBody).replace(/\s+/g, ' ').trim().slice(0, 90),
                        });
                        composerRef.current?.focus();
                      }}
                    >
                      <Reply size={14} />
                    </button>
                  )}
                  {shareDestinations.length > 0 && (
                    <button
                      type="button"
                      className="icon-btn"
                      title="Share to another channel"
                      onClick={() => {
                        setShareModal({ post: p, authorLabel });
                        setShareDest(shareDestinations[0].name);
                        setShareNote('');
                        setShareError(null);
                      }}
                    >
                      <Share2 size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    title="Copy text"
                    onClick={() => copyText(`c-${p.id}`, noteBody)}
                  >
                    {copiedKey === `c-${p.id}` ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                  {canManageChat && !earlierMessages && (
                    <button
                      type="button"
                      className="icon-btn"
                      title={p.pinned ? 'Unpin' : 'Pin'}
                      onClick={() =>
                        void runCommunityAction(p.pinned ? 'unpin' : 'pin', { post: p.id })
                      }
                    >
                      {p.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                    </button>
                  )}
                  {!isSelf && !earlierMessages && (
                    <button
                      type="button"
                      className="icon-btn"
                      title="Report"
                      onClick={() => setConfirmAction({ kind: 'report', id: p.id })}
                    >
                      <Flag size={14} />
                    </button>
                  )}
                  {(isSelf || canManageChat) && !earlierMessages && (
                    <button
                      type="button"
                      className="icon-btn is-danger"
                      title="Remove"
                      onClick={() => setConfirmAction({ kind: 'remove', id: p.id })}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const showComposer = (mode === 'chat' && canWriteChat) || (mode === 'verse' && canWriteVerse);

  useEffect(() => {
    if (!showComposer || searchOpen) return;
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
  }, [channelName, mode, showComposer]);

  const maxChars = mode === 'verse' ? 280 : 1000;
  const charCount = countRunes(draft);
  const overLimit = charCount > maxChars;
  const isMutedAny = Boolean(
    activeChannel?.channel_muted || activeChannel?.category_muted || activeChannel?.app_muted,
  );
  const selectedShareDestChannel = shareDestinations.find((c) => c.name === shareDest);

  return (
    <section
      className="msg-page"
      aria-label={`#${channelName}`}
      onDragOver={(e) => {
        if (!showComposer) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      {/* Slim Contextual Channel Toolbar */}
      <div className="msg-toolbar">
        <div className="msg-toolbar-group">
          {mode === 'updates' && (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Official announcements · Read-only
            </span>
          )}

          {mode === 'rules' && (
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Community guidelines · Read-only
            </span>
          )}

          {mode === 'verse' && verseThread && (
            <button
              type="button"
              className="chip is-active"
              onClick={() => {
                shouldSnapBottomRef.current = true;
                setVerseThread(null);
              }}
            >
              <ArrowLeft size={12} /> Back to posts
            </button>
          )}

          {mode === 'verse' && !verseThread && (
            <>
              <button
                type="button"
                className={`chip ${verseSort === 'fresh' ? 'is-active' : ''}`}
                disabled={loading}
                onClick={() => {
                  shouldSnapBottomRef.current = true;
                  setVerseSort('fresh');
                  setVersePage(1);
                }}
              >
                <Clock size={12} /> Latest
              </button>
              <button
                type="button"
                className={`chip ${verseSort === 'popular' ? 'is-active' : ''}`}
                disabled={loading}
                onClick={() => {
                  setVerseSort('popular');
                  setVersePage(1);
                }}
              >
                <Flame size={12} /> Popular
              </button>
            </>
          )}

          {isVerseBacked && (
            <button
              type="button"
              className={`chip ${earlierMessages ? 'is-active' : ''}`}
              onClick={() => {
                shouldSnapBottomRef.current = true;
                setEarlierMessages((v) => !v);
                setSearchOpen(false);
                setSearchQuery('');
              }}
            >
              <History size={12} />
              {earlierMessages ? 'Back to OpenVerse' : 'Earlier messages'}
            </button>
          )}

          {mode === 'chat' && !earlierMessages && Number(activeChannel?.slow ?? 0) > 0 && (
            <span className="chip">
              <Clock size={12} /> Slow mode · {activeChannel!.slow}s
            </span>
          )}
        </div>

        <div className="msg-toolbar-spacer" />

        <div className="msg-toolbar-group" style={{ position: 'relative' }} ref={muteMenuRef}>
          {isPlatformChannel && (
            <button
              type="button"
              className={`btn btn-sm ${isPlatformPinned ? 'btn-ghost' : 'btn-primary'}`}
              title={isPlatformPinned ? 'Remove from sidebar' : 'Add to sidebar'}
              onClick={() => toggleSubscribedPlatform(platformSlug)}
            >
              {isPlatformPinned ? <PinOff size={13} /> : <Pin size={13} />}
              {isPlatformPinned ? 'Remove from sidebar' : 'Add to sidebar'}
            </button>
          )}

          <button
            type="button"
            className={`icon-btn ${searchOpen ? 'is-active' : ''}`}
            title="Search (Ctrl+F)"
            aria-label="Search channel"
            onClick={() => {
              setSearchOpen((o) => {
                const next = !o;
                if (next) requestAnimationFrame(() => searchInputRef.current?.focus());
                else setSearchQuery('');
                return next;
              });
            }}
          >
            <Search size={15} />
          </button>

          {activeChannel && (
            <button
              type="button"
              className={`icon-btn ${isMutedAny ? 'is-active' : ''}`}
              title="Notification mute settings"
              aria-label="Notification mute settings"
              onClick={() => setMuteMenuOpen((o) => !o)}
            >
              {isMutedAny ? <BellOff size={15} /> : <Bell size={15} />}
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            title="Refresh"
            aria-label="Refresh channel"
            disabled={loading || refreshing}
            onClick={() => void loadChannel({ background: true })}
          >
            <RefreshCw size={14} className={refreshing ? 'msg-spin' : ''} />
          </button>

          {muteMenuOpen && activeChannel && (
            <div className="msg-mute-menu" role="menu" aria-label="Notification mute options">
              <div className="msg-mute-menu-title">Mute Notifications</div>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={Boolean(activeChannel.channel_muted)}
                className={`msg-mute-row ${activeChannel.channel_muted ? 'is-muted' : ''}`}
                disabled={muteBusy}
                onClick={() => void toggleMuteScope('channel')}
              >
                <span>This channel (#{channelName})</span>
                {activeChannel.channel_muted ? <BellOff size={13} /> : <Bell size={13} />}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={Boolean(activeChannel.category_muted)}
                className={`msg-mute-row ${activeChannel.category_muted ? 'is-muted' : ''}`}
                disabled={muteBusy}
                onClick={() => void toggleMuteScope('category')}
              >
                <span>This category ({activeChannel.category})</span>
                {activeChannel.category_muted ? <BellOff size={13} /> : <Bell size={13} />}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={Boolean(activeChannel.app_muted)}
                className={`msg-mute-row ${activeChannel.app_muted ? 'is-muted' : ''}`}
                disabled={muteBusy}
                onClick={() => void toggleMuteScope('app')}
              >
                <span>All Community alerts</span>
                {activeChannel.app_muted ? <BellOff size={13} /> : <Bell size={13} />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Search Overlay */}
      {searchOpen && (
        <div className="msg-search-bar">
          <Search size={13} style={{ color: 'var(--text-muted)' }} />
          <input
            ref={searchInputRef}
            type="text"
            className="input"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                stepSearch(e.shiftKey ? -1 : 1);
              }
            }}
            placeholder={`Search in #${channelName}…`}
            aria-label={`Search in #${channelName}`}
          />
          <span className="msg-search-count">
            {searchQuery.trim()
              ? searchMatches.length > 0
                ? `${(searchIndex % searchMatches.length) + 1} / ${searchMatches.length}`
                : '0 matches'
              : ''}
          </span>
          <button
            type="button"
            className="icon-btn"
            disabled={searchMatches.length === 0}
            onClick={() => stepSearch(-1)}
            title="Previous match"
          >
            <ChevronUp size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={searchMatches.length === 0}
            onClick={() => stepSearch(1)}
            title="Next match"
          >
            <ChevronDown size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
            title="Close search"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {earlierMessages && isVerseBacked && (
        <div className="msg-inline-banner is-teal">
          <History size={13} />
          <span className="msg-inline-banner-text">
            Viewing legacy read-only chat archive for #{channelName}.
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setEarlierMessages(false)}
          >
            Back to OpenVerse
          </button>
        </div>
      )}

      {error && (
        <div className="msg-inline-banner is-error">
          <AlertCircle size={14} />
          <span className="msg-inline-banner-text">{error}</span>
          <button type="button" className="btn btn-sm" onClick={() => void loadChannel()}>
            Retry
          </button>
        </div>
      )}

      {/* Main Scroll Feed */}
      <div className="msg-feed-wrap">
        <div ref={feedRef} className="msg-feed" onScroll={handleFeedScroll}>
          {loading && posts.length === 0 && !verseFeed && !snap ? (
            <div className="empty-state">
              <RefreshCw size={18} className="msg-spin" />
              <p>Loading #{channelName}…</p>
            </div>
          ) : mode === 'updates' ? (
            renderUpdatesView()
          ) : mode === 'rules' ? (
            renderRulesView()
          ) : mode === 'verse' ? (
            renderVerseFeed()
          ) : (
            renderStandardChat()
          )}
        </div>

        {scrolledUp && mode !== 'updates' && mode !== 'rules' && (
          <button
            type="button"
            className="msg-jump-latest"
            onClick={() => scrollToBottom('smooth')}
          >
            <ArrowDown size={13} />
            Jump to latest
          </button>
        )}

        {dragOver && (
          <div className="msg-drop-overlay">
            <Paperclip size={26} />
            Drop file to attach
            <small>
              {mode === 'verse'
                ? 'MP4 up to 16 MiB, or GIF/PNG/JPEG up to 8 MiB'
                : 'PNG, JPEG, GIF up to 4 MiB, or TXT/LOG up to 1 MiB'}
            </small>
          </div>
        )}
      </div>

      {/* Composer (strictly omitted for updates, rules, and read-only channels) */}
      {showComposer && (
        <div className="msg-composer-wrap">
          <MentionAutocomplete
            items={mentionSuggestions}
            selectedIndex={mentionIdx}
            onSelect={applyMention}
          />
          {sendError && (
            <div
              className="msg-composer-meta-row"
              style={{ borderColor: 'rgb(248 113 113 / 35%)', color: 'var(--danger)' }}
            >
              <span className="msg-composer-meta-text">
                <AlertCircle size={13} />
                {sendError}
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                {mode === 'chat' && nonceRef.current && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={sending}
                    onClick={() => void handleSend()}
                  >
                    <RotateCcw size={12} /> Retry
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setSendError(null)}
                  aria-label="Dismiss error"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          )}

          {mode === 'chat' && replyTo && (
            <div className="msg-composer-meta-row">
              <span className="msg-composer-meta-text">
                <Reply size={13} style={{ color: 'var(--teal)' }} />
                Replying to <strong>{replyTo.author}</strong>: {replyTo.preview}
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setReplyTo(null)}
                aria-label="Cancel reply"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {(attachment || verseFile) && (
            <div className="msg-composer-meta-row">
              <span className="msg-composer-meta-text">
                <Paperclip size={13} style={{ color: 'var(--teal)' }} />
                <strong>{attachment?.name || verseFile?.name}</strong>
                <span className="msg-attach-size">
                  ({Math.ceil((attachment?.size || verseFile?.size || 0) / 1024)} KB)
                </span>
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setAttachment(null);
                  setVerseFile(null);
                }}
                aria-label="Remove attachment"
              >
                <X size={13} />
              </button>
            </div>
          )}

          <div className="msg-composer-box">
            <textarea
              ref={composerRef}
              rows={1}
              className="msg-composer-textarea"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setComposerCursor(e.target.selectionStart ?? e.target.value.length);
                setMentionIdx(0);
                setMentionDismissedAt(null);
                nonceRef.current = null;
              }}
              onClick={(e) => {
                setComposerCursor(e.currentTarget.selectionStart ?? draft.length);
              }}
              onKeyUp={(e) => {
                setComposerCursor(e.currentTarget.selectionStart ?? draft.length);
              }}
              onKeyDown={handleComposerKeyDown}
              onPaste={handlePaste}
              placeholder={
                mode === 'verse'
                  ? verseThread
                    ? 'Write a public reply on OpenVerse…'
                    : `Write a public post in #${channelName}…`
                  : `Message #${channelName}`
              }
              aria-label={mode === 'verse' ? 'OpenVerse post composer' : `Message #${channelName}`}
            />

            <div className="msg-composer-foot">
              <div className="msg-composer-tools">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={
                    mode === 'verse'
                      ? 'video/mp4,image/gif,image/png,image/jpeg,.mp4,.gif,.png,.jpg,.jpeg'
                      : '.png,.jpg,.jpeg,.gif,.txt,.log,image/gif'
                  }
                  hidden
                  onChange={handleFileChange}
                />
                <button
                  type="button"
                  className="icon-btn"
                  title={
                    mode === 'verse'
                      ? 'Attach MP4 (≤ 16 MiB) or GIF/PNG/JPEG (≤ 8 MiB)'
                      : 'Attach PNG/JPEG/GIF (≤ 4 MiB) or TXT/LOG (≤ 1 MiB)'
                  }
                  aria-label="Attach file"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {mode === 'verse' ? <ImageIcon size={15} /> : <Paperclip size={15} />}
                </button>

                <span className="msg-picker-anchor">
                  <button
                    type="button"
                    className={`icon-btn ${composerPickerOpen ? 'is-active' : ''}`}
                    title="Emoji, GIFs, and stickers"
                    aria-label="Emoji, GIFs, and stickers"
                    onClick={() => setComposerPickerOpen((o) => !o)}
                  >
                    <SmilePlus size={15} />
                  </button>
                  {composerPickerOpen && (
                    <div className="msg-picker-float">
                      <MediaPicker
                        onSelectEmoji={handleInsertEmoji}
                        onSelectSticker={handlePickSticker}
                        onSelectGif={handlePickGif}
                        onClose={() => setComposerPickerOpen(false)}
                      />
                    </div>
                  )}
                </span>

                {mode === 'verse' && (
                  <button
                    type="button"
                    className={`chip ${verseSpoiler ? 'is-active' : ''}`}
                    aria-pressed={verseSpoiler}
                    onClick={() => setVerseSpoiler((s) => !s)}
                  >
                    <EyeOff size={12} />
                    Spoiler
                  </button>
                )}
              </div>

              <div className="msg-composer-right">
                {(mode === 'verse' || charCount > 750) && (
                  <span className={`msg-char-count ${overLimit ? 'is-over' : ''}`}>
                    {charCount} / {maxChars}
                  </span>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={
                    sending ||
                    overLimit ||
                    (!draft.trim() && !attachment && !verseFile)
                  }
                  onClick={() => void handleSend()}
                >
                  <Send size={13} />
                  {sending ? 'Sending…' : mode === 'verse' ? (verseThread ? 'Reply' : 'Post') : 'Send'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cross-Channel Share Modal */}
      {shareModal && (
        <div className="modal-backdrop" onClick={() => setShareModal(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Share post to another channel</h3>
              <button type="button" className="icon-btn" onClick={() => setShareModal(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div className="msg-shared-card" style={{ marginTop: 0, marginBottom: 12 }}>
                <div className="msg-shared-head">
                  <span>
                    #{channelName} · Post #{shareModal.post.id} by {shareModal.authorLabel}
                  </span>
                </div>
                <div className="msg-shared-excerpt">
                  {redactSpoilers(shareModal.post.body).slice(0, 180)}
                </div>
              </div>

              <div className="msg-form-field">
                <label className="msg-form-label" htmlFor="share-dest-select">
                  Destination channel
                </label>
                <select
                  id="share-dest-select"
                  className="select"
                  value={shareDest}
                  onChange={(e) => setShareDest(e.target.value)}
                >
                  {shareDestinations.map((c) => (
                    <option key={c.name} value={c.name}>
                      #{c.name} {c.private ? '(private)' : '(public)'}
                    </option>
                  ))}
                </select>
              </div>

              {activeChannel?.private && selectedShareDestChannel && !selectedShareDestChannel.private ? (
                <div
                  className="msg-inline-banner is-warn"
                  style={{ borderRadius: 'var(--radius-sm)', marginBottom: 12 }}
                >
                  <AlertTriangle size={14} />
                  <span>
                    You are sharing a link from private <strong>#{channelName}</strong> into public{' '}
                    <strong>#{selectedShareDestChannel.name}</strong>. Members without access to #
                    {channelName} will only see &ldquo;Original post unavailable&rdquo;, though your
                    note below will be visible.
                  </span>
                </div>
              ) : (
                <div
                  className="msg-inline-banner"
                  style={{ borderRadius: 'var(--radius-sm)', marginBottom: 12 }}
                >
                  <Lock size={13} />
                  <span>
                    Sends <code>openpak://post/{shareModal.post.id}</code>. Previews are
                    permission-checked per viewer.
                  </span>
                </div>
              )}

              <div className="msg-form-field">
                <label className="msg-form-label" htmlFor="share-note-input">
                  Optional note
                </label>
                <textarea
                  id="share-note-input"
                  rows={3}
                  className="textarea"
                  maxLength={500}
                  value={shareNote}
                  onChange={(e) => setShareNote(e.target.value)}
                  placeholder="Add context for the destination channel…"
                />
              </div>

              {shareError && (
                <div className="msg-inline-banner is-error" style={{ borderRadius: 'var(--radius-sm)' }}>
                  <AlertCircle size={14} />
                  <span>{shareError}</span>
                </div>
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setShareModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!shareDest || shareBusy}
                onClick={() => void handleShareSubmit()}
              >
                <Share2 size={13} />
                {shareBusy ? 'Sharing…' : `Share to #${shareDest}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OpenVerse Report Modal */}
      {reportModal && (
        <div className="modal-backdrop" onClick={() => setReportModal(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Report {reportModal.isReply ? 'reply' : 'post'}</h3>
              <button type="button" className="icon-btn" onClick={() => setReportModal(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div className="msg-form-field">
                <label className="msg-form-label" htmlFor="verse-report-reason">
                  Reason
                </label>
                <select
                  id="verse-report-reason"
                  className="select"
                  value={reportReason}
                  onChange={(e) => setReportReason(Number(e.target.value))}
                >
                  {VERSE_REPORT_REASONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="msg-form-field">
                <label className="msg-form-label" htmlFor="verse-report-note">
                  Additional details (optional · {countRunes(reportNote)}/280)
                </label>
                <textarea
                  id="verse-report-note"
                  rows={3}
                  className="textarea"
                  maxLength={280}
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  placeholder="Share context for moderators…"
                />
              </div>
              {reportError && (
                <div className="msg-inline-banner is-error" style={{ borderRadius: 'var(--radius-sm)' }}>
                  <AlertCircle size={14} />
                  <span>{reportError}</span>
                </div>
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setReportModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={reportBusy}
                onClick={() => void submitVerseReport()}
              >
                {reportBusy ? 'Submitting…' : 'Submit report'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Image Viewer Modal */}
      {lightbox && (
        <div
          className="msg-lightbox"
          role="dialog"
          aria-label={`Image viewer: ${lightbox.filename}`}
          onClick={() => setLightbox(null)}
        >
          <div className="msg-lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <span className="msg-lightbox-name">{lightbox.filename}</span>
            <div className="msg-lightbox-controls">
              <button
                type="button"
                className="icon-btn"
                title="Zoom out"
                onClick={() =>
                  setLightbox((p) =>
                    p ? { ...p, zoom: Math.max(0.5, Math.round((p.zoom - 0.25) * 100) / 100) } : null,
                  )
                }
              >
                <ZoomOut size={16} />
              </button>
              <span className="msg-search-count">{Math.round(lightbox.zoom * 100)}%</span>
              <button
                type="button"
                className="icon-btn"
                title="Zoom in"
                onClick={() =>
                  setLightbox((p) =>
                    p ? { ...p, zoom: Math.min(4, Math.round((p.zoom + 0.25) * 100) / 100) } : null,
                  )
                }
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setLightbox((p) => (p ? { ...p, zoom: 1, panX: 0, panY: 0 } : null))}
              >
                Reset
              </button>
              <a
                href={lightbox.url}
                download={lightbox.filename}
                className="btn btn-sm"
                onClick={(e) => e.stopPropagation()}
              >
                <Download size={13} /> Save
              </a>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close lightbox"
                onClick={() => setLightbox(null)}
              >
                <X size={16} />
              </button>
            </div>
          </div>
          <div
            className="msg-lightbox-stage"
            style={{ cursor: lightbox.zoom > 1 ? 'grab' : 'default' }}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.2 : -0.2;
              setLightbox((p) =>
                p
                  ? {
                      ...p,
                      zoom: Math.max(0.5, Math.min(4, Math.round((p.zoom + delta) * 100) / 100)),
                    }
                  : null,
              );
            }}
            onMouseDown={handleLightboxMouseDown}
            onMouseMove={handleLightboxMouseMove}
            onMouseUp={handleLightboxMouseUp}
            onMouseLeave={handleLightboxMouseUp}
          >
            <img
              src={lightbox.url}
              alt={lightbox.filename}
              className="msg-lightbox-img"
              draggable={false}
              style={{
                transform: `translate(${lightbox.panX}px, ${lightbox.panY}px) scale(${lightbox.zoom})`,
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
