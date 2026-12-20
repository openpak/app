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
  ArrowDown,
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Download,
  Edit3,
  Eye,
  FileText,
  Flag,
  GitBranch,
  Image as ImageIcon,
  LogOut,
  MessageSquare,
  MessageSquarePlus,
  Paperclip,
  Phone,
  Pin,
  PinOff,
  RefreshCw,
  Reply,
  RotateCcw,
  Search,
  Send,
  Settings,
  SmilePlus,
  Trash2,
  User,
  UserMinus,
  UserPlus,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { SectionTabs } from '../components/IonUI';
import { useVoice } from '../state/VoiceContext';
import { UserAvatar } from '../components/BrandIcons';
import { useContextMenu, type ContextMenuItem } from '../components/ContextMenu';
import { MentionAutocomplete } from '../components/MentionAutocomplete';
import { MediaPicker } from '../components/MediaPicker';
import { autoResizeTextarea, useAutoResizeTextarea } from '../hooks/useAutoResizeTextarea';
import { platformBridge } from '../platform/bridge';
import {
  EMOJI_SHORTCODES,
  EmojiPicker,
  FormattedText,
  applyFormattingShortcut,
} from '../components/RichMessage';
import {
  buildMentionCandidates,
  detectMentionQuery,
  replaceMentionRange,
  type MentionCandidate,
} from '../utils/mentions';
import type {
  DirectMessage,
  GifItem,
  PrivateGroup,
  PrivateGroupHistory,
  PrivateGroupMessage,
} from '../api/types';
import './messaging.css';

export interface DirectMessagesViewProps {
  initialPeer?: string;
  initialGroupId?: string;
}

type ActiveTarget =
  | { kind: 'dm'; peer: string }
  | { kind: 'group'; groupId: string };

type InboxTab = 'all' | 'unread' | 'drafts';

interface PendingAttachment {
  name: string;
  size: number;
  base64: string;
  previewUrl?: string;
}

interface LightboxState {
  url: string;
  filename: string;
  zoom: number;
  panX: number;
  panY: number;
}

interface UnifiedMessage {
  id: number;
  authorId: string;
  authorLabel: string;
  avatarUrl?: string | null;
  isMine: boolean;
  body: string;
  atMs: number;
  edited?: boolean;
  deleted?: boolean;
  pinned?: boolean;
  replyTo?: number;
  filename?: string;
  reactions: Array<{ emoji: string; count: number; mine: boolean }>;
  rawDm?: DirectMessage;
  rawGroup?: PrivateGroupMessage;
}

interface AutocompleteCandidate {
  kind: 'mention' | 'emoji';
  label: string;
  sub: string;
  insert: string;
}

const MAX_TEXT_ATTACHMENT_BYTES = 1048576; // 1 MiB
const MAX_MEDIA_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MiB
const MAX_REACTIONS_PER_MESSAGE = 20;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_. ()-]*\.(png|jpe?g|gif|log|txt)$/i;
const IMAGE_FILENAME_RE = /\.(png|jpe?g|gif)$/i;
const REDUNDANT_ATTACHMENT_BODY_RE = /^Attachment(?::\s*.+)?$/;
const SPOILER_RE = /\|\|([\s\S]*?)(?:\|\||$)/g;
const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '🎮'];

// Session-scoped draft & loaded history caches (survives switching views)
const sessionDrafts = new Map<string, string>();
const sessionDmCache = new Map<string, DirectMessage[]>();
const sessionGroupCache = new Map<string, PrivateGroupHistory>();

export function clearDmSessionCaches(): void {
  sessionDrafts.clear();
  sessionDmCache.clear();
  sessionGroupCache.clear();
}

function threadKey(target: ActiveTarget): string {
  return target.kind === 'dm' ? `dm:${target.peer}` : `group:${target.groupId}`;
}

function makeNonce(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function redactSpoilers(text: string): string {
  return (text || '').replace(SPOILER_RE, '[spoiler]');
}

function formatHandle(raw?: string | null, fallback = '@member'): string {
  if (!raw) return fallback;
  const clean = raw.trim().replace(/^@+/, '');
  return clean ? `@${clean}` : fallback;
}

function parseTimestampMs(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

function formatClock(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDayLabel(ms: number): string {
  if (!ms) return '';
  const date = new Date(ms);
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

function formatShortTime(ms: number): string {
  if (!ms) return '';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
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

function sanitizePasteFilename(ext = 'png'): string {
  const stamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
  return `clipboard-${stamp}.${ext}`;
}

function extractDmReactionsList(
  m: DirectMessage,
  isSelfSender: boolean,
  isDemo: boolean,
): Array<{ emoji: string; count: number; mine: boolean }> {
  const counts = new Map<string, number>();
  const senderList = Array.isArray(m.sender_reactions)
    ? m.sender_reactions
    : m.sender_reaction
      ? [m.sender_reaction]
      : [];
  const recipientList = Array.isArray(m.recipient_reactions)
    ? m.recipient_reactions
    : m.recipient_reaction
      ? [m.recipient_reaction]
      : [];

  const uniqueSender = Array.from(new Set(senderList.filter(Boolean)));
  const uniqueRecipient = Array.from(new Set(recipientList.filter(Boolean)));

  for (const e of uniqueSender) counts.set(e, (counts.get(e) ?? 0) + 1);
  for (const e of uniqueRecipient) counts.set(e, (counts.get(e) ?? 0) + 1);

  const mineSet = new Set<string>(
    isSelfSender
      ? uniqueSender
      : isDemo
        ? [...uniqueRecipient, ...uniqueSender]
        : uniqueRecipient,
  );

  return Array.from(counts.entries()).map(([emoji, count]) => ({
    emoji,
    count,
    mine: mineSet.has(emoji),
  }));
}

function extractGroupReactionsList(
  m: PrivateGroupMessage,
): Array<{ emoji: string; count: number; mine: boolean }> {
  const map = m.reactions ?? {};
  const mineSet = new Set(m.mine ?? []);
  return Object.entries(map)
    .filter(([, c]) => typeof c === 'number' && c > 0)
    .map(([emoji, count]) => ({ emoji, count, mine: mineSet.has(emoji) }));
}

function AttachmentRow({
  filename,
  onDownload,
  onOpenLightbox,
}: {
  filename: string;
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

  const handleToggleThumb = async () => {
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
          <Download size={13} />
        </button>
        {isImage && (
          <button
            type="button"
            className="chip"
            onClick={() => void handleToggleThumb()}
            disabled={busy}
          >
            <Eye size={12} />
            {thumbUrl ? 'Hide preview' : 'Preview'}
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

export function DirectMessagesView({ initialPeer, initialGroupId }: DirectMessagesViewProps) {
  const {
    client,
    account,
    isDemo,
    friends,
    members,
    dmConversations,
    groups,
    typingPeers,
    setProfilePopover,
    refreshDmsAndGroups,
    subscribeLive,
  } = useApp();
  const voice = useVoice();
  const contextMenu = useContextMenu();

  const [active, setActive] = useState<ActiveTarget | null>(() => {
    if (initialGroupId) return { kind: 'group', groupId: initialGroupId };
    if (initialPeer) return { kind: 'dm', peer: initialPeer };
    return null;
  });

  // Sync route prop updates
  useEffect(() => {
    if (initialGroupId) {
      setActive({ kind: 'group', groupId: initialGroupId });
    } else if (initialPeer) {
      setActive({ kind: 'dm', peer: initialPeer });
    }
  }, [initialPeer, initialGroupId]);

  const [inboxTab, setInboxTab] = useState<InboxTab>('all');
  const [draftVersion, setDraftVersion] = useState(0);
  const [cacheVersion, setCacheVersion] = useState(0);

  // Cross-inbox search state
  const [crossSearchOpen, setCrossSearchOpen] = useState(false);
  const [crossQuery, setCrossQuery] = useState('');
  const [crossFilesOnly, setCrossFilesOnly] = useState(false);
  const [crossPinnedOnly, setCrossPinnedOnly] = useState(false);

  // Modals
  const [newDmOpen, setNewDmOpen] = useState(false);
  const [newDmFilter, setNewDmFilter] = useState('');
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newGroupTitle, setNewGroupTitle] = useState('');
  const [newGroupInvites, setNewGroupInvites] = useState<string[]>([]);
  const [newGroupBusy, setNewGroupBusy] = useState(false);
  const [newGroupError, setNewGroupError] = useState<string | null>(null);

  const [groupManageOpen, setGroupManageOpen] = useState(false);
  const [groupRenameInput, setGroupRenameInput] = useState('');
  const [groupManageBusy, setGroupManageBusy] = useState(false);
  const [groupManageError, setGroupManageError] = useState<string | null>(null);
  const [groupConfirm, setGroupConfirm] = useState<{
    action: 'leave' | 'close' | 'transfer';
    target?: string;
  } | null>(null);

  // Active conversation state
  const [dmMessages, setDmMessages] = useState<DirectMessage[]>([]);
  const [groupHistory, setGroupHistory] = useState<PrivateGroupHistory | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);

  // Filters & search within active conversation
  const [pinsOnly, setPinsOnly] = useState(false);
  const [threadBranchRoot, setThreadBranchRoot] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [scrolledUp, setScrolledUp] = useState(false);

  // Message actions state
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [pickerForMsgId, setPickerForMsgId] = useState<number | null>(null);
  const [composerEmojiOpen, setComposerEmojiOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [reportedMsgIds, setReportedMsgIds] = useState<Set<number>>(() => new Set());
  const [reportingMsgId, setReportingMsgId] = useState<number | null>(null);

  const handleReportDmMessage = useCallback(
    async (msg: { id: number; authorLabel: string; authorId?: string; body: string }) => {
      if (reportedMsgIds.has(msg.id) || reportingMsgId === msg.id) return;
      setReportingMsgId(msg.id);
      try {
        const excerpt = (msg.body || '(attachment)').slice(0, 800);
        await client.createPlayerTicket({
          subject: `Report message from @${msg.authorLabel.replace(/^@+/, '')}`,
          category: 'other',
          message: `Reported direct/group message #${msg.id} from @${msg.authorLabel.replace(/^@+/, '')}${msg.authorId ? ` (${msg.authorId})` : ''}:\n\n${excerpt}`,
        });
        setReportedMsgIds((prev) => new Set(prev).add(msg.id));
      } catch (err: any) {
        setSendError(err?.message || 'Could not report message.');
      } finally {
        setReportingMsgId(null);
      }
    },
    [client, reportedMsgIds, reportingMsgId],
  );

  // Composer state
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: number; author: string; preview: string } | null>(null);
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [autocompleteIdx, setAutocompleteIdx] = useState(0);

  // Lightbox state
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const panDragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  // Refs
  const feedRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  useAutoResizeTextarea(composerRef, draft, { minHeight: 22, maxHeight: 92 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const isNearBottomRef = useRef(true);
  const shouldSnapBottomRef = useRef(true);
  const skipAutoReadRef = useRef(false);
  const pendingJumpIdRef = useRef<number | null>(null);
  const readThroughRef = useRef<Record<string, number>>({});
  const nonceRef = useRef<string | null>(null);
  const lastTypingSentRef = useRef(0);
  const loadSeqRef = useRef(0);

  // Lookup helpers for handles & avatars
  const lookupUser = useCallback(
    (accountId: string): { handle: string; displayName?: string; avatarUrl?: string | null; status?: string } => {
      if (account && accountId === account.account_id) {
        return {
          handle: formatHandle(account.handle, account.display_name || 'You'),
          displayName: account.display_name,
          avatarUrl: account.avatar_url ?? null,
          status: 'online',
        };
      }
      const f = friends.find((x) => x.account_id === accountId);
      if (f) {
        return {
          handle: formatHandle(f.handle, f.display_name || 'Friend'),
          displayName: f.display_name,
          avatarUrl: f.avatar_url ?? null,
          status: f.online ? f.status || 'online' : 'offline',
        };
      }
      const conv = dmConversations.find((c) => c.peer === accountId);
      if (conv) {
        return {
          handle: formatHandle(conv.handle, conv.display_name || 'Member'),
          displayName: conv.display_name,
          avatarUrl: conv.peer_avatar_url ?? null,
        };
      }
      const m = members.find((x) => x.account_id === accountId);
      if (m) {
        return {
          handle: formatHandle(m.handle),
          avatarUrl: m.avatar_url ?? null,
          status: m.status,
        };
      }
      return { handle: formatHandle(accountId.replace(/^acc-/, ''), '@member') };
    },
    [account, dmConversations, friends, members],
  );

  // Save draft to session store
  const updateDraft = useCallback(
    (next: string) => {
      setDraft(next);
      nonceRef.current = null;
      if (active) {
        const key = threadKey(active);
        if (next.trim()) sessionDrafts.set(key, next);
        else sessionDrafts.delete(key);
        setDraftVersion((v) => v + 1);
      }
    },
    [active],
  );

  const activeKey = active ? threadKey(active) : '';

  // Restore draft and reset per-thread UI state when switching active conversation
  useEffect(() => {
    setDraft(activeKey ? sessionDrafts.get(activeKey) ?? '' : '');
    setReplyTo(null);
    setAttachment((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setSendError(null);
    setEditingMsgId(null);
    setConfirmDeleteId(null);
    setPickerForMsgId(null);
    setComposerEmojiOpen(false);
    setPinsOnly(false);
    setThreadBranchRoot(null);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchIndex(0);
    setGroupConfirm(null);
    nonceRef.current = null;
    if (!pendingJumpIdRef.current) {
      shouldSnapBottomRef.current = true;
      isNearBottomRef.current = true;
      skipAutoReadRef.current = false;
      setHighlightId(null);
    }
  }, [activeKey]);

  useEffect(() => {
    if (!activeKey || searchOpen) return;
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
  }, [activeKey]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setScrolledUp(false);
  }, []);

  const focusMessageById = useCallback((id: number) => {
    setHighlightId(id);
    requestAnimationFrame(() => {
      const el = feedRef.current?.querySelector(`[data-msg-id="${id}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }, []);

  const markReadIfEligible = useCallback(
    (target: ActiveTarget, maxId: number) => {
      if (skipAutoReadRef.current || !isNearBottomRef.current || maxId <= 0) return;
      if (document.visibilityState !== 'visible') return;
      const key = threadKey(target);
      if ((readThroughRef.current[key] ?? 0) >= maxId) return;
      readThroughRef.current[key] = maxId;
      if (target.kind === 'dm') {
        client
          .markDmRead(target.peer, maxId)
          .then(() => refreshDmsAndGroups())
          .catch(() => {
            readThroughRef.current[key] = 0;
          });
      } else {
        client
          .chatGroups({ action: 'read', room: target.groupId, through: maxId })
          .then(() => refreshDmsAndGroups())
          .catch(() => {
            readThroughRef.current[key] = 0;
          });
      }
    },
    [client, refreshDmsAndGroups],
  );

  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  // Load active DM or Group history
  const loadActiveThread = useCallback(
    async (opts: { background?: boolean; before?: number } = {}) => {
      if (!active) return;
      const seq = ++loadSeqRef.current;
      if (!opts.background) setLoadingThread(true);
      setThreadError(null);

      try {
        if (active.kind === 'dm') {
          const res = await client.getDmMessages(active.peer, { sync: true });
          if (seq !== loadSeqRef.current) return;
          const sorted = [...(res.messages ?? [])].sort((a, b) => a.id - b.id);
          setDmMessages(sorted);
          sessionDmCache.set(active.peer, sorted);
          setCacheVersion((v) => v + 1);

          const maxIncomingUnread = sorted.reduce(
            (max, m) => (m.from_account === active.peer && m.unread ? Math.max(max, m.id) : max),
            0,
          );
          if (maxIncomingUnread > 0) {
            markReadIfEligible(active, maxIncomingUnread);
          }
        } else {
          const hist = await client.getGroupHistory(active.groupId, {
            ...(opts.before ? { before: opts.before } : {}),
          });
          if (seq !== loadSeqRef.current) return;
          const sortedMsgs = [...(hist.messages ?? [])].sort((a, b) => a.id - b.id);
          setGroupHistory((prev) => {
            if (opts.before && prev) {
              const byId = new Map<number, PrivateGroupMessage>();
              for (const m of sortedMsgs) byId.set(m.id, m);
              for (const m of prev.messages) byId.set(m.id, m);
              const merged: PrivateGroupHistory = {
                ...hist,
                messages: Array.from(byId.values()).sort((a, b) => a.id - b.id),
              };
              sessionGroupCache.set(active.groupId, merged);
              return merged;
            }
            if (opts.background && prev && sortedMsgs.length > 0) {
              const oldestFreshId = sortedMsgs[0].id;
              const earlier = prev.messages.filter((m) => m.id < oldestFreshId);
              if (earlier.length > 0) {
                const byId = new Map<number, PrivateGroupMessage>();
                for (const m of earlier) byId.set(m.id, m);
                for (const m of sortedMsgs) byId.set(m.id, m);
                const merged: PrivateGroupHistory = {
                  ...hist,
                  messages: Array.from(byId.values()).sort((a, b) => a.id - b.id),
                };
                sessionGroupCache.set(active.groupId, merged);
                return merged;
              }
            }
            const nextHist: PrivateGroupHistory = { ...hist, messages: sortedMsgs };
            sessionGroupCache.set(active.groupId, nextHist);
            return nextHist;
          });
          setCacheVersion((v) => v + 1);

          const maxId = sortedMsgs[sortedMsgs.length - 1]?.id ?? 0;
          const grp = groupsRef.current.find((g) => g.id === active.groupId);
          if (grp && grp.unread > 0 && maxId > 0) {
            markReadIfEligible(active, maxId);
          }
        }
      } catch (err: any) {
        if (seq === loadSeqRef.current && !opts.background) {
          setThreadError(err?.message || 'Could not load conversation.');
        }
      } finally {
        if (seq === loadSeqRef.current) setLoadingThread(false);
      }
    },
    [active, client, markReadIfEligible],
  );

  useEffect(() => {
    void loadActiveThread();
  }, [loadActiveThread]);

  // Live WS subscription for DM & group refreshes
  useEffect(() => {
    return subscribeLive((ev) => {
      if (ev.kind === 'dm' && active?.kind === 'dm') {
        void loadActiveThread({ background: true });
      } else if (ev.kind === 'groups' && active?.kind === 'group') {
        void loadActiveThread({ background: true });
      }
    });
  }, [active, loadActiveThread, subscribeLive]);

  // Execute pending search jump or snap to bottom
  const activeMsgCount = active?.kind === 'dm' ? dmMessages.length : (groupHistory?.messages.length ?? 0);
  const lastMsgId =
    active?.kind === 'dm'
      ? (dmMessages[dmMessages.length - 1]?.id ?? 0)
      : (groupHistory?.messages[groupHistory.messages.length - 1]?.id ?? 0);

  useEffect(() => {
    if (loadingThread) return;
    if (pendingJumpIdRef.current !== null) {
      const targetId = pendingJumpIdRef.current;
      pendingJumpIdRef.current = null;
      focusMessageById(targetId);
      return;
    }
    if (shouldSnapBottomRef.current || isNearBottomRef.current) {
      shouldSnapBottomRef.current = false;
      requestAnimationFrame(() => scrollToBottom('auto'));
    }
  }, [activeKey, activeMsgCount, lastMsgId, loadingThread, focusMessageById, scrollToBottom]);

  // Global keyboard shortcuts (Ctrl/Cmd+F search, Escape modals)
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (!active) return;
        e.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if (e.key === 'Escape') {
        if (lightbox) setLightbox(null);
        else if (groupManageOpen) setGroupManageOpen(false);
        else if (newGroupOpen) setNewGroupOpen(false);
        else if (newDmOpen) setNewDmOpen(false);
        else if (pickerForMsgId !== null) setPickerForMsgId(null);
        else if (composerEmojiOpen) setComposerEmojiOpen(false);
        else if (editingMsgId !== null) setEditingMsgId(null);
        else if (confirmDeleteId !== null) setConfirmDeleteId(null);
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
  }, [
    active,
    composerEmojiOpen,
    confirmDeleteId,
    editingMsgId,
    groupManageOpen,
    lightbox,
    newDmOpen,
    newGroupOpen,
    pickerForMsgId,
    replyTo,
    searchOpen,
  ]);

  // Build unified thread list for left sidebar
  const inboxItems = useMemo(() => {
    void draftVersion;
    const list: Array<{
      key: string;
      target: ActiveTarget;
      title: string;
      avatarUrl?: string | null;
      status?: string;
      preview: string;
      atMs: number;
      unread: number;
      muted: boolean;
      hasDraft: boolean;
      draftText: string;
      unjoinedGroup?: PrivateGroup;
    }> = [];

    const seenPeers = new Set<string>();
    for (const c of dmConversations) {
      seenPeers.add(c.peer);
      const user = lookupUser(c.peer);
      const key = `dm:${c.peer}`;
      const d = sessionDrafts.get(key) ?? '';
      const rawPrev = c.newest?.deleted
        ? 'Message deleted'
        : c.newest?.body || (c.newest?.filename ? `📎 ${c.newest.filename}` : 'No messages yet');
      list.push({
        key,
        target: { kind: 'dm', peer: c.peer },
        title: user.handle,
        avatarUrl: c.peer_avatar_url ?? user.avatarUrl,
        status: user.status,
        preview: redactSpoilers(rawPrev),
        atMs: parseTimestampMs(c.newest?.sent_at_unix),
        unread: c.unread || 0,
        muted: false,
        hasDraft: Boolean(d.trim()),
        draftText: d,
      });
    }

    // Include active DM peer even if no messages exist yet
    if (active?.kind === 'dm' && !seenPeers.has(active.peer)) {
      const user = lookupUser(active.peer);
      const key = `dm:${active.peer}`;
      const d = sessionDrafts.get(key) ?? '';
      list.push({
        key,
        target: active,
        title: user.handle,
        avatarUrl: user.avatarUrl,
        status: user.status,
        preview: 'Start a conversation',
        atMs: Date.now(),
        unread: 0,
        muted: false,
        hasDraft: Boolean(d.trim()),
        draftText: d,
      });
    }

    for (const g of groups) {
      const key = `group:${g.id}`;
      const d = sessionDrafts.get(key) ?? '';
      const latestAuthor = g.latest?.author ? lookupUser(g.latest.author).handle : '';
      const rawPrev = !g.joined
        ? 'Group invitation'
        : g.latest?.body
          ? `${latestAuthor ? `${latestAuthor}: ` : ''}${g.latest.body}`
          : 'No messages yet';
      list.push({
        key,
        target: { kind: 'group', groupId: g.id },
        title: g.title || 'Private Group',
        preview: redactSpoilers(rawPrev),
        atMs: parseTimestampMs(g.latest?.at),
        unread: g.joined ? (g.muted ? 0 : g.unread || 0) : 1,
        muted: Boolean(g.muted),
        hasDraft: Boolean(d.trim()),
        draftText: d,
        unjoinedGroup: !g.joined ? g : undefined,
      });
    }

    return list.sort((a, b) => {
      if (Boolean(a.unjoinedGroup) !== Boolean(b.unjoinedGroup)) {
        return a.unjoinedGroup ? -1 : 1;
      }
      return b.atMs - a.atMs;
    });
  }, [active, dmConversations, draftVersion, groups, lookupUser]);

  const filteredInboxItems = useMemo(() => {
    if (inboxTab === 'unread') return inboxItems.filter((i) => i.unread > 0);
    if (inboxTab === 'drafts') return inboxItems.filter((i) => i.hasDraft);
    return inboxItems;
  }, [inboxItems, inboxTab]);

  const unreadInboxCount = useMemo(() => inboxItems.filter((i) => i.unread > 0).length, [inboxItems]);
  const draftsInboxCount = useMemo(() => inboxItems.filter((i) => i.hasDraft).length, [inboxItems]);

  // Cross-inbox client-side search across all loaded DM & group histories (plus latest previews)
  const crossSearchResults = useMemo(() => {
    void cacheVersion;
    if (!crossSearchOpen) return [];
    const q = crossQuery.trim().toLowerCase();
    if (!q && !crossFilesOnly && !crossPinnedOnly) return [];

    const hits: Array<{
      id: number;
      target: ActiveTarget;
      threadTitle: string;
      author: string;
      maskedBody: string;
      atMs: number;
      filename?: string;
      pinned?: boolean;
    }> = [];

    // Search loaded DM histories
    for (const [peer, msgs] of sessionDmCache.entries()) {
      const peerTitle = lookupUser(peer).handle;
      for (const m of msgs) {
        if (m.deleted) continue;
        if (crossFilesOnly && !m.filename) continue;
        if (crossPinnedOnly && !m.pinned) continue;
        const masked = redactSpoilers(m.body || '');
        const haystack = `${masked} ${m.filename || ''}`.toLowerCase();
        if (q && !haystack.includes(q)) continue;
        hits.push({
          id: m.id,
          target: { kind: 'dm', peer },
          threadTitle: peerTitle,
          author: lookupUser(m.from_account).handle,
          maskedBody: masked || (m.filename ? `📎 ${m.filename}` : ''),
          atMs: parseTimestampMs(m.sent_at_unix),
          filename: m.filename,
          pinned: m.pinned,
        });
      }
    }

    // Include unloaded DM conversation newest messages as lightweight fallback
    for (const c of dmConversations) {
      if (sessionDmCache.has(c.peer) || !c.newest || c.newest.deleted) continue;
      const m = c.newest;
      if (crossFilesOnly && !m.filename) continue;
      if (crossPinnedOnly && !m.pinned) continue;
      const masked = redactSpoilers(m.body || '');
      const haystack = `${masked} ${m.filename || ''}`.toLowerCase();
      if (q && !haystack.includes(q)) continue;
      hits.push({
        id: m.id,
        target: { kind: 'dm', peer: c.peer },
        threadTitle: lookupUser(c.peer).handle,
        author: lookupUser(m.from_account).handle,
        maskedBody: masked || (m.filename ? `📎 ${m.filename}` : ''),
        atMs: parseTimestampMs(m.sent_at_unix),
        filename: m.filename,
        pinned: m.pinned,
      });
    }

    // Search loaded Group histories
    for (const [groupId, hist] of sessionGroupCache.entries()) {
      const grp = groups.find((g) => g.id === groupId);
      const title = grp?.title || hist.title || 'Private Group';
      for (const m of hist.messages) {
        if (m.deleted) continue;
        if (crossFilesOnly && !m.filename) continue;
        if (crossPinnedOnly && !m.pinned) continue;
        const masked = redactSpoilers(m.body || '');
        const haystack = `${masked} ${m.filename || ''}`.toLowerCase();
        if (q && !haystack.includes(q)) continue;
        hits.push({
          id: m.id,
          target: { kind: 'group', groupId },
          threadTitle: title,
          author: m.handle ? formatHandle(m.handle) : lookupUser(m.author).handle,
          maskedBody: masked || (m.filename ? `📎 ${m.filename}` : ''),
          atMs: parseTimestampMs(m.at),
          filename: m.filename,
          pinned: m.pinned,
        });
      }
    }

    return hits.sort((a, b) => b.atMs - a.atMs).slice(0, 60);
  }, [cacheVersion, crossFilesOnly, crossPinnedOnly, crossQuery, crossSearchOpen, dmConversations, groups, lookupUser]);

  // Unified messages for active conversation
  const activeMessages = useMemo<UnifiedMessage[]>(() => {
    if (!active) return [];
    if (active.kind === 'dm') {
      return dmMessages.map((m) => {
        const isMine = m.from_account === account?.account_id || m.from_account !== active.peer;
        const user = lookupUser(m.from_account);
        return {
          id: m.id,
          authorId: m.from_account,
          authorLabel: user.handle,
          avatarUrl: user.avatarUrl,
          isMine,
          body: m.deleted ? 'Message deleted' : m.body || '',
          atMs: parseTimestampMs(m.sent_at_unix),
          edited: m.edited,
          deleted: m.deleted,
          pinned: m.pinned,
          replyTo: m.reply_to,
          filename: m.filename,
          reactions: m.deleted ? [] : extractDmReactionsList(m, isMine, isDemo),
          rawDm: m,
        };
      });
    }
    const msgs = groupHistory?.messages ?? [];
    return msgs.map((m) => {
      const isMine = m.author === account?.account_id;
      const user = lookupUser(m.author);
      return {
        id: m.id,
        authorId: m.author,
        authorLabel: m.handle ? formatHandle(m.handle) : user.handle,
        avatarUrl: user.avatarUrl,
        isMine,
        body: m.deleted ? 'Message deleted' : m.body || '',
        atMs: parseTimestampMs(m.at),
        edited: m.edited,
        deleted: m.deleted,
        pinned: m.pinned,
        replyTo: m.reply_to,
        filename: m.filename,
        reactions: m.deleted ? [] : extractGroupReactionsList(m),
        rawGroup: m,
      };
    });
  }, [account?.account_id, active, dmMessages, groupHistory, isDemo, lookupUser]);

  const msgById = useMemo(() => {
    const map = new Map<number, UnifiedMessage>();
    for (const m of activeMessages) map.set(m.id, m);
    return map;
  }, [activeMessages]);

  // Map root -> direct reply counts for inline thread branch filter
  const replyCountByRoot = useMemo(() => {
    const counts = new Map<number, number>();
    for (const m of activeMessages) {
      if (m.replyTo) {
        counts.set(m.replyTo, (counts.get(m.replyTo) ?? 0) + 1);
      }
    }
    return counts;
  }, [activeMessages]);

  const displayedMessages = useMemo(() => {
    let list = activeMessages;
    if (pinsOnly) {
      list = list.filter((m) => m.pinned && !m.deleted);
    }
    if (threadBranchRoot !== null) {
      // Collect root and all descendants in its reply tree
      const inBranch = new Set<number>([threadBranchRoot]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const m of activeMessages) {
          if (m.replyTo && inBranch.has(m.replyTo) && !inBranch.has(m.id)) {
            inBranch.add(m.id);
            changed = true;
          }
        }
      }
      list = list.filter((m) => inBranch.has(m.id));
    }
    return list;
  }, [activeMessages, pinsOnly, threadBranchRoot]);

  // In-conversation search matches
  const activeSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!searchOpen || !q) return [];
    return displayedMessages.filter(
      (m) => !m.deleted && redactSpoilers(m.body).toLowerCase().includes(q),
    );
  }, [displayedMessages, searchOpen, searchQuery]);

  const stepSearch = (delta: number) => {
    if (activeSearchMatches.length === 0) return;
    const next = (searchIndex + delta + activeSearchMatches.length) % activeSearchMatches.length;
    setSearchIndex(next);
    skipAutoReadRef.current = true;
    focusMessageById(activeSearchMatches[next].id);
  };

  // Participants for @mention autocomplete (scoped strictly to this conversation)
  const participants = useMemo(() => {
    const ids = new Set<string>();
    if (active?.kind === 'dm') {
      ids.add(active.peer);
    } else if (active?.kind === 'group' && groupHistory) {
      for (const mId of groupHistory.members) ids.add(mId);
    }
    if (account?.account_id) ids.delete(account.account_id);
    return Array.from(ids).map((id) => {
      const u = lookupUser(id);
      return {
        id,
        handle: u.handle.replace(/^@+/, ''),
        displayName: u.displayName || '',
        avatarUrl: u.avatarUrl,
        status: u.status,
      };
    });
  }, [account?.account_id, active, groupHistory, lookupUser]);

  const [composerCursor, setComposerCursor] = useState(0);
  const [mentionDismissedAt, setMentionDismissedAt] = useState<number | null>(null);

  // Autocomplete detection for @mention and :shortcode at cursor
  const autocomplete = useMemo<{
    kind: 'mention' | 'emoji';
    start: number;
    end: number;
    mentionItems: MentionCandidate[];
    emojiItems: AutocompleteCandidate[];
  } | null>(() => {
    const mentionQuery = detectMentionQuery(draft, composerCursor);
    if (mentionQuery && mentionQuery.start !== mentionDismissedAt) {
      const mentionItems = buildMentionCandidates({
        query: mentionQuery.query,
        isStaff: false,
        allowBroadcast: false,
        selfHandle: account?.handle,
        extraHandles: participants,
        limit: 6,
      });
      if (mentionItems.length > 0) {
        return {
          kind: 'mention',
          start: mentionQuery.start,
          end: mentionQuery.end,
          mentionItems,
          emojiItems: [],
        };
      }
    }

    const cursor = Math.max(0, Math.min(composerCursor, draft.length));
    const before = draft.slice(0, cursor);
    const emojiMatch = /(^|\s):([a-zA-Z0-9_]{2,24})$/.exec(before);
    if (emojiMatch) {
      const q = emojiMatch[2].toLowerCase();
      const start = cursor - emojiMatch[2].length - 1;
      const emojiItems: AutocompleteCandidate[] = EMOJI_SHORTCODES.filter(
        (e) => e.code.includes(q) || e.name.includes(q),
      )
        .slice(0, 7)
        .map((e) => ({
          kind: 'emoji',
          label: `${e.emoji} :${e.code}:`,
          sub: e.name,
          insert: `${e.emoji} `,
        }));
      return emojiItems.length > 0
        ? { kind: 'emoji', start, end: cursor, mentionItems: [], emojiItems }
        : null;
    }

    return null;
  }, [account?.handle, composerCursor, draft, mentionDismissedAt, participants]);

  const applyAutocomplete = (item: AutocompleteCandidate) => {
    if (!autocomplete) return;
    const next = draft.slice(0, autocomplete.start) + item.insert + draft.slice(autocomplete.end);
    updateDraft(next);
    setAutocompleteIdx(0);
    const caret = autocomplete.start + item.insert.length;
    setComposerCursor(caret);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(caret, caret);
    });
  };

  const applyMentionCandidate = (candidate: MentionCandidate) => {
    if (!autocomplete) return;
    const { nextText, nextCursor } = replaceMentionRange(
      draft,
      autocomplete.start,
      autocomplete.end,
      candidate.tag,
    );
    updateDraft(nextText);
    setAutocompleteIdx(0);
    setMentionDismissedAt(null);
    setComposerCursor(nextCursor);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(nextCursor, nextCursor);
    });
  };

  // Attachment validation helper (file picker, drag-drop, clipboard PNG paste)
  const attachFile = async (file: File, forcedName?: string) => {
    const filename = forcedName || file.name;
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
      const previewUrl = IMAGE_FILENAME_RE.test(filename) ? URL.createObjectURL(file) : undefined;
      setAttachment((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return {
          name: filename,
          size: buf.byteLength,
          base64: arrayBufferToBase64(buf),
          previewUrl,
        };
      });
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
          void attachFile(blob, sanitizePasteFilename(ext));
          return;
        }
      }
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) void attachFile(file);
  };

  // Throttled typing indicator in DMs
  const maybeSendTyping = () => {
    if (active?.kind !== 'dm') return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 3500) return;
    lastTypingSentRef.current = now;
    client.sendTyping(active.peer).catch(() => {});
  };

  const sendDirectDmPayload = async (bodyText: string, fileAttachment?: PendingAttachment | null) => {
    if (!active || sending) return;
    const nonce = makeNonce();
    setSending(true);
    setSendError(null);
    try {
      if (active.kind === 'dm') {
        await client.sendDm(active.peer, {
          body: bodyText || (fileAttachment ? `Attachment: ${fileAttachment.name}` : ''),
          nonce,
          ...(replyTo ? { reply_to: replyTo.id } : {}),
          ...(fileAttachment ? { filename: fileAttachment.name, attachment: fileAttachment.base64 } : {}),
        });
      } else {
        await client.chatGroups({
          action: 'send',
          room: active.groupId,
          body: bodyText || (fileAttachment ? `Attachment: ${fileAttachment.name}` : ''),
          nonce,
          ...(replyTo ? { reply_to: replyTo.id } : {}),
          ...(fileAttachment ? { filename: fileAttachment.name, attachment: fileAttachment.base64 } : {}),
        });
      }
      setReplyTo(null);
      skipAutoReadRef.current = false;
      shouldSnapBottomRef.current = true;
      await Promise.all([loadActiveThread({ background: true }), refreshDmsAndGroups()]);
    } catch (err: any) {
      setSendError(err?.message || 'Delivery unconfirmed. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    const start = composerRef.current?.selectionStart ?? composerCursor;
    const end = composerRef.current?.selectionEnd ?? start;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    updateDraft(next);
    const caret = start + emoji.length;
    setComposerCursor(caret);
    setComposerEmojiOpen(false);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(caret, caret);
    });
  };

  const handlePickSticker = (token: string) => {
    setComposerEmojiOpen(false);
    if (!draft.trim() && !attachment) {
      void sendDirectDmPayload(token);
      return;
    }
    const sep = draft && !draft.endsWith('\n') && !draft.endsWith(' ') ? ' ' : '';
    const next = `${draft}${sep}${token}`;
    updateDraft(next);
    setComposerCursor(next.length);
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const handlePickGif = async (item: GifItem) => {
    try {
      const file = await client.fetchGifAsFile(item);
      setComposerEmojiOpen(false);
      if (file.size > MAX_MEDIA_ATTACHMENT_BYTES) {
        setSendError('Selected GIF exceeds 4 MiB limit.');
        return;
      }
      const buf = await file.arrayBuffer();
      const pending: PendingAttachment = {
        name: file.name,
        size: buf.byteLength,
        base64: arrayBufferToBase64(buf),
        previewUrl: URL.createObjectURL(file),
      };
      if (!draft.trim() && !attachment) {
        await sendDirectDmPayload(`Attachment: ${pending.name}`, pending);
        if (pending.previewUrl) URL.revokeObjectURL(pending.previewUrl);
      } else {
        setAttachment((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return pending;
        });
        nonceRef.current = null;
      }
    } catch (err: any) {
      setSendError(err?.message || 'Could not load selected GIF.');
    }
  };

  // Send message with idempotent nonce retry
  const handleSend = async () => {
    if (!active || sending) return;
    const trimmed = draft.trim();
    if (!trimmed && !attachment) return;

    nonceRef.current ??= makeNonce();
    setSending(true);
    setSendError(null);
    try {
      if (active.kind === 'dm') {
        await client.sendDm(active.peer, {
          body: trimmed || (attachment ? `Attachment: ${attachment.name}` : ''),
          nonce: nonceRef.current,
          ...(replyTo ? { reply_to: replyTo.id } : {}),
          ...(attachment ? { filename: attachment.name, attachment: attachment.base64 } : {}),
        });
      } else {
        await client.chatGroups({
          action: 'send',
          room: active.groupId,
          body: trimmed || (attachment ? `Attachment: ${attachment.name}` : ''),
          nonce: nonceRef.current,
          ...(replyTo ? { reply_to: replyTo.id } : {}),
          ...(attachment ? { filename: attachment.name, attachment: attachment.base64 } : {}),
        });
      }
      nonceRef.current = null;
      updateDraft('');
      setReplyTo(null);
      setAttachment((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return null;
      });
      skipAutoReadRef.current = false;
      shouldSnapBottomRef.current = true;
      await Promise.all([loadActiveThread({ background: true }), refreshDmsAndGroups()]);
    } catch (err: any) {
      setSendError(err?.message || 'Delivery unconfirmed. Retry to send safely with the same nonce.');
    } finally {
      setSending(false);
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const activeItems =
      autocomplete?.kind === 'mention'
        ? autocomplete.mentionItems
        : autocomplete?.emojiItems ?? [];
    if (autocomplete && activeItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAutocompleteIdx((i) => (i + 1) % activeItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAutocompleteIdx((i) => (i - 1 + activeItems.length) % activeItems.length);
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        if (autocomplete.kind === 'mention') {
          applyMentionCandidate(autocomplete.mentionItems[autocompleteIdx % activeItems.length]);
        } else {
          applyAutocomplete(autocomplete.emojiItems[autocompleteIdx % activeItems.length]);
        }
        return;
      }
      if (e.key === 'Escape' && autocomplete.kind === 'mention') {
        e.preventDefault();
        e.stopPropagation();
        setMentionDismissedAt(autocomplete.start);
        return;
      }
    }

    if ((e.ctrlKey || e.metaKey) && composerRef.current) {
      const handled = applyFormattingShortcut(
        composerRef.current,
        e.key,
        e.shiftKey,
        draft,
        updateDraft,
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

  // Message mutations (edit, delete, pin, react)
  const handleSaveEdit = async (msgId: number) => {
    if (!active) return;
    const trimmed = editingBody.trim();
    if (!trimmed) return;
    try {
      if (active.kind === 'dm') {
        await client.mutateDm(active.peer, msgId, 'edit', trimmed);
      } else {
        await client.chatGroups({ action: 'edit', room: active.groupId, message: msgId, body: trimmed });
      }
      setEditingMsgId(null);
      setEditingBody('');
      await loadActiveThread({ background: true });
    } catch (err: any) {
      setSendError(err?.message || 'Could not edit message.');
    }
  };

  const handleDeleteMessage = async (msgId: number) => {
    if (!active) return;
    try {
      if (active.kind === 'dm') {
        await client.mutateDm(active.peer, msgId, 'delete');
      } else {
        await client.chatGroups({ action: 'delete', room: active.groupId, message: msgId });
      }
      setConfirmDeleteId(null);
      await loadActiveThread({ background: true });
    } catch (err: any) {
      setSendError(err?.message || 'Could not delete message.');
    }
  };

  const handleTogglePin = async (msg: UnifiedMessage) => {
    if (!active) return;
    try {
      if (active.kind === 'dm') {
        await client.mutateDm(active.peer, msg.id, msg.pinned ? 'unpin' : 'pin');
      } else {
        await client.chatGroups({
          action: msg.pinned ? 'unpin' : 'pin',
          room: active.groupId,
          message: msg.id,
        });
      }
      await loadActiveThread({ background: true });
    } catch (err: any) {
      setSendError(err?.message || 'Could not update pin.');
    }
  };

  const handleToggleReaction = async (msg: UnifiedMessage, emoji: string) => {
    if (!active) return;
    const existing = msg.reactions.find((r) => r.emoji === emoji);
    if (!existing && msg.reactions.length >= MAX_REACTIONS_PER_MESSAGE) {
      setSendError(`Maximum of ${MAX_REACTIONS_PER_MESSAGE} reactions per message reached.`);
      return;
    }
    const removing = Boolean(existing?.mine);
    setPickerForMsgId(null);
    try {
      if (active.kind === 'dm') {
        await client.mutateDm(active.peer, msg.id, removing ? 'react_remove' : 'react_add', emoji);
      } else {
        await client.chatGroups({
          action: removing ? 'unreact' : 'react',
          room: active.groupId,
          message: msg.id,
          emoji,
        });
      }
      await loadActiveThread({ background: true });
    } catch (err: any) {
      setSendError(err?.message || 'Could not update reaction.');
    }
  };

  const downloadAttachment = async (msgId: number, expectedName: string): Promise<Uint8Array> => {
    if (!active) throw new Error('No active conversation');
    const data =
      active.kind === 'dm'
        ? await client.downloadDmAttachment(active.peer, msgId)
        : await client.chatGroups<{ filename: string; attachment: string }>({
            action: 'download',
            room: active.groupId,
            message: msgId,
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

  // Voice call from active conversation
  const handleStartCall = async () => {
    if (!active) return;
    try {
      const payload =
        active.kind === 'dm'
          ? { peer: active.peer, start: true }
          : { group: active.groupId, start: true };
      const res = await client.startConversationCall(payload);
      if (res?.room?.code) {
        await voice.joinRoom(res.room.code, { title: activeTitle });
      }
    } catch (err: any) {
      setSendError(err?.message || 'Could not start voice call.');
    }
  };

  // Group lifecycle actions
  const activeGroup = active?.kind === 'group' ? groups.find((g) => g.id === active.groupId) ?? null : null;
  const isGroupOwner = Boolean(
    activeGroup &&
      (activeGroup.mine ||
        activeGroup.owner === account?.account_id ||
        groupHistory?.owner === account?.account_id),
  );

  const handleCreateGroup = async () => {
    const title = newGroupTitle.trim();
    if (!title) {
      setNewGroupError('Enter a group name.');
      return;
    }
    if (newGroupInvites.length < 2 || newGroupInvites.length > 9) {
      setNewGroupError('Select between 2 and 9 friends to invite.');
      return;
    }
    setNewGroupBusy(true);
    setNewGroupError(null);
    try {
      const res = await client.chatGroups<{ id?: string }>({
        action: 'create',
        title,
        invite: newGroupInvites,
      });
      await refreshDmsAndGroups();
      setNewGroupOpen(false);
      setNewGroupTitle('');
      setNewGroupInvites([]);
      if (res?.id) setActive({ kind: 'group', groupId: res.id });
    } catch (err: any) {
      setNewGroupError(err?.message || 'Could not create group.');
    } finally {
      setNewGroupBusy(false);
    }
  };

  const runGroupAction = async (cmd: Record<string, unknown>, closeAfter = false) => {
    if (!activeGroup || groupManageBusy) return;
    setGroupManageBusy(true);
    setGroupManageError(null);
    try {
      await client.chatGroups({ room: activeGroup.id, ...cmd });
      setGroupConfirm(null);
      await refreshDmsAndGroups();
      if (closeAfter) {
        setGroupManageOpen(false);
        setActive(null);
      } else {
        await loadActiveThread({ background: true });
      }
    } catch (err: any) {
      setGroupManageError(err?.message || 'Group action failed.');
    } finally {
      setGroupManageBusy(false);
    }
  };

  const handleGroupInviteResponse = async (roomId: string, accept: boolean) => {
    try {
      await client.chatGroups({ action: accept ? 'accept' : 'decline', room: roomId });
      await refreshDmsAndGroups();
      if (accept) setActive({ kind: 'group', groupId: roomId });
    } catch (err: any) {
      setThreadError(err?.message || 'Could not respond to group invite.');
    }
  };

  const activeTitle = useMemo(() => {
    if (!active) return '';
    if (active.kind === 'dm') return lookupUser(active.peer).handle;
    return activeGroup?.title || groupHistory?.title || 'Private Group';
  }, [active, activeGroup?.title, groupHistory?.title, lookupUser]);

  const activePeerInfo = active?.kind === 'dm' ? lookupUser(active.peer) : null;
  const isPeerTyping = Boolean(active?.kind === 'dm' && typingPeers[active.peer]);

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = dist < 72;
    isNearBottomRef.current = near;
    setScrolledUp(!near && el.scrollHeight > el.clientHeight + 120);
    if (near && active && !skipAutoReadRef.current) {
      if (active.kind === 'dm') {
        const maxUnread = dmMessages.reduce(
          (max, m) => (m.from_account === active.peer && m.unread ? Math.max(max, m.id) : max),
          0,
        );
        if (maxUnread > 0) markReadIfEligible(active, maxUnread);
      } else if (activeGroup && activeGroup.unread > 0 && lastMsgId > 0) {
        markReadIfEligible(active, lastMsgId);
      }
    }
  };

  // Lightbox pan handlers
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

  const renderMessageList = () => {
    if (loadingThread && activeMessages.length === 0) {
      return (
        <div className="empty-state">
          <RefreshCw size={18} className="msg-spin" />
          <p>Loading conversation…</p>
        </div>
      );
    }

    if (displayedMessages.length === 0) {
      return (
        <div className="empty-state">
          <MessageSquare size={22} />
          <strong>
            {pinsOnly
              ? 'No pinned messages'
              : threadBranchRoot !== null
                ? 'Empty thread'
                : 'No messages yet'}
          </strong>
          <p>
            {pinsOnly
              ? 'Pin important messages to keep them easy to find here.'
              : `Say hello to ${activeTitle}.`}
          </p>
        </div>
      );
    }

    let lastDay = '';
    let lastAuthor = '';
    let lastMs = 0;

    return (
      <div className="msg-feed-stack">
        {active?.kind === 'group' && Number(groupHistory?.older ?? 0) > 0 && (
          <div className="msg-load-more-row">
            <button
              type="button"
              className="btn btn-sm"
              disabled={loadingThread}
              onClick={() => void loadActiveThread({ before: groupHistory!.older })}
            >
              Load earlier messages
            </button>
          </div>
        )}

        {displayedMessages.map((m) => {
          const day = formatDayLabel(m.atMs);
          const showDay = Boolean(day && day !== lastDay);
          const hasReply = Boolean(m.replyTo && !m.deleted);
          const isGrouped =
            !showDay &&
            !hasReply &&
            !m.pinned &&
            lastAuthor === m.authorId &&
            Math.abs(m.atMs - lastMs) < 5 * 60 * 1000;

          if (day) lastDay = day;
          lastAuthor = m.authorId;
          lastMs = m.atMs;

          const replyTarget = hasReply && m.replyTo ? msgById.get(m.replyTo) : undefined;
          const replyPreview = replyTarget
            ? `${replyTarget.authorLabel}: ${redactSpoilers(replyTarget.body).slice(0, 96)}`
            : m.rawGroup?.preview
              ? redactSpoilers(m.rawGroup.preview)
              : 'Original message unavailable';

          const childReplies = replyCountByRoot.get(m.id) ?? 0;
          const isEditing = editingMsgId === m.id;
          const isConfirmDel = confirmDeleteId === m.id;
          const hasOpenPicker = pickerForMsgId === m.id;

          return (
            <div key={m.id}>
              {showDay && <div className="msg-day-divider">{day}</div>}
              <div
                data-msg-id={m.id}
                className={[
                  'msg-row',
                  isGrouped ? 'is-grouped' : 'is-group-start',
                  highlightId === m.id ? 'is-highlighted' : '',
                  hasOpenPicker ? 'has-open-picker' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onContextMenu={(e) => {
                  if (isEditing) return;
                  const sel = window.getSelection?.()?.toString().trim() || '';
                  const items: ContextMenuItem[] = [];
                  if (sel) {
                    items.push(
                      {
                        id: 'dm-copy-sel',
                        label: 'Copy selection',
                        icon: <Copy size={14} />,
                        onSelect: () => {
                          void platformBridge.copyText(sel);
                        },
                      },
                      { kind: 'separator' },
                    );
                  }
                  if (!m.deleted) {
                    items.push({
                      id: 'dm-reply',
                      label: 'Reply',
                      icon: <Reply size={14} />,
                      onSelect: () => {
                        setReplyTo({
                          id: m.id,
                          author: m.authorLabel,
                          preview: redactSpoilers(m.body).replace(/\s+/g, ' ').trim().slice(0, 90),
                        });
                        composerRef.current?.focus();
                      },
                    });
                    if (m.isMine) {
                      items.push({
                        id: 'dm-edit',
                        label: 'Edit message',
                        icon: <Edit3 size={14} />,
                        onSelect: () => {
                          setEditingMsgId(m.id);
                          setEditingBody(m.body);
                        },
                      });
                    }
                    items.push(
                      {
                        id: 'dm-pin',
                        label: m.pinned ? 'Unpin' : 'Pin',
                        icon: m.pinned ? <PinOff size={14} /> : <Pin size={14} />,
                        onSelect: () => void handleTogglePin(m),
                      },
                      {
                        id: 'dm-copy',
                        label: 'Copy text',
                        icon: <Copy size={14} />,
                        onSelect: () => {
                          void platformBridge.copyText(m.body);
                          setCopiedId(m.id);
                          window.setTimeout(() => setCopiedId((c) => (c === m.id ? null : c)), 1400);
                        },
                      },
                    );
                  }
                  if (!m.isMine) {
                    items.push(
                      { kind: 'separator' },
                      {
                        id: 'dm-report',
                        label: reportedMsgIds.has(m.id) ? 'Reported' : 'Report message',
                        icon: <Flag size={14} />,
                        danger: true,
                        disabled: reportedMsgIds.has(m.id) || reportingMsgId === m.id,
                        onSelect: () =>
                          void handleReportDmMessage({
                            id: m.id,
                            authorLabel: m.authorLabel,
                            authorId: m.authorId,
                            body: m.body,
                          }),
                      },
                      {
                        id: 'dm-profile',
                        label: `View ${m.authorLabel} profile`,
                        icon: <User size={14} />,
                        onSelect: () =>
                          setProfilePopover({
                            accountId: m.authorId,
                            fallbackHandle: m.authorLabel.replace(/^@+/, ''),
                            fallbackAvatarUrl: m.avatarUrl ?? null,
                          }),
                      },
                    );
                  }
                  if (m.isMine && !m.deleted) {
                    items.push(
                      { kind: 'separator' },
                      {
                        id: 'dm-delete',
                        label: 'Delete message',
                        icon: <Trash2 size={14} />,
                        danger: true,
                        onSelect: () => setConfirmDeleteId(m.id),
                      },
                    );
                  }
                  contextMenu.open(e, items);
                }}
              >
                <div className="msg-gutter">
                  {isGrouped ? (
                    <span className="msg-mini-time">{formatClock(m.atMs)}</span>
                  ) : (
                    <button
                      type="button"
                      className="msg-avatar-btn"
                      onClick={() =>
                        setProfilePopover({
                          accountId: m.authorId,
                          fallbackHandle: m.authorLabel.replace(/^@+/, ''),
                          fallbackAvatarUrl: m.avatarUrl ?? null,
                        })
                      }
                      aria-label={`View profile for ${m.authorLabel}`}
                    >
                      <UserAvatar label={m.authorLabel} url={m.avatarUrl} size={32} />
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
                        className={`msg-author ${m.isMine ? 'is-self' : ''}`}
                        onClick={() =>
                          setProfilePopover({
                            accountId: m.authorId,
                            fallbackHandle: m.authorLabel.replace(/^@+/, ''),
                            fallbackAvatarUrl: m.avatarUrl ?? null,
                          })
                        }
                      >
                        {m.authorLabel}
                      </button>
                      <span className="msg-time">{formatClock(m.atMs)}</span>
                      {m.edited && <span className="msg-time">· edited</span>}
                      {m.pinned && (
                        <span className="badge badge-teal">
                          <Pin size={10} /> Pinned
                        </span>
                      )}
                    </div>
                  )}

                  {isEditing ? (
                    <div className="msg-edit-box">
                      <textarea
                        ref={(el) => autoResizeTextarea(el, { minHeight: 44, maxHeight: 110 })}
                        className="textarea"
                        value={editingBody}
                        onChange={(e) => {
                          setEditingBody(e.target.value);
                          autoResizeTextarea(e.currentTarget, { minHeight: 44, maxHeight: 110 });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSaveEdit(m.id);
                          } else if (e.key === 'Escape') {
                            setEditingMsgId(null);
                          }
                        }}
                        autoFocus
                      />
                      <div className="msg-edit-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void handleSaveEdit(m.id)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setEditingMsgId(null)}
                        >
                          Cancel
                        </button>
                        <span>Enter to save · Esc to cancel</span>
                      </div>
                    </div>
                  ) : m.deleted ? (
                    <div className="msg-body is-deleted">Message deleted</div>
                  ) : m.filename && IMAGE_FILENAME_RE.test(m.filename) && REDUNDANT_ATTACHMENT_BODY_RE.test((m.body || '').trim()) ? null : (
                    <div className="msg-body">
                      <FormattedText
                        text={m.body}
                        query={searchOpen ? searchQuery : undefined}
                      />
                    </div>
                  )}

                  {!m.deleted && m.filename && (
                    <AttachmentRow
                      filename={m.filename}
                      onDownload={() => downloadAttachment(m.id, m.filename!)}
                      onOpenLightbox={(url, filename) =>
                        setLightbox({ url, filename, zoom: 1, panX: 0, panY: 0 })
                      }
                    />
                  )}

                  {!m.deleted && (m.reactions.length > 0 || (childReplies > 0 && threadBranchRoot === null)) && (
                    <div className="msg-foot">
                      {m.reactions.map((r) => (
                        <button
                          key={r.emoji}
                          type="button"
                          className={`msg-react-pill ${r.mine ? 'is-mine' : ''}`}
                          onClick={() => void handleToggleReaction(m, r.emoji)}
                        >
                          <span>{r.emoji}</span>
                          <span>{r.count}</span>
                        </button>
                      ))}

                      {m.reactions.length < MAX_REACTIONS_PER_MESSAGE && (
                        <span className="msg-picker-anchor">
                          <button
                            type="button"
                            className="msg-react-pill"
                            title="Add reaction"
                            onClick={() => setPickerForMsgId((curr) => (curr === m.id ? null : m.id))}
                          >
                            <SmilePlus size={12} />
                          </button>
                          {hasOpenPicker && (
                            <div className="msg-picker-float">
                              <EmojiPicker
                                onSelect={(emoji) => void handleToggleReaction(m, emoji)}
                                onClose={() => setPickerForMsgId(null)}
                              />
                            </div>
                          )}
                        </span>
                      )}

                      {childReplies > 0 && threadBranchRoot === null && (
                        <button
                          type="button"
                          className="chip"
                          onClick={() => setThreadBranchRoot(m.id)}
                        >
                          <GitBranch size={11} />
                          {childReplies === 1 ? '1 reply' : `${childReplies} replies`}
                        </button>
                      )}
                    </div>
                  )}

                  {hasOpenPicker && m.reactions.length === 0 && (
                    <div className="msg-picker-anchor" style={{ marginTop: 4 }}>
                      <EmojiPicker
                        onSelect={(emoji) => void handleToggleReaction(m, emoji)}
                        onClose={() => setPickerForMsgId(null)}
                      />
                    </div>
                  )}

                  {isConfirmDel && (
                    <div className="msg-confirm-bar">
                      <span>Delete this message for everyone?</span>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void handleDeleteMessage(m.id)}
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>

                {!m.deleted && !isEditing && (
                  <div className="msg-actions">
                    {QUICK_REACTIONS.slice(0, 3).map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        className="icon-btn"
                        title={`React with ${emoji}`}
                        onClick={() => void handleToggleReaction(m, emoji)}
                      >
                        <span style={{ fontSize: 13 }}>{emoji}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="icon-btn"
                      title="Add reaction"
                      aria-label="Add reaction"
                      onClick={() => setPickerForMsgId((curr) => (curr === m.id ? null : m.id))}
                    >
                      <SmilePlus size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Reply"
                      aria-label="Reply"
                      onClick={() => {
                        setReplyTo({
                          id: m.id,
                          author: m.authorLabel,
                          preview: redactSpoilers(m.body).replace(/\s+/g, ' ').trim().slice(0, 90),
                        });
                        composerRef.current?.focus();
                      }}
                    >
                      <Reply size={14} />
                    </button>
                    {childReplies > 0 && threadBranchRoot === null && (
                      <button
                        type="button"
                        className="icon-btn"
                        title="Filter reply thread"
                        aria-label="Filter reply thread"
                        onClick={() => setThreadBranchRoot(m.id)}
                      >
                        <GitBranch size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      title={m.pinned ? 'Unpin' : 'Pin'}
                      aria-label={m.pinned ? 'Unpin' : 'Pin'}
                      onClick={() => void handleTogglePin(m)}
                    >
                      {m.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={copiedId === m.id ? 'Copied' : 'Copy text'}
                      aria-label="Copy text"
                      onClick={() => {
                        void platformBridge.copyText(m.body);
                        setCopiedId(m.id);
                        window.setTimeout(() => setCopiedId((c) => (c === m.id ? null : c)), 1400);
                      }}
                    >
                      {copiedId === m.id ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                    {!m.isMine && (
                      <button
                        type="button"
                        className="icon-btn is-danger"
                        disabled={reportedMsgIds.has(m.id) || reportingMsgId === m.id}
                        title={reportedMsgIds.has(m.id) ? 'Reported' : 'Report message'}
                        aria-label={reportedMsgIds.has(m.id) ? 'Reported' : 'Report message'}
                        onClick={() =>
                          void handleReportDmMessage({
                            id: m.id,
                            authorLabel: m.authorLabel,
                            authorId: m.authorId,
                            body: m.body,
                          })
                        }
                      >
                        <Flag size={14} />
                      </button>
                    )}
                    {m.isMine && (
                      <>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Edit message"
                          aria-label="Edit message"
                          onClick={() => {
                            setEditingMsgId(m.id);
                            setEditingBody(m.body);
                          }}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn is-danger"
                          title="Delete message"
                          aria-label="Delete message"
                          onClick={() => setConfirmDeleteId(m.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const friendsNotInGroup = useMemo(() => {
    const memberSet = new Set([
      ...(groupHistory?.members ?? []),
      ...(groupHistory?.pending ?? []),
    ]);
    return friends.filter((f) => !memberSet.has(f.account_id));
  }, [friends, groupHistory]);

  return (
    <section
      className={`msg-dm-shell ${active ? 'has-active' : ''}`}
      aria-label="Direct messages and groups"
    >
      {/* Left Inbox List Pane */}
      <aside className="msg-dm-list-pane" aria-label="Conversations">
        <div className="msg-dm-list-head">
          <span className="msg-dm-list-title">Messages</span>
          <div className="msg-toolbar-group">
            <button
              type="button"
              className={`icon-btn ${crossSearchOpen ? 'is-active' : ''}`}
              title="Search across all conversations"
              aria-label="Search across all conversations"
              onClick={() => setCrossSearchOpen((o) => !o)}
            >
              <Search size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="New DM"
              aria-label="New DM"
              onClick={() => {
                setNewDmFilter('');
                setNewDmOpen(true);
              }}
            >
              <MessageSquarePlus size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="New Group"
              aria-label="New Group"
              onClick={() => {
                setNewGroupTitle('');
                setNewGroupInvites([]);
                setNewGroupError(null);
                setNewGroupOpen(true);
              }}
            >
              <Users size={14} />
            </button>
          </div>
        </div>

        {/* Cross-inbox Search Panel */}
        {crossSearchOpen && (
          <div className="msg-cross-search">
            <div className="msg-search-input-wrap" style={{ maxWidth: 'none' }}>
              <Search size={13} />
              <input
                type="text"
                className="input"
                value={crossQuery}
                onChange={(e) => setCrossQuery(e.target.value)}
                placeholder="Search loaded DMs & groups…"
                aria-label="Search across inbox"
                autoFocus
              />
              {crossQuery && (
                <button
                  type="button"
                  className="msg-search-clear"
                  onClick={() => setCrossQuery('')}
                  aria-label="Clear inbox search"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <div className="msg-cross-search-chips">
              <button
                type="button"
                className={`chip ${crossFilesOnly ? 'is-active' : ''}`}
                onClick={() => setCrossFilesOnly((v) => !v)}
              >
                <Paperclip size={11} /> Files
              </button>
              <button
                type="button"
                className={`chip ${crossPinnedOnly ? 'is-active' : ''}`}
                onClick={() => setCrossPinnedOnly((v) => !v)}
              >
                <Pin size={11} /> Pinned
              </button>
            </div>
          </div>
        )}

        {!crossSearchOpen && (
          <div className="msg-dm-list-tabs">
            <SectionTabs
              placement="top"
              block
              ariaLabel="Conversation filter"
              value={inboxTab}
              onChange={setInboxTab}
              items={[
                { value: 'all', label: 'All' },
                { value: 'unread', label: 'Unread', badge: unreadInboxCount > 0 ? unreadInboxCount : undefined, badgeTone: 'accent' },
                { value: 'drafts', label: 'Drafts', badge: draftsInboxCount > 0 ? draftsInboxCount : undefined, badgeTone: 'neutral' },
              ]}
            />
          </div>
        )}

        <div className="msg-dm-list-scroll">
          {crossSearchOpen ? (
            crossSearchResults.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 12px' }}>
                <Search size={18} />
                <p>
                  {crossQuery.trim() || crossFilesOnly || crossPinnedOnly
                    ? 'No matches in loaded conversations.'
                    : 'Type a keyword or choose Files / Pinned to search loaded histories.'}
                </p>
              </div>
            ) : (
              crossSearchResults.map((hit) => (
                <button
                  key={`${threadKey(hit.target)}-${hit.id}`}
                  type="button"
                  className="msg-cross-result"
                  onClick={() => {
                    skipAutoReadRef.current = true;
                    pendingJumpIdRef.current = hit.id;
                    if (activeKey === threadKey(hit.target)) {
                      pendingJumpIdRef.current = null;
                      focusMessageById(hit.id);
                    } else {
                      setActive(hit.target);
                    }
                  }}
                >
                  <div className="msg-cross-result-head">
                    <span className="msg-cross-result-thread">{hit.threadTitle}</span>
                    <span>{formatShortTime(hit.atMs)}</span>
                  </div>
                  <div className="msg-cross-result-body">
                    <strong>{hit.author}: </strong>
                    {hit.maskedBody}
                  </div>
                </button>
              ))
            )
          ) : filteredInboxItems.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 12px' }}>
              <MessageSquare size={20} />
              <strong>
                {inboxTab === 'unread'
                  ? 'No unread messages'
                  : inboxTab === 'drafts'
                    ? 'No saved drafts'
                    : 'No conversations yet'}
              </strong>
              <p>Start a DM with a friend or create a private group.</p>
            </div>
          ) : (
            filteredInboxItems.map((item) => {
              const isSelected = activeKey === item.key;
              return (
                <div
                  key={item.key}
                  role="button"
                  tabIndex={0}
                  className={`msg-thread-row ${isSelected ? 'is-active' : ''} ${item.unread > 0 ? 'is-unread' : ''}`}
                  onClick={() => setActive(item.target)}
                  onContextMenu={(e) => {
                    const items: ContextMenuItem[] = [
                      {
                        id: 'conv-open',
                        label: 'Open conversation',
                        icon: <MessageSquare size={14} />,
                        onSelect: () => setActive(item.target),
                      },
                    ];
                    if (item.target.kind === 'dm') {
                      const peerId = item.target.peer;
                      const mention = `@${item.title.replace(/^@+/, '')}`;
                      items.push(
                        {
                          id: 'conv-profile',
                          label: 'View profile',
                          icon: <User size={14} />,
                          onSelect: () =>
                            setProfilePopover({
                              accountId: peerId,
                              fallbackHandle: item.title.replace(/^@+/, ''),
                              fallbackAvatarUrl: item.avatarUrl ?? null,
                            }),
                        },
                        {
                          id: 'conv-copy-handle',
                          label: `Copy ${mention}`,
                          icon: <Copy size={14} />,
                          onSelect: () => {
                            void platformBridge.copyText(mention);
                          },
                        },
                      );
                    } else {
                      const groupId = item.target.groupId;
                      items.push(
                        {
                          id: 'grp-mute',
                          label: item.muted ? 'Unmute group' : 'Mute group',
                          icon: item.muted ? <Bell size={14} /> : <BellOff size={14} />,
                          onSelect: () => {
                            void client
                              .chatGroups({ action: item.muted ? 'unmute' : 'mute', room: groupId })
                              .then(() => refreshDmsAndGroups())
                              .catch(() => {});
                          },
                        },
                        {
                          id: 'grp-manage',
                          label: 'Manage group',
                          icon: <Settings size={14} />,
                          onSelect: () => {
                            setActive(item.target);
                            setGroupManageOpen(true);
                          },
                        },
                        { kind: 'separator' },
                        {
                          id: 'grp-leave',
                          label: 'Leave group',
                          icon: <LogOut size={14} />,
                          danger: true,
                          onSelect: () => {
                            void client
                              .chatGroups({ action: 'leave', room: groupId })
                              .then(async () => {
                                await refreshDmsAndGroups();
                                if (activeKey === item.key) setActive(null);
                              })
                              .catch(() => {});
                          },
                        },
                      );
                    }
                    contextMenu.open(e, items);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActive(item.target);
                    }
                  }}
                >
                  {item.target.kind === 'dm' ? (
                    <UserAvatar
                      label={item.title}
                      url={item.avatarUrl}
                      size={32}
                      status={item.status}
                    />
                  ) : (
                    <span className="msg-thread-group-avatar">
                      <Users size={15} />
                    </span>
                  )}

                  <div className="msg-thread-meta">
                    <div className="msg-thread-top">
                      <span className="msg-thread-name">{item.title}</span>
                      <span className="msg-thread-time">{formatShortTime(item.atMs)}</span>
                    </div>
                    <div className="msg-thread-bottom">
                      <span className="msg-thread-preview">
                        {item.hasDraft ? (
                          <>
                            <span className="msg-thread-draft-tag">Draft:</span>
                            {redactSpoilers(item.draftText)}
                          </>
                        ) : (
                          item.preview
                        )}
                      </span>
                      {item.muted && <BellOff size={12} style={{ color: 'var(--text-faint)' }} />}
                      {item.unread > 0 && (
                        <span className="app-nav-badge">{item.unread}</span>
                      )}
                    </div>

                    {item.unjoinedGroup && (
                      <div
                        className="msg-thread-invite-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() =>
                            void handleGroupInviteResponse(item.unjoinedGroup!.id, true)
                          }
                        >
                          Join
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            void handleGroupInviteResponse(item.unjoinedGroup!.id, false)
                          }
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Active Conversation Stage */}
      <div
        className="msg-dm-stage"
        onDragOver={(e) => {
          if (!active) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragOver(false);
        }}
        onDrop={handleDrop}
      >
        {!active ? (
          <div className="empty-state">
            <MessageSquare size={26} />
            <strong>Select a conversation</strong>
            <p>Choose an existing thread from the left or start a new DM or private group.</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setNewDmOpen(true)}
              >
                <MessageSquarePlus size={14} /> New DM
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setNewGroupOpen(true)}
              >
                <Users size={14} /> New Group
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Conversation Header */}
            <header className="msg-conv-header">
              <div className="msg-conv-header-left">
                <button
                  type="button"
                  className="icon-btn msg-conv-back-btn"
                  aria-label="Back to conversations"
                  onClick={() => setActive(null)}
                >
                  <ArrowLeft size={16} />
                </button>

                {active.kind === 'dm' ? (
                  <button
                    type="button"
                    className="msg-conv-title-btn"
                    onClick={() =>
                      setProfilePopover({
                        accountId: active.peer,
                        fallbackHandle: activeTitle.replace(/^@+/, ''),
                        fallbackAvatarUrl: activePeerInfo?.avatarUrl ?? null,
                        status: activePeerInfo?.status,
                      })
                    }
                  >
                    <UserAvatar
                      label={activeTitle}
                      url={activePeerInfo?.avatarUrl}
                      size={26}
                      status={activePeerInfo?.status}
                    />
                    <span className="msg-conv-title">{activeTitle}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="msg-conv-title-btn"
                    onClick={() => {
                      setGroupRenameInput(activeTitle);
                      setGroupManageError(null);
                      setGroupConfirm(null);
                      setGroupManageOpen(true);
                    }}
                  >
                    <Users size={16} style={{ color: 'var(--teal)' }} />
                    <span className="msg-conv-title">{activeTitle}</span>
                    {groupHistory && (
                      <span className="msg-conv-subtitle">
                        {groupHistory.members.length} members
                      </span>
                    )}
                  </button>
                )}

                {isPeerTyping && (
                  <span className="msg-typing-indicator" aria-live="polite">
                    <span className="msg-typing-dots">
                      <span />
                      <span />
                      <span />
                    </span>
                    typing…
                  </span>
                )}
              </div>

              <div className="msg-conv-header-actions">
                <button
                  type="button"
                  className="icon-btn"
                  title="Start voice call"
                  aria-label="Start voice call"
                  onClick={() => void handleStartCall()}
                >
                  <Phone size={15} />
                </button>
                <button
                  type="button"
                  className={`icon-btn ${pinsOnly ? 'is-active' : ''}`}
                  title="Pinned messages"
                  aria-label="Toggle pinned messages"
                  onClick={() => setPinsOnly((v) => !v)}
                >
                  <Pin size={15} />
                </button>
                <button
                  type="button"
                  className={`icon-btn ${searchOpen ? 'is-active' : ''}`}
                  title="Search conversation (Ctrl+F)"
                  aria-label="Search conversation"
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
                {active.kind === 'group' && activeGroup && (
                  <>
                    <button
                      type="button"
                      className={`icon-btn ${activeGroup.muted ? 'is-active' : ''}`}
                      title={activeGroup.muted ? 'Unmute group' : 'Mute group'}
                      aria-label={activeGroup.muted ? 'Unmute group' : 'Mute group'}
                      onClick={() =>
                        void runGroupAction({ action: 'mute', muted: !activeGroup.muted })
                      }
                    >
                      {activeGroup.muted ? <BellOff size={15} /> : <Bell size={15} />}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Group settings"
                      aria-label="Manage group"
                      onClick={() => {
                        setGroupRenameInput(activeTitle);
                        setGroupManageError(null);
                        setGroupConfirm(null);
                        setGroupManageOpen(true);
                      }}
                    >
                      <Settings size={15} />
                    </button>
                  </>
                )}
              </div>
            </header>

            {/* In-conversation Search Bar */}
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
                  placeholder={`Search in ${activeTitle}…`}
                  aria-label="Search messages in conversation"
                />
                <span className="msg-search-count">
                  {searchQuery.trim()
                    ? activeSearchMatches.length > 0
                      ? `${(searchIndex % activeSearchMatches.length) + 1} / ${activeSearchMatches.length}`
                      : '0 matches'
                    : ''}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={activeSearchMatches.length === 0}
                  onClick={() => stepSearch(-1)}
                  title="Previous match"
                  aria-label="Previous match"
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={activeSearchMatches.length === 0}
                  onClick={() => stepSearch(1)}
                  title="Next match"
                  aria-label="Next match"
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
                  aria-label="Close search"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Filter Banners */}
            {pinsOnly && (
              <div className="msg-inline-banner is-teal">
                <Pin size={13} />
                <span className="msg-inline-banner-text">Showing pinned messages</span>
                <button type="button" className="btn btn-sm" onClick={() => setPinsOnly(false)}>
                  Show all
                </button>
              </div>
            )}

            {threadBranchRoot !== null && (
              <div className="msg-inline-banner is-teal">
                <GitBranch size={13} />
                <span className="msg-inline-banner-text">Viewing reply thread branch</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setThreadBranchRoot(null)}
                >
                  Back to all messages
                </button>
              </div>
            )}

            {threadError && (
              <div className="msg-inline-banner is-error">
                <AlertCircle size={14} />
                <span className="msg-inline-banner-text">{threadError}</span>
                <button type="button" className="btn btn-sm" onClick={() => void loadActiveThread()}>
                  Retry
                </button>
              </div>
            )}

            {/* Message Feed */}
            <div className="msg-feed-wrap">
              <div ref={feedRef} className="msg-feed" onScroll={handleFeedScroll}>
                {renderMessageList()}
              </div>

              {scrolledUp && (
                <button
                  type="button"
                  className="msg-jump-latest"
                  onClick={() => {
                    skipAutoReadRef.current = false;
                    scrollToBottom('smooth');
                  }}
                >
                  <ArrowDown size={13} />
                  Jump to latest
                </button>
              )}
            </div>

            {dragOver && (
              <div className="msg-drop-overlay">
                <Paperclip size={26} />
                Drop file to attach
                <small>PNG, JPEG, GIF up to 4 MiB, or TXT/LOG up to 1 MiB</small>
              </div>
            )}

            {/* Composer */}
            <div className="msg-composer-wrap">
              {autocomplete?.kind === 'mention' && (
                <MentionAutocomplete
                  items={autocomplete.mentionItems}
                  selectedIndex={autocompleteIdx}
                  onSelect={applyMentionCandidate}
                />
              )}

              {autocomplete?.kind === 'emoji' && autocomplete.emojiItems.length > 0 && (
                <div className="msg-autocomplete" role="listbox" aria-label="Emoji suggestions">
                  {autocomplete.emojiItems.map((item, idx) => (
                    <button
                      key={`${item.kind}-${item.label}`}
                      type="button"
                      role="option"
                      aria-selected={idx === autocompleteIdx % autocomplete.emojiItems.length}
                      className={`msg-autocomplete-item ${idx === autocompleteIdx % autocomplete.emojiItems.length ? 'is-selected' : ''}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyAutocomplete(item);
                      }}
                    >
                      <span>{item.label}</span>
                      {item.sub && <span className="msg-autocomplete-sub">{item.sub}</span>}
                    </button>
                  ))}
                </div>
              )}

              {sendError && (
                <div className="msg-composer-meta-row" style={{ borderColor: 'rgb(248 113 113 / 35%)', color: 'var(--danger)' }}>
                  <span className="msg-composer-meta-text">
                    <AlertCircle size={13} />
                    {sendError}
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {nonceRef.current && (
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

              {replyTo && (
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

              {attachment && (
                <div className="msg-composer-meta-row">
                  <span className="msg-composer-meta-text">
                    <Paperclip size={13} style={{ color: 'var(--teal)' }} />
                    <strong>{attachment.name}</strong>
                    <span className="msg-attach-size">
                      ({Math.ceil(attachment.size / 1024)} KB)
                    </span>
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      if (attachment.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
                      setAttachment(null);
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
                    updateDraft(e.target.value);
                    setComposerCursor(e.target.selectionStart ?? e.target.value.length);
                    setAutocompleteIdx(0);
                    setMentionDismissedAt(null);
                    maybeSendTyping();
                  }}
                  onClick={(e) => {
                    setComposerCursor(e.currentTarget.selectionStart ?? draft.length);
                  }}
                  onKeyUp={(e) => {
                    setComposerCursor(e.currentTarget.selectionStart ?? draft.length);
                  }}
                  onKeyDown={handleComposerKeyDown}
                  onPaste={handlePaste}
                  placeholder={`Message ${activeTitle}`}
                  aria-label={`Message ${activeTitle}`}
                />
                <div className="msg-composer-foot">
                  <div className="msg-composer-tools">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".png,.jpg,.jpeg,.gif,.txt,.log,image/gif"
                      hidden
                      onChange={handleFileChange}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      title="Attach PNG/JPEG/GIF (≤ 4 MiB) or TXT/LOG (≤ 1 MiB)"
                      aria-label="Attach file"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Paperclip size={15} />
                    </button>
                    <span className="msg-picker-anchor">
                      <button
                        type="button"
                        className={`icon-btn ${composerEmojiOpen ? 'is-active' : ''}`}
                        title="Emoji, GIFs, and stickers"
                        aria-label="Emoji, GIFs, and stickers"
                        onClick={() => setComposerEmojiOpen((o) => !o)}
                      >
                        <SmilePlus size={15} />
                      </button>
                      {composerEmojiOpen && (
                        <div className="msg-picker-float">
                          <MediaPicker
                            onSelectEmoji={handleInsertEmoji}
                            onSelectSticker={handlePickSticker}
                            onSelectGif={handlePickGif}
                            onClose={() => setComposerEmojiOpen(false)}
                          />
                        </div>
                      )}
                    </span>
                  </div>

                  <div className="msg-composer-right">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={sending || (!draft.trim() && !attachment)}
                      onClick={() => void handleSend()}
                    >
                      <Send size={13} />
                      {sending ? 'Sending…' : 'Send'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* New DM Friend Picker Modal */}
      {newDmOpen && (
        <div className="modal-backdrop" onClick={() => setNewDmOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>New Direct Message</h3>
              <button type="button" className="icon-btn" onClick={() => setNewDmOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div className="msg-form-field">
                <input
                  type="text"
                  className="input"
                  value={newDmFilter}
                  onChange={(e) => setNewDmFilter(e.target.value)}
                  placeholder="Search friends by handle…"
                  autoFocus
                />
              </div>
              <div className="msg-picker-list">
                {friends
                  .filter((f) => {
                    const q = newDmFilter.trim().toLowerCase();
                    if (!q) return true;
                    return `${f.handle || ''} ${f.display_name || ''}`.toLowerCase().includes(q);
                  })
                  .map((f) => {
                    const label = formatHandle(f.handle, f.display_name || 'Friend');
                    return (
                      <button
                        key={f.account_id}
                        type="button"
                        className="msg-picker-row"
                        onClick={() => {
                          setActive({ kind: 'dm', peer: f.account_id });
                          setNewDmOpen(false);
                        }}
                      >
                        <UserAvatar
                          label={label}
                          url={f.avatar_url}
                          size={28}
                          status={f.online ? f.status || 'online' : 'offline'}
                        />
                        <span>{label}</span>
                        {f.title_name && (
                          <span className="msg-autocomplete-sub">{f.title_name}</span>
                        )}
                      </button>
                    );
                  })}
                {friends.length === 0 && (
                  <div className="app-nav-empty">Add friends first to start a direct message.</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Group Modal */}
      {newGroupOpen && (
        <div className="modal-backdrop" onClick={() => setNewGroupOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Create Private Group</h3>
              <button type="button" className="icon-btn" onClick={() => setNewGroupOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div className="msg-form-field">
                <label className="msg-form-label" htmlFor="new-group-title">
                  Group title
                </label>
                <input
                  id="new-group-title"
                  type="text"
                  className="input"
                  maxLength={64}
                  value={newGroupTitle}
                  onChange={(e) => setNewGroupTitle(e.target.value)}
                  placeholder="e.g. Weekend Cup Squad"
                  autoFocus
                />
              </div>

              <div className="msg-form-field">
                <span className="msg-form-label">
                  Invite friends ({newGroupInvites.length} selected · choose 2–9)
                </span>
                <div className="msg-picker-list">
                  {friends.map((f) => {
                    const selected = newGroupInvites.includes(f.account_id);
                    const label = formatHandle(f.handle, f.display_name || 'Friend');
                    return (
                      <button
                        key={f.account_id}
                        type="button"
                        className={`msg-picker-row ${selected ? 'is-selected' : ''}`}
                        onClick={() => {
                          setNewGroupInvites((prev) =>
                            prev.includes(f.account_id)
                              ? prev.filter((id) => id !== f.account_id)
                              : prev.length < 9
                                ? [...prev, f.account_id]
                                : prev,
                          );
                        }}
                      >
                        <UserAvatar
                          label={label}
                          url={f.avatar_url}
                          size={26}
                          status={f.online ? f.status || 'online' : 'offline'}
                        />
                        <span>{label}</span>
                        {selected && (
                          <Check size={14} style={{ marginLeft: 'auto', color: 'var(--teal)' }} />
                        )}
                      </button>
                    );
                  })}
                  {friends.length === 0 && (
                    <div className="app-nav-empty">You need at least 2 friends to create a group.</div>
                  )}
                </div>
              </div>

              {newGroupError && (
                <div className="msg-inline-banner is-error" style={{ borderRadius: 'var(--radius-sm)' }}>
                  <AlertCircle size={14} />
                  <span>{newGroupError}</span>
                </div>
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setNewGroupOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={
                  newGroupBusy ||
                  !newGroupTitle.trim() ||
                  newGroupInvites.length < 2 ||
                  newGroupInvites.length > 9
                }
                onClick={() => void handleCreateGroup()}
              >
                {newGroupBusy ? 'Creating…' : 'Create group'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Group Management Modal */}
      {groupManageOpen && activeGroup && (
        <div className="modal-backdrop" onClick={() => setGroupManageOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Manage Group</h3>
              <button type="button" className="icon-btn" onClick={() => setGroupManageOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              {groupManageError && (
                <div
                  className="msg-inline-banner is-error"
                  style={{ borderRadius: 'var(--radius-sm)', marginBottom: 12 }}
                >
                  <AlertCircle size={14} />
                  <span>{groupManageError}</span>
                </div>
              )}

              {isGroupOwner && (
                <div className="msg-form-field">
                  <label className="msg-form-label" htmlFor="group-rename-input">
                    Rename group
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      id="group-rename-input"
                      type="text"
                      className="input"
                      maxLength={64}
                      value={groupRenameInput}
                      onChange={(e) => setGroupRenameInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={groupManageBusy || !groupRenameInput.trim() || groupRenameInput.trim() === activeTitle}
                      onClick={() =>
                        void runGroupAction({ action: 'rename', title: groupRenameInput.trim() })
                      }
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}

              <div className="msg-form-field">
                <span className="msg-form-label">
                  Members ({groupHistory?.members.length ?? 0})
                </span>
                <div className="msg-picker-list">
                  {(groupHistory?.members ?? []).map((memberId) => {
                    const u = lookupUser(memberId);
                    const memberIsOwner = memberId === (groupHistory?.owner || activeGroup.owner);
                    const isSelf = memberId === account?.account_id;
                    return (
                      <div key={memberId} className="msg-picker-row">
                        <UserAvatar label={u.handle} url={u.avatarUrl} size={26} status={u.status} />
                        <span>{u.handle}</span>
                        {memberIsOwner && (
                          <span className="badge badge-teal">
                            <Crown size={10} /> Owner
                          </span>
                        )}
                        <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
                          {isGroupOwner && !isSelf && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm"
                                title="Transfer ownership"
                                disabled={groupManageBusy}
                                onClick={() =>
                                  setGroupConfirm({ action: 'transfer', target: memberId })
                                }
                              >
                                <Crown size={12} /> Transfer
                              </button>
                              <button
                                type="button"
                                className="icon-btn is-danger"
                                title="Remove member"
                                aria-label={`Remove ${u.handle}`}
                                disabled={groupManageBusy}
                                onClick={() =>
                                  void runGroupAction({ action: 'remove', target: memberId })
                                }
                              >
                                <UserMinus size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {(groupHistory?.pending?.length ?? 0) > 0 && (
                <div className="msg-form-field">
                  <span className="msg-form-label">
                    Pending invitations ({groupHistory!.pending.length})
                  </span>
                  <div className="msg-picker-list">
                    {groupHistory!.pending.map((pendingId) => {
                      const u = lookupUser(pendingId);
                      return (
                        <div key={pendingId} className="msg-picker-row">
                          <UserAvatar label={u.handle} url={u.avatarUrl} size={24} />
                          <span>{u.handle}</span>
                          <span className="badge">Pending</span>
                          {isGroupOwner && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ marginLeft: 'auto' }}
                              disabled={groupManageBusy}
                              onClick={() =>
                                void runGroupAction({ action: 'cancel_invite', target: pendingId })
                              }
                            >
                              Cancel invite
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {isGroupOwner && friendsNotInGroup.length > 0 && (
                <div className="msg-form-field">
                  <span className="msg-form-label">Invite a friend</span>
                  <div className="msg-picker-list">
                    {friendsNotInGroup.map((f) => {
                      const label = formatHandle(f.handle, f.display_name || 'Friend');
                      return (
                        <div key={f.account_id} className="msg-picker-row">
                          <UserAvatar label={label} url={f.avatar_url} size={24} />
                          <span>{label}</span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ marginLeft: 'auto' }}
                            disabled={groupManageBusy}
                            onClick={() =>
                              void runGroupAction({ action: 'invite', target: f.account_id })
                            }
                          >
                            <UserPlus size={12} /> Invite
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {groupConfirm && (
                <div className="msg-confirm-bar" style={{ width: '100%', justifyContent: 'space-between' }}>
                  <span>
                    {groupConfirm.action === 'close'
                      ? 'Permanently close this group for all members?'
                      : groupConfirm.action === 'leave'
                        ? 'Leave this private group?'
                        : `Transfer group ownership to ${lookupUser(groupConfirm.target || '').handle}?`}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={groupManageBusy}
                      onClick={() => {
                        if (groupConfirm.action === 'transfer') {
                          void runGroupAction({ action: 'transfer', target: groupConfirm.target });
                        } else {
                          void runGroupAction({ action: groupConfirm.action }, true);
                        }
                      }}
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setGroupConfirm(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-foot" style={{ justifyContent: 'space-between' }}>
              {isGroupOwner ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={groupManageBusy}
                  onClick={() => setGroupConfirm({ action: 'close' })}
                >
                  Close group
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={groupManageBusy}
                  onClick={() => setGroupConfirm({ action: 'leave' })}
                >
                  Leave group
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={() => setGroupManageOpen(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Zoom/Pan Lightbox Image Viewer Modal */}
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
