import { useInterfaceText } from './i18n/interfaceText';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  AlertCircle,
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
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Flame,
  Gamepad2,
  Heart,
  History,
  Image as ImageIcon,
  Megaphone,
  MessageSquare,
  Paperclip,
  Pin,
  PinOff,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldAlert,
  SmilePlus,
  Sparkles,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import './theme.css';
import './conversation.css';
import { useAutoResizeTextarea } from './hooks/useAutoResizeTextarea';

export interface ConversationProps {
  api: (action: string, input?: any) => Promise<any>;
  me: any;
  channel?: any;
  peer?: string;
  game?: any;
}

interface PlayerProfile {
  handle: string;
  avatarUrl: string | null;
  relationship: string;
  recent: Array<{ game: string; network?: string; minutes: number }>;
  failed?: boolean;
}

interface PendingAttachment {
  name: string;
  size: number;
  base64: string;
}

interface ReportModalState {
  postId: string;
  isReply: boolean;
}

interface ProfileModalState {
  title: string;
  fallbackAvatarUrl: string | null;
  loading: boolean;
  profile: PlayerProfile | null;
  contextLabel: string;
}

const OPENPAK_ORIGIN = 'https://openpak.org';
const VERSE_ORIGIN = 'https://verse.openpak.org';
const MAX_ATTACHMENT_BYTES = 1048576; // 1 MiB
const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_. ()-]*\.(png|jpe?g|log|txt)$/i;
const IMAGE_FILENAME_RE = /\.(png|jpe?g)$/i;
const POST_LINK_RE = /(^|\n)openpak:\/\/post\/([1-9][0-9]{0,18})$/;
const SPOILER_RE = /\|\|([\s\S]*?)(?:\|\||$)/g;
const VERSE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const QUICK_EMOJIS = ['👍', '❤️', '😂', '🎉', '🔥', '🎮', '👀', '💯', '🙏', '😢', '🏆', '🫡'];

const VERSE_REPORT_REASONS: Array<{ id: number; label: string }> = [
  { id: 11, label: 'Bullying or harassment' },
  { id: 12, label: 'Inappropriate content' },
  { id: 13, label: 'Spam or advertising' },
  { id: 15, label: 'Piracy' },
  { id: 20, label: 'Personal information' },
  { id: 23, label: 'Impersonation' },
  { id: 9, label: 'Something else' },
];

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

function safeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\s\\\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      !parsed.hostname ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function safeVerseExternalUrl(pathOrId: string, kind: 'path' | 'media' | 'video'): string | null {
  if (kind === 'media' || kind === 'video') {
    if (!VERSE_ID_RE.test(pathOrId)) return null;
    return `${VERSE_ORIGIN}/posts/${pathOrId}/${kind}`;
  }
  if (!['/cdn/', '/avatars/', '/static/'].some((p) => pathOrId.startsWith(p))) return null;
  if (/[\s\\]/.test(pathOrId) || pathOrId.startsWith('//')) return null;
  return `${VERSE_ORIGIN}${pathOrId}`;
}

function formatHandle(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.trim().replace(/^@+/, '');
  return clean ? `@${clean}` : fallback;
}

function meDisplayLabel(me: any): string {
  const handle = typeof me?.handle === 'string' ? me.handle.trim().replace(/^@+/, '') : '';
  if (handle) return `@${handle}`;
  const displayName = typeof me?.display_name === 'string' ? me.display_name.trim() : '';
  return displayName || 'You';
}

function makeNonce(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function avatarToneClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return `opk-avatar-tone-${Math.abs(hash) % 8}`;
}

function avatarInitial(label: string): string {
  const clean = label.replace(/^@+/, '').trim();
  if (!clean) return '?';
  return Array.from(clean)[0].toUpperCase();
}

function parseTimestamp(raw: unknown): Date | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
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

function formatDateTime(date: Date | null): string {
  if (!date) return '';
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} · ${formatClock(date)}`;
}

function formatDurationMinutes(minutes: number): string {
  if (minutes < 1) return '<1 min';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatFileSize(bytes: unknown): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

function redactSpoilers(text: string): string {
  return text.replace(SPOILER_RE, '[spoiler]');
}

function countRunes(text: string): number {
  return Array.from(text).length;
}

function cleanNewsText(raw: string): string {
  return raw
    .replace(/\*\*/g, '')
    .replace(/^#{1,4} /gm, '')
    .replace(/`/g, '');
}

function dmMessageText(m: any): string {
  if (m?.deleted) return 'Message deleted';
  const kind = typeof m?.kind === 'string' ? m.kind : '';
  if (!kind || kind === 'text') return typeof m?.body === 'string' ? m.body : '';
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
}

function extractDmReactions(m: any): Record<string, number> {
  const counts: Record<string, number> = {};
  const addList = (arrKey: string, legacyKey: string) => {
    const arr = m?.[arrKey];
    if (Array.isArray(arr)) {
      const seen = new Set<string>();
      for (const item of arr) {
        if (typeof item === 'string' && item && !seen.has(item)) {
          seen.add(item);
          counts[item] = (counts[item] ?? 0) + 1;
        }
      }
      return;
    }
    const old = m?.[legacyKey];
    if (typeof old === 'string' && old) {
      counts[old] = (counts[old] ?? 0) + 1;
    }
  };
  addList('sender_reactions', 'sender_reaction');
  addList('recipient_reactions', 'recipient_reaction');
  return counts;
}

function parsePlayerProfile(data: any): PlayerProfile {
  const recentRaw = Array.isArray(data?.recent) ? data.recent : [];
  return {
    handle: typeof data?.handle === 'string' ? data.handle.trim().replace(/^@+/, '') : '',
    avatarUrl: safeOpenPakMediaUrl(data?.avatar_url),
    relationship: typeof data?.relationship === 'string' ? data.relationship : 'unknown',
    recent: recentRaw
      .filter((r: any) => r && typeof r.game === 'string' && r.game.trim())
      .map((r: any) => ({
        game: String(r.game),
        network: typeof r.network === 'string' ? r.network : undefined,
        minutes: typeof r.minutes === 'number' ? r.minutes : 0,
      })),
  };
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
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function guessMime(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'text/plain;charset=utf-8';
}

/* ── Safe CSP-compliant Rich Text Renderer (zero raw HTML) ───────────────── */

function HighlightMatches({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const out: ReactNode[] = [];
  let cursor = 0;
  let key = 0;
  while (cursor < text.length) {
    const idx = lowerText.indexOf(lowerQuery, cursor);
    if (idx === -1) {
      out.push(text.slice(cursor));
      break;
    }
    if (idx > cursor) out.push(text.slice(cursor, idx));
    out.push(
      <mark key={key++} className="opk-conv-mark">
        {text.slice(idx, idx + lowerQuery.length)}
      </mark>,
    );
    cursor = idx + lowerQuery.length;
  }
  return <>{out}</>;
}

const TOKEN_RE =
  /```[\s\S]+?```|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>]+|\*\*\*[^\n]+?\*\*\*|\*\*[^\n]+?\*\*|__[^\n]+?__|~~[^\n]+?~~|\*[^*\n]+\*|_[^_\n]+_(?!\w)|@[a-zA-Z0-9_.-]{2,32}|^> |^#{1,3} |^[-*] /gim;

function formatInline(source: string, query: string, depth: number, keyPrefix: string): ReactNode[] {
  if (!source) return [];
  if (depth >= 4) return [<HighlightMatches key={`${keyPrefix}-t`} text={source} query={query} />];

  const nodes: ReactNode[] = [];
  const regex = new RegExp(TOKEN_RE.source, TOKEN_RE.flags);
  let cursor = 0;
  let k = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(source)) !== null) {
    if (match.index < cursor) continue;
    const raw = match[0];
    if (
      (raw.startsWith('_') && !raw.startsWith('__') && match.index > 0 && /\w/.test(source[match.index - 1])) ||
      (raw.startsWith('@') && match.index > 0 && !/[\s(]/.test(source[match.index - 1]))
    ) {
      regex.lastIndex = match.index + 1;
      continue;
    }
    if (match.index > cursor) {
      nodes.push(
        <HighlightMatches
          key={`${keyPrefix}-p-${k++}`}
          text={source.slice(cursor, match.index)}
          query={query}
        />,
      );
    }

    cursor = match.index + raw.length;

    if (raw.startsWith('```') && raw.length >= 7) {
      const inner = raw.slice(3, -3).replace(/^\n/, '');
      nodes.push(
        <code key={`${keyPrefix}-cb-${k++}`} className="opk-code-block">
          <HighlightMatches text={inner} query={query} />
        </code>,
      );
    } else if (raw.startsWith('`') && raw.length >= 3) {
      nodes.push(
        <code key={`${keyPrefix}-ci-${k++}`} className="opk-code-inline">
          <HighlightMatches text={raw.slice(1, -1)} query={query} />
        </code>,
      );
    } else if (raw.startsWith('[') || raw.toLowerCase().startsWith('http')) {
      const isMasked = raw.startsWith('[');
      const splitIdx = isMasked ? raw.indexOf('](') : -1;
      const target = isMasked
        ? raw.slice(splitIdx + 2, -1)
        : raw.replace(/[.,;:!?)]+$/, '');
      const validUrl = safeExternalUrl(target);
      if (!validUrl) {
        nodes.push(<HighlightMatches key={`${keyPrefix}-bad-${k++}`} text={raw} query={query} />);
        continue;
      }
      const label = isMasked ? `${raw.slice(1, splitIdx)} ↗` : target;
      nodes.push(
        <a
          key={`${keyPrefix}-a-${k++}`}
          className="opk-link"
          href={validUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <HighlightMatches text={label} query={query} />
        </a>,
      );
      if (!isMasked && target.length < raw.length) {
        nodes.push(
          <HighlightMatches
            key={`${keyPrefix}-tr-${k++}`}
            text={raw.slice(target.length)}
            query={query}
          />,
        );
      }
    } else if (raw.startsWith('@')) {
      nodes.push(
        <span key={`${keyPrefix}-m-${k++}`} className="opk-mention">
          <HighlightMatches text={raw} query={query} />
        </span>,
      );
    } else if ((raw.startsWith('>') || raw.startsWith('#')) && raw.endsWith(' ')) {
      const lineEnd = source.indexOf('\n', cursor);
      const line = source.slice(cursor, lineEnd === -1 ? source.length : lineEnd);
      cursor += line.length;
      regex.lastIndex = cursor;
      const isQuote = raw.startsWith('>');
      nodes.push(
        <span
          key={`${keyPrefix}-blk-${k++}`}
          className={isQuote ? 'opk-quote-line' : 'opk-heading-line'}
        >
          {formatInline(line, query, depth + 1, `${keyPrefix}-b${k}`)}
        </span>,
      );
    } else if (raw === '- ' || raw === '* ') {
      nodes.push('• ');
    } else {
      const n =
        raw.length >= 7 && raw.startsWith('***') && raw.endsWith('***')
          ? 3
          : raw.startsWith('**') || raw.startsWith('__') || raw.startsWith('~~')
            ? 2
            : 1;
      const inner = formatInline(raw.slice(n, -n), query, depth + 1, `${keyPrefix}-f${k}`);
      if (n === 3) {
        nodes.push(
          <strong key={`${keyPrefix}-bi-${k++}`}>
            <em>{inner}</em>
          </strong>,
        );
      } else if (raw.startsWith('**')) {
        nodes.push(<strong key={`${keyPrefix}-b-${k++}`}>{inner}</strong>);
      } else if (raw.startsWith('__')) {
        nodes.push(<u key={`${keyPrefix}-u-${k++}`}>{inner}</u>);
      } else if (raw.startsWith('~~')) {
        nodes.push(<s key={`${keyPrefix}-s-${k++}`}>{inner}</s>);
      } else {
        nodes.push(<em key={`${keyPrefix}-i-${k++}`}>{inner}</em>);
      }
    }
  }

  if (cursor < source.length) {
    nodes.push(
      <HighlightMatches key={`${keyPrefix}-tail`} text={source.slice(cursor)} query={query} />,
    );
  }
  return nodes;
}

function FormattedBody({ text, query = '' }: { text: string; query?: string }) {
  const ui = useInterfaceText();
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());

  const parts = useMemo(() => {
    const out: Array<{ type: 'text'; value: string } | { type: 'spoiler'; start: number; value: string }> = [];
    if (!text.includes('||')) {
      out.push({ type: 'text', value: text });
      return out;
    }
    const re = new RegExp(SPOILER_RE.source, 'g');
    let at = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (m.index > at) out.push({ type: 'text', value: text.slice(at, m.index) });
      out.push({ type: 'spoiler', start: m.index, value: m[1] });
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push({ type: 'text', value: text.slice(at) });
    return out;
  }, [text]);

  const toggleSpoiler = (start: number) => {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(start)) next.delete(start);
      else next.add(start);
      return next;
    });
  };

  return (
    <div className="opk-body">
      {parts.map((part, idx) => {
        if (part.type === 'text') {
          return <span key={idx}>{formatInline(part.value, query, 0, `t${idx}`)}</span>;
        }
        const shown = revealed.has(part.start);
        return (
          <span key={idx}>
            <button
              type="button"
              className="opk-spoiler-btn"
              onClick={() => toggleSpoiler(part.start)}
              aria-expanded={shown}
            >
              {shown ? ui("ui.Hide spoiler") : ui("ui.Spoiler")}
            </button>
            {shown && (
              <span className="opk-spoiler-revealed">
                {formatInline(part.value, query, 0, `sp${idx}`)}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

/* ── Avatar Component (strictly https://openpak.org media only) ──────────── */

function Avatar({
  label,
  url,
  toneSeed,
  isPakka = false,
  onClick,
}: {
  label: string;
  url: string | null;
  toneSeed: string;
  isPakka?: boolean;
  onClick?: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeUrl = safeOpenPakMediaUrl(url);

  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);

  const className = [
    'opk-avatar-btn',
    isPakka ? 'opk-avatar-pakka' : avatarToneClass(toneSeed),
    onClick ? '' : 'is-static',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      disabled={!onClick}
      aria-label={onClick ? `View profile for ${label}` : label}
      title={onClick ? `View profile` : undefined}
    >
      {safeUrl && !imgFailed ? (
        <img
          src={safeUrl}
          alt={label}
          className="opk-avatar-img"
          loading="lazy"
          onError={() => setImgFailed(true)}
        />
      ) : isPakka ? (
        <Sparkles size={15} />
      ) : (
        avatarInitial(label)
      )}
    </button>
  );
}

/* ── Community Attachment Component ──────────────────────────────────────── */

function CommunityAttachment({
  filename,
  size,
  onDownload,
}: {
  filename: string;
  size?: number;
  onDownload: () => Promise<Uint8Array>;
}) {
  const ui = useInterfaceText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBroken, setPreviewBroken] = useState(false);
  const isImage = IMAGE_FILENAME_RE.test(filename);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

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
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      setError(ui("ui.Attachment unavailable"));
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    if (busy || !isImage) return;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }
    setBusy(true);
    setError(null);
    setPreviewBroken(false);
    try {
      const bytes = await onDownload();
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: guessMime(filename) });
      setPreviewUrl(URL.createObjectURL(blob));
    } catch {
      setError(ui("ui.Preview unavailable"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="opk-msg-foot">
        <button
          type="button"
          className="opk-attach-card-btn"
          onClick={handleSave}
          disabled={busy}
        >
          {isImage ? <ImageIcon size={14} /> : <FileText size={14} />}
          <span className="opk-attach-name">{filename}</span>
          {formatFileSize(size) && <span className="opk-attach-meta">{formatFileSize(size)}</span>}
          <Download size={13} />
        </button>
        {isImage && (
          <button
            type="button"
            className="opk-conv-pill-btn"
            onClick={handlePreview}
            disabled={busy}
          >
            {previewUrl ? <EyeOff size={13} /> : <Eye size={13} />}
            {previewUrl ? ui("ui.Hide") : ui("ui.Preview")}
          </button>
        )}
      </div>
      {previewUrl && !previewBroken && (
        <img
          src={previewUrl}
          alt={filename}
          className="opk-attach-preview"
          onError={() => setPreviewBroken(true)}
        />
      )}
      {error && <div className="opk-msg-time">{error}</div>}
    </div>
  );
}

/* ── Main Conversation Component ─────────────────────────────────────────── */

export default function Conversation({ api, me, channel, peer, game }: ConversationProps) {
  const ui = useInterfaceText();
  // Determine active mode from the single set prop
  const channelName: string = typeof channel?.name === 'string' ? channel.name : '';
  const channelVerseUrl: string =
    typeof channel?.verse_url === 'string' ? channel.verse_url : '';
  const isVerseMappedChannel = Boolean(
    channel &&
      channelVerseUrl &&
      channel.private !== true &&
      channel.history !== false,
  );

  const [earlierMessages, setEarlierMessages] = useState(false);

  const mode: 'dm' | 'verse' | 'community' = peer
    ? 'dm'
    : game || (isVerseMappedChannel && !earlierMessages)
      ? 'verse'
      : 'community';

  const viewKey = peer
    ? `dm:${peer}`
    : game
      ? `game:${game.kind ?? 'title'}:${game.id ?? ''}`
      : `channel:${channelName}`;

  const verseDestination = useMemo<Record<string, any> | null>(() => {
    if (game) {
      if (game.kind === 'room') return { channel: String(game.id) };
      const numericId = Number(game.id);
      if (Number.isFinite(numericId) && numericId > 0) return { game: numericId };
      return null;
    }
    if (channel && isVerseMappedChannel && channelName) {
      return { channel: channelName };
    }
    return null;
  }, [game, channel, isVerseMappedChannel, channelName]);

  // Shared UI & scroll refs
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const isNearBottomRef = useRef(true);
  const shouldSnapBottomRef = useRef(true);
  const requestSeqRef = useRef(0);
  const inFlightRefreshRef = useRef(false);
  const readThroughRef = useRef(0);

  // Profile cache (never leaks raw account IDs)
  const profileCacheRef = useRef<Map<string, PlayerProfile>>(new Map());
  const profilePendingRef = useRef<Set<string>>(new Set());
  const [profileVersion, setProfileVersion] = useState(0);

  // Shared view state
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [profileModal, setProfileModal] = useState<ProfileModalState | null>(null);

  // Community state
  const [snapshot, setSnapshot] = useState<any>(null);
  const [newsArchive, setNewsArchive] = useState<any[]>([]);
  const [rulePost, setRulePost] = useState<any>(null);
  const [newsFailed, setNewsFailed] = useState(false);
  const [beforeCursor, setBeforeCursor] = useState<number>(0);
  const [communityPosts, setCommunityPosts] = useState<any[]>([]);
  const [confirmAction, setConfirmAction] = useState<{
    kind: 'remove' | 'report' | 'verse-delete';
    id: string | number;
  } | null>(null);

  // DM state
  const [dmMessages, setDmMessages] = useState<any[]>([]);
  const [highlightId, setHighlightId] = useState<string | number | null>(null);

  // OpenVerse state
  const [verseFeed, setVerseFeed] = useState<any>(null);
  const [verseSort, setVerseSort] = useState<'fresh' | 'popular'>('fresh');
  const [versePage, setVersePage] = useState(1);
  const [verseThread, setVerseThread] = useState<string | null>(null);
  const [verseSpoiler, setVerseSpoiler] = useState(false);
  const [revealedPosts, setRevealedPosts] = useState<Set<string>>(() => new Set());
  const [reactingIds, setReactingIds] = useState<Set<string>>(() => new Set());
  const [emojiPickerPost, setEmojiPickerPost] = useState<string | null>(null);
  const [reportedPosts, setReportedPosts] = useState<Set<string>>(() => new Set());
  const [reportModal, setReportModal] = useState<ReportModalState | null>(null);
  const [reportReason, setReportReason] = useState<number>(11);
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Composer state
  const [draft, setDraft] = useState('');
  useAutoResizeTextarea(composerRef, draft, { minHeight: 22, maxHeight: 92 });
  const [replyTo, setReplyTo] = useState<{ id: number; author: string; preview: string } | null>(
    null,
  );
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const nonceRef = useRef<string | null>(null);

  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [communitySearchHits, setCommunitySearchHits] = useState<any[]>([]);
  const [communitySearchOlder, setCommunitySearchOlder] = useState(0);
  const [communitySearchBusy, setCommunitySearchBusy] = useState(false);
  const [communitySearchError, setCommunitySearchError] = useState<string | null>(null);
  const searchSeqRef = useRef(0);

  // Scroll helpers
  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setScrolledUp(false);
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 72;
    isNearBottomRef.current = near;
    setScrolledUp(!near && el.scrollHeight > el.clientHeight + 120);
  }, []);

  // Resolve & cache player profiles without leaking raw account IDs
  const ensureProfiles = useCallback(
    (accountIds: string[]) => {
      const meId = typeof me?.account_id === 'string' ? me.account_id : '';
      const toFetch: string[] = [];
      for (const rawId of accountIds) {
        if (!rawId || rawId === meId) continue;
        if (profileCacheRef.current.has(rawId) || profilePendingRef.current.has(rawId)) continue;
        profilePendingRef.current.add(rawId);
        toFetch.push(rawId);
        if (toFetch.length >= 12) break;
      }
      if (toFetch.length === 0) return;

      void Promise.all(
        toFetch.map(async (id) => {
          try {
            const raw = await api('player', { peer: id });
            profileCacheRef.current.set(id, parsePlayerProfile(raw));
          } catch {
            profileCacheRef.current.set(id, {
              handle: '',
              avatarUrl: null,
              relationship: 'unknown',
              recent: [],
              failed: true,
            });
          } finally {
            profilePendingRef.current.delete(id);
          }
        }),
      ).then(() => {
        setProfileVersion((v) => v + 1);
      });
    },
    [api, me?.account_id],
  );

  // Open profile overlay (read-only)
  const openPlayerProfile = useCallback(
    async (
      opts: {
        peerId?: string;
        versePostId?: string;
        isSelf?: boolean;
        fallbackTitle: string;
        fallbackAvatarUrl: string | null;
        contextLabel: string;
      },
    ) => {
      if (opts.isSelf) {
        setProfileModal({
          title: meDisplayLabel(me),
          fallbackAvatarUrl: safeOpenPakMediaUrl(me?.avatar_url),
          loading: false,
          profile: {
            handle: typeof me?.handle === 'string' ? me.handle : '',
            avatarUrl: safeOpenPakMediaUrl(me?.avatar_url),
            relationship: 'self',
            recent: [],
          },
          contextLabel: 'Your account',
        });
        return;
      }

      setProfileModal({
        title: opts.fallbackTitle,
        fallbackAvatarUrl: opts.fallbackAvatarUrl,
        loading: true,
        profile: null,
        contextLabel: opts.contextLabel,
      });

      try {
        let raw: any = null;
        if (opts.versePostId && verseDestination) {
          raw = await api('verse', {
            ...verseDestination,
            action: 'profile',
            post: opts.versePostId,
          });
        } else if (opts.peerId) {
          raw = await api('player', { peer: opts.peerId });
        }
        const parsed = parsePlayerProfile(raw);
        if (opts.peerId && !parsed.failed) {
          profileCacheRef.current.set(opts.peerId, parsed);
          setProfileVersion((v) => v + 1);
        }
        setProfileModal((prev) =>
          prev
            ? {
                ...prev,
                title: parsed.handle ? formatHandle(parsed.handle, prev.title) : prev.title,
                loading: false,
                profile: parsed,
              }
            : null,
        );
      } catch {
        setProfileModal((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                profile: {
                  handle: '',
                  avatarUrl: null,
                  relationship: 'unknown',
                  recent: [],
                  failed: true,
                },
              }
            : null,
        );
      }
    },
    [api, me, verseDestination],
  );

  // Reset per-view state when switching target
  const lastViewKeyRef = useRef(viewKey);
  useEffect(() => {
    requestSeqRef.current += 1;
    searchSeqRef.current += 1;
    readThroughRef.current = 0;
    shouldSnapBottomRef.current = true;
    isNearBottomRef.current = true;
    nonceRef.current = null;

    setEarlierMessages(false);
    setLoading(true);
    setRefreshing(false);
    setError(null);
    setScrolledUp(false);
    setSnapshot(null);
    setCommunityPosts([]);
    setBeforeCursor(0);
    setNewsArchive([]);
    setRulePost(null);
    setNewsFailed(false);
    setDmMessages([]);
    setVerseFeed(null);
    setVerseSort('fresh');
    setVersePage(1);
    setVerseThread(null);
    setVerseSpoiler(false);
    setRevealedPosts(new Set());
    setEmojiPickerPost(null);
    setConfirmAction(null);
    setHighlightId(null);
    setDraft('');
    setReplyTo(null);
    setAttachment(null);
    setSendError(null);
    setSending(false);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchIndex(0);
    setCommunitySearchHits([]);
    setCommunitySearchOlder(0);
    setCommunitySearchError(null);
    setProfileModal(null);
    setReportModal(null);
  }, [viewKey]);

  // Fetch news archive for updates / rules
  const fetchNews = useCallback(async () => {
    const startKey = viewKey;
    try {
      const data = await api('news');
      if (lastViewKeyRef.current !== startKey) return;
      const items = Array.isArray(data?.items) ? data.items : [];
      setNewsArchive(items);
      setRulePost(data?.rules && typeof data.rules === 'object' ? data.rules : null);
      setNewsFailed(false);
    } catch {
      if (lastViewKeyRef.current === startKey) setNewsFailed(true);
    }
  }, [api, viewKey]);

  // Core data loader for all 3 modes
  const loadView = useCallback(
    async (opts?: { background?: boolean; loadOlderBefore?: number; resetView?: boolean }) => {
      const background = Boolean(opts?.background);
      const resetView = Boolean(opts?.resetView);
      if (background && inFlightRefreshRef.current) return;

      const seq = ++requestSeqRef.current;
      inFlightRefreshRef.current = true;
      if (background) setRefreshing(true);
      else setLoading(true);

      try {
        if (mode === 'dm' && peer) {
          ensureProfiles([peer]);
          const data = await api('messages', { peer });
          if (seq !== requestSeqRef.current) return;
          const rawList = Array.isArray(data?.messages)
            ? data.messages
            : Array.isArray(data)
              ? data
              : [];
          const sorted = [...rawList].sort((a, b) => Number(a?.id ?? 0) - Number(b?.id ?? 0));
          setDmMessages(sorted);
          setError(null);

          // Mark unread incoming messages as read when near bottom
          const maxIncomingUnread = sorted.reduce((maxId, m) => {
            if (m?.from_account === peer && m?.unread === true && typeof m?.id === 'number') {
              return Math.max(maxId, m.id);
            }
            return maxId;
          }, 0);
          if (
            maxIncomingUnread > readThroughRef.current &&
            isNearBottomRef.current &&
            document.visibilityState === 'visible'
          ) {
            readThroughRef.current = maxIncomingUnread;
            api('readMessage', { peer, through: maxIncomingUnread }).catch(() => {
              readThroughRef.current = 0;
            });
          }
        } else if (mode === 'verse' && verseDestination) {
          if (channelName === 'rules' && !rulePost && !newsFailed) {
            void fetchNews();
          }
          const activeThread = resetView ? null : verseThread;
          const activeSort = resetView ? 'fresh' : verseSort;
          const activePage = resetView ? 1 : versePage;
          const cmd: Record<string, any> = {
            ...verseDestination,
            action: activeThread ? 'thread' : activeSort,
            page: activePage,
          };
          if (activeThread) cmd.post = activeThread;
          const data = await api('verse', cmd);
          if (seq !== requestSeqRef.current) return;
          setVerseFeed(data);
          setError(null);
        } else if (mode === 'community' && channelName) {
          if (channelName === 'updates' || channelName === 'rules') {
            if (!background || newsArchive.length === 0) {
              void fetchNews();
            }
          }
          const beforeVal = resetView ? 0 : (opts?.loadOlderBefore ?? beforeCursor);
          const cmd: Record<string, any> = {
            action: 'list',
            channel: channelName,
          };
          if (beforeVal > 0) cmd.before = beforeVal;

          const data = await api('community', cmd);
          if (seq !== requestSeqRef.current) return;

          const incomingPosts = Array.isArray(data?.posts) ? data.posts : [];
          const sortedPosts = [...incomingPosts].sort(
            (a, b) => Number(a?.id ?? 0) - Number(b?.id ?? 0),
          );

          if (!resetView && opts?.loadOlderBefore && opts.loadOlderBefore > 0) {
            // Prepend older messages while keeping existing newer messages
            const scrollEl = scrollRef.current;
            const prevHeight = scrollEl?.scrollHeight ?? 0;
            const prevTop = scrollEl?.scrollTop ?? 0;

            setCommunityPosts((prev) => {
              const byId = new Map<number, any>();
              for (const p of sortedPosts) byId.set(Number(p.id), p);
              for (const p of prev) byId.set(Number(p.id), p);
              return Array.from(byId.values()).sort((a, b) => Number(a.id) - Number(b.id));
            });
            setBeforeCursor(opts.loadOlderBefore);
            setSnapshot(data);

            requestAnimationFrame(() => {
              if (scrollRef.current) {
                const delta = scrollRef.current.scrollHeight - prevHeight;
                scrollRef.current.scrollTop = prevTop + delta;
              }
            });
          } else {
            setSnapshot(data);
            setCommunityPosts((prev) => {
              if (!resetView && beforeCursor > 0 && background) {
                // Keep loaded older messages intact on background poll
                const byId = new Map<number, any>();
                for (const p of prev) byId.set(Number(p.id), p);
                for (const p of sortedPosts) byId.set(Number(p.id), p);
                return Array.from(byId.values()).sort((a, b) => Number(a.id) - Number(b.id));
              }
              return sortedPosts;
            });
          }
          setError(null);

          const authors = sortedPosts
            .filter((p) => !p?.own && typeof p?.author === 'string')
            .map((p) => String(p.author));
          if (authors.length > 0) ensureProfiles(authors);

          // Mark channel read when near bottom and channel has unread flag
          const chList = Array.isArray(data?.channels) ? data.channels : [];
          const selectedCh = chList.find((c: any) => c?.name === channelName) ?? channel;
          if (
            selectedCh?.unread === true &&
            sortedPosts.length > 0 &&
            isNearBottomRef.current &&
            document.visibilityState === 'visible'
          ) {
            const maxPostId = Number(sortedPosts[sortedPosts.length - 1]?.id ?? 0);
            if (maxPostId > readThroughRef.current) {
              readThroughRef.current = maxPostId;
              api('community', { action: 'read', channel: channelName, post: maxPostId }).catch(
                () => {
                  readThroughRef.current = 0;
                },
              );
            }
          }
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        if (!background) {
          const msg =
            typeof err?.message === 'string' && err.message.trim()
              ? err.message.trim()
              : 'Could not load conversation.';
          setError(msg);
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
        inFlightRefreshRef.current = false;
      }
    },
    [
      api,
      beforeCursor,
      channel,
      channelName,
      ensureProfiles,
      fetchNews,
      mode,
      newsArchive.length,
      newsFailed,
      peer,
      rulePost,
      verseDestination,
      versePage,
      verseSort,
      verseThread,
    ],
  );

  // Trigger load on view / mode / verse pagination changes
  useEffect(() => {
    const viewChanged = lastViewKeyRef.current !== viewKey;
    lastViewKeyRef.current = viewKey;
    void loadView({ background: false, resetView: viewChanged });
  }, [viewKey, mode, verseSort, versePage, verseThread]);

  // Listen for window 'openpak-refresh' and periodic refresh
  useEffect(() => {
    const onRefresh = () => {
      void loadView({ background: true });
    };
    window.addEventListener('openpak-refresh', onRefresh);

    const intervalMs = mode === 'dm' ? 8000 : mode === 'verse' ? 30000 : 12000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadView({ background: true });
      }
    }, intervalMs);

    return () => {
      window.removeEventListener('openpak-refresh', onRefresh);
      window.clearInterval(timer);
    };
  }, [loadView, mode]);

  // Snap to bottom when initial load finishes or new messages arrive while near bottom
  const bottomScrollSignal = useMemo(() => {
    if (mode === 'dm') return `dm:${dmMessages.length}:${dmMessages[dmMessages.length - 1]?.id ?? 0}`;
    if (mode === 'verse') {
      const posts = Array.isArray(verseFeed?.posts) ? verseFeed.posts : [];
      return `v:${verseThread ?? verseSort}:${versePage}:${posts.length}`;
    }
    return `c:${channelName}:${communityPosts.length}:${newsArchive.length}:${communityPosts[communityPosts.length - 1]?.id ?? 0}`;
  }, [
    mode,
    dmMessages,
    verseFeed,
    verseThread,
    verseSort,
    versePage,
    channelName,
    communityPosts,
    newsArchive.length,
  ]);

  useEffect(() => {
    if (loading) return;
    if (mode === 'verse' && verseSort === 'popular' && !verseThread) {
      // Popular feed is ranked top-down
      return;
    }
    if (shouldSnapBottomRef.current || isNearBottomRef.current) {
      shouldSnapBottomRef.current = false;
      requestAnimationFrame(() => scrollToBottom('auto'));
    }
  }, [bottomScrollSignal, loading, mode, verseSort, verseThread, scrollToBottom]);

  // Global keyboard shortcut for Ctrl/Cmd+F search & Escape
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if (e.key === 'Escape') {
        if (profileModal) setProfileModal(null);
        else if (reportModal) setReportModal(null);
        else if (emojiPickerPost) setEmojiPickerPost(null);
        else if (confirmAction) setConfirmAction(null);
        else if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
        } else if (replyTo) {
          setReplyTo(null);
          nonceRef.current = null;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmAction, emojiPickerPost, profileModal, replyTo, reportModal, searchOpen]);

  // Derived channel permissions from latest snapshot or parent prop
  const selectedChannel = useMemo(() => {
    const list = Array.isArray(snapshot?.channels) ? snapshot.channels : [];
    return list.find((c: any) => c?.name === channelName) ?? channel ?? null;
  }, [snapshot, channelName, channel]);

  const isUpdatesChannel = mode === 'community' && channelName === 'updates';
  const canWriteCommunity =
    mode === 'community' &&
    !isUpdatesChannel &&
    !isVerseMappedChannel &&
    selectedChannel?.write === true;
  const canReactCommunity = mode === 'community' && selectedChannel?.react === true;
  const canManageCommunity = mode === 'community' && selectedChannel?.manage === true;
  const canWriteVerse = mode === 'verse' && verseFeed?.writable === true;
  const showComposer = mode === 'dm' || canWriteCommunity || canWriteVerse;

  // News items for updates / rules (chronological oldest -> newest for bottom-first)
  const newsItems = useMemo(() => {
    if (mode !== 'community') return [];
    const list: any[] = [];
    if (channelName === 'rules' && rulePost) list.push(rulePost);
    if (channelName === 'updates') {
      const announcements = Array.isArray(snapshot?.announcements) ? snapshot.announcements : [];
      list.push(...announcements, ...newsArchive);
      list.sort((a, b) => String(a?.date ?? '9999').localeCompare(String(b?.date ?? '9999')));
    }
    return list;
  }, [mode, channelName, rulePost, snapshot, newsArchive]);

  // Live / upcoming community events
  const activeEvents = useMemo(() => {
    if (mode !== 'community' || beforeCursor > 0 || channelName === 'rules') return [];
    const now = Date.now();
    const raw = Array.isArray(snapshot?.events) ? snapshot.events : [];
    return raw.filter((ev: any) => {
      const end = parseTimestamp(ev?.end)?.getTime() ?? 0;
      const start = parseTimestamp(ev?.start)?.getTime() ?? 0;
      if (end <= now) return false;
      return (
        channelName === 'updates' ||
        channelName === ev?.channel ||
        (ev?.remind === true && start <= now)
      );
    });
  }, [mode, beforeCursor, channelName, snapshot]);

  // Server-backed search for Community channels
  const runCommunitySearch = useCallback(
    async (term: string, older = 0) => {
      const trimmed = term.trim();
      if (!trimmed || !channelName) {
        setCommunitySearchHits([]);
        setCommunitySearchOlder(0);
        setCommunitySearchError(null);
        setCommunitySearchBusy(false);
        return;
      }
      if (new TextEncoder().encode(trimmed).length > 120) {
        setCommunitySearchError('Shorten your search.');
        setCommunitySearchBusy(false);
        return;
      }

      const seq = ++searchSeqRef.current;
      setCommunitySearchBusy(true);
      setCommunitySearchError(null);

      const lower = trimmed.toLowerCase();
      const localNewsHits =
        older === 0
          ? newsItems.filter((item) =>
              `${item?.title ?? ''} ${item?.body ?? ''}`.toLowerCase().includes(lower),
            )
          : [];

      if (older === 0) {
        setCommunitySearchHits(localNewsHits);
        setSearchIndex(0);
      }

      try {
        const cmd: Record<string, any> = {
          action: 'list',
          channel: channelName,
          search: trimmed,
        };
        if (older > 0) cmd.before = older;
        const data = await api('community', cmd);
        if (seq !== searchSeqRef.current) return;
        const posts = (Array.isArray(data?.posts) ? data.posts : [])
          .slice()
          .reverse()
          .filter((p: any) => String(p?.body ?? '').toLowerCase().includes(lower));

        setCommunitySearchHits((prev) => (older > 0 ? [...prev, ...posts] : [...localNewsHits, ...posts]));
        setCommunitySearchOlder(Number(data?.older ?? 0));
      } catch {
        if (seq === searchSeqRef.current) {
          setCommunitySearchError('Could not search messages.');
        }
      } finally {
        if (seq === searchSeqRef.current) {
          setCommunitySearchBusy(false);
        }
      }
    },
    [api, channelName, newsItems],
  );

  useEffect(() => {
    if (mode !== 'community' || !searchOpen) return;
    const handle = window.setTimeout(() => {
      void runCommunitySearch(searchQuery, 0);
    }, 240);
    return () => window.clearTimeout(handle);
  }, [mode, searchOpen, searchQuery, runCommunitySearch]);

  // Client-side search matches for DM and OpenVerse
  const dmSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (mode !== 'dm' || !searchOpen || !q) return [];
    return dmMessages.filter((m) => dmMessageText(m).toLowerCase().includes(q));
  }, [mode, searchOpen, searchQuery, dmMessages]);

  const versePostsOrdered = useMemo(() => {
    const posts = Array.isArray(verseFeed?.posts) ? [...verseFeed.posts] : [];
    if (verseThread) {
      // Root first, replies chronological downward
      return posts;
    }
    if (verseSort === 'fresh') {
      // Bottom-first: oldest of page at top, newest at bottom above composer
      return posts.reverse();
    }
    // Popular: highest ranked at top
    return posts;
  }, [verseFeed, verseSort, verseThread]);

  const verseSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (mode !== 'verse' || !searchOpen || !q) return [];
    return versePostsOrdered.filter((p) => {
      if (String(p?.author ?? '').toLowerCase().includes(q)) return true;
      if (p?.spoiler === true && !revealedPosts.has(String(p.id))) return false;
      return String(p?.body ?? '').toLowerCase().includes(q);
    });
  }, [mode, searchOpen, searchQuery, versePostsOrdered, revealedPosts]);

  // Jump/highlight a matched message in DM or OpenVerse
  const focusMessageById = useCallback((id: string | number) => {
    setHighlightId(id);
    const el = scrollRef.current?.querySelector(`[data-msg-id="${CSS.escape(String(id))}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const stepSearch = (delta: number) => {
    if (mode === 'community') {
      if (
        delta > 0 &&
        searchIndex + 1 >= communitySearchHits.length &&
        communitySearchOlder > 0 &&
        !communitySearchBusy
      ) {
        void runCommunitySearch(searchQuery, communitySearchOlder);
        return;
      }
      if (communitySearchHits.length === 0) return;
      setSearchIndex((i) => (i + delta + communitySearchHits.length) % communitySearchHits.length);
      return;
    }
    const list = mode === 'dm' ? dmSearchMatches : verseSearchMatches;
    if (list.length === 0) return;
    const next = (searchIndex + delta + list.length) % list.length;
    setSearchIndex(next);
    focusMessageById(list[next].id);
  };

  // Copy text helper
  const copyText = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1500);
    } catch {
      // Clipboard unavailable in sandboxed context
    }
  }, []);

  // File picker for Community & DM attachments
  const handlePickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (
      file.size < 1 ||
      file.size > MAX_ATTACHMENT_BYTES ||
      file.name.length > 96 ||
      !SAFE_FILENAME_RE.test(file.name)
    ) {
      setSendError('Choose a PNG, JPEG, TXT or LOG up to 1 MiB with a simple filename.');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      if (buf.byteLength < 1 || buf.byteLength > MAX_ATTACHMENT_BYTES) {
        setSendError('File exceeds 1 MiB limit.');
        return;
      }
      setAttachment({
        name: file.name,
        size: buf.byteLength,
        base64: arrayBufferToBase64(buf),
      });
      nonceRef.current = null;
      setSendError(null);
    } catch {
      setSendError('Could not read selected file.');
    }
  };

  // Send message / post / reply
  const handleSend = async () => {
    if (sending) return;
    const trimmed = draft.trim();
    if (mode === 'verse') {
      if (!canWriteVerse || !verseDestination) return;
      if (!trimmed) return;
      if (countRunes(trimmed) > 280) {
        setSendError('OpenVerse posts are limited to 280 characters.');
        return;
      }
      setSending(true);
      setSendError(null);
      try {
        const cmd: Record<string, any> = {
          ...verseDestination,
          action: verseThread ? 'reply' : 'post',
          body: trimmed,
          spoiler: verseSpoiler,
        };
        if (verseThread) cmd.post = verseThread;
        await api('verse', cmd);
        setDraft('');
        setVerseSpoiler(false);
        shouldSnapBottomRef.current = true;
        if (!verseThread) {
          setVerseSort('fresh');
          setVersePage(1);
        }
        await loadView({ background: false });
      } catch (err: any) {
        setSendError(
          typeof err?.message === 'string' && err.message.trim()
            ? err.message.trim()
            : 'Could not publish to OpenVerse.',
        );
      } finally {
        setSending(false);
      }
      return;
    }

    if (!trimmed && !attachment) return;

    if (mode === 'dm' && peer) {
      nonceRef.current ??= makeNonce();
      setSending(true);
      setSendError(null);
      try {
        const payload: Record<string, any> = {
          peer,
          body: trimmed,
          nonce: nonceRef.current,
        };
        if (replyTo) payload.reply_to = replyTo.id;
        if (attachment) {
          payload.filename = attachment.name;
          payload.attachment = attachment.base64;
        }
        await api('sendMessage', payload);
        nonceRef.current = null;
        setDraft('');
        setReplyTo(null);
        setAttachment(null);
        shouldSnapBottomRef.current = true;
        await loadView({ background: true });
      } catch (err: any) {
        setSendError(
          typeof err?.message === 'string' && err.message.trim()
            ? err.message.trim()
            : 'Delivery unconfirmed. Retry sending.',
        );
      } finally {
        setSending(false);
      }
      return;
    }

    if (mode === 'community' && canWriteCommunity && channelName) {
      if (trimmed.length > 1000) {
        setSendError('Messages are limited to 1000 characters.');
        return;
      }
      nonceRef.current ??= makeNonce();
      setSending(true);
      setSendError(null);
      try {
        const cmd: Record<string, any> = {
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
        const data = await api('community', cmd);
        nonceRef.current = null;
        setDraft('');
        setReplyTo(null);
        setAttachment(null);
        setBeforeCursor(0);
        shouldSnapBottomRef.current = true;
        if (data && Array.isArray(data.posts)) {
          setSnapshot(data);
          setCommunityPosts(
            [...data.posts].sort((a: any, b: any) => Number(a.id) - Number(b.id)),
          );
        } else {
          await loadView({ background: true });
        }
      } catch (err: any) {
        setSendError(
          typeof err?.message === 'string' && err.message.trim()
            ? err.message.trim()
            : 'Delivery unconfirmed. Retry sending.',
        );
      } finally {
        setSending(false);
      }
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  // Community post / event actions
  const runCommunityAction = async (action: string, extra: Record<string, any> = {}) => {
    if (!channelName) return;
    try {
      const data = await api('community', {
        action,
        channel: channelName,
        ...extra,
      });
      setConfirmAction(null);
      if (data && Array.isArray(data.posts)) {
        setSnapshot(data);
        setCommunityPosts(
          [...data.posts].sort((a: any, b: any) => Number(a.id) - Number(b.id)),
        );
      } else {
        await loadView({ background: true });
      }
    } catch {
      setSendError('Action could not be completed. Refresh and try again.');
    }
  };

  const downloadCommunityAttachment = async (postId: number, expectedName: string) => {
    const data = await api('community', {
      action: 'download',
      channel: channelName,
      post: postId,
    });
    const encoded = data?.attachment;
    if (
      data?.filename !== expectedName ||
      !SAFE_FILENAME_RE.test(expectedName) ||
      typeof encoded !== 'string' ||
      encoded.length > 1398104
    ) {
      throw new Error('Invalid attachment response');
    }
    const bytes = base64ToUint8Array(encoded);
    if (bytes.byteLength < 1 || bytes.byteLength > MAX_ATTACHMENT_BYTES) {
      throw new Error('Attachment size invalid');
    }
    return bytes;
  };

  // OpenVerse reactions, delete, report
  const toggleVerseReaction = async (post: any, emoji?: string) => {
    if (!verseDestination) return;
    const id = String(post.id);
    if (reactingIds.has(id)) return;
    const isHeart = !emoji || emoji === '❤️';
    const selected = isHeart
      ? post.yeahed === true
      : Boolean(post?.myReactions && post.myReactions[emoji]);

    setReactingIds((prev) => new Set(prev).add(id));
    setEmojiPickerPost(null);
    try {
      const cmd: Record<string, any> = {
        ...verseDestination,
        action: isHeart
          ? selected
            ? 'unyeah'
            : 'yeah'
          : selected
            ? 'unreact'
            : 'react',
        post: id,
      };
      if (!isHeart && emoji) cmd.emoji = emoji;
      const result = await api('verse', cmd);
      const updated = Array.isArray(result?.posts)
        ? result.posts.find((item: any) => String(item.id) === id)
        : null;
      if (updated) {
        setVerseFeed((prev: any) => {
          if (!prev || !Array.isArray(prev.posts)) return prev;
          return {
            ...prev,
            posts: prev.posts.map((item: any) =>
              String(item.id) === id
                ? {
                    ...item,
                    yeahed: updated.yeahed,
                    yeahs: updated.yeahs,
                    reactions: updated.reactions,
                    myReactions: updated.myReactions,
                  }
                : item,
            ),
          };
        });
      }
    } catch {
      setSendError('Could not update reaction. Refresh and try again.');
    } finally {
      setReactingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const deleteVersePost = async (id: string) => {
    if (!verseDestination) return;
    setConfirmAction(null);
    try {
      const res = await api('verse', {
        ...verseDestination,
        action: 'delete',
        post: id,
      });
      if (res?.deleted === id && verseThread === id) {
        setVerseThread(null);
      }
      await loadView({ background: false });
    } catch {
      setSendError('Deletion unconfirmed. Refreshing discussion…');
      await loadView({ background: true });
    }
  };

  const submitVerseReport = async () => {
    if (!reportModal || !verseDestination || reportBusy) return;
    if (countRunes(reportNote) > 280) {
      setReportError('Shorten your note to 280 characters.');
      return;
    }
    setReportBusy(true);
    setReportError(null);
    try {
      const res = await api('verse', {
        ...verseDestination,
        action: 'report',
        post: reportModal.postId,
        reason: reportReason,
        body: reportNote.trim(),
      });
      if (res?.reported !== reportModal.postId) {
        throw new Error('Report unconfirmed');
      }
      setReportedPosts((prev) => new Set(prev).add(reportModal.postId));
      setReportModal(null);
      setReportNote('');
    } catch {
      setReportError('Report unconfirmed. Check connection and try again.');
    } finally {
      setReportBusy(false);
    }
  };

  // Resolve display info for DM peer & Community authors (never raw IDs)
  const peerProfile = peer ? profileCacheRef.current.get(peer) : undefined;
  const peerLabel = peerProfile?.handle ? formatHandle(peerProfile.handle, 'Member') : 'Member';
  const peerAvatarUrl = peerProfile?.avatarUrl ?? null;
  const meLabel = meDisplayLabel(me);
  const meAvatarUrl = safeOpenPakMediaUrl(me?.avatar_url);

  const resolveCommunityAuthor = (post: any): { label: string; avatarUrl: string | null; isSelf: boolean } => {
    const meId = typeof me?.account_id === 'string' ? me.account_id : '';
    const isSelf = post?.own === true || (Boolean(meId) && post?.author === meId);
    if (isSelf) {
      return { label: meLabel, avatarUrl: meAvatarUrl, isSelf: true };
    }
    const cached = typeof post?.author === 'string' ? profileCacheRef.current.get(post.author) : undefined;
    return {
      label: cached?.handle ? formatHandle(cached.handle, 'Community member') : 'Community member',
      avatarUrl: cached?.avatarUrl ?? null,
      isSelf: false,
    };
  };

  // Keep profileVersion referenced so resolved handles re-render immediately
  void profileVersion;

  // Map messages by id for reply previews
  const dmById = useMemo(() => {
    const map = new Map<number, any>();
    for (const m of dmMessages) map.set(Number(m.id), m);
    return map;
  }, [dmMessages]);

  const communityById = useMemo(() => {
    const map = new Map<number, any>();
    for (const p of communityPosts) map.set(Number(p.id), p);
    return map;
  }, [communityPosts]);

  // Search match counters
  const activeSearchCount =
    mode === 'community'
      ? communitySearchHits.length
      : mode === 'dm'
        ? dmSearchMatches.length
        : verseSearchMatches.length;

  const activeSearchTerm = searchOpen ? searchQuery.trim() : '';

  const verseRulesUrl = safeExternalUrl(game?.verse_url ?? channelVerseUrl);

  /* ── Render Sections ─────────────────────────────────────────────────── */

  const renderNewsCard = (item: any, idx: number) => {
    const date = parseTimestamp(item?.date);
    const title = typeof item?.title === 'string' ? item.title : 'Update';
    const rawBody = typeof item?.body === 'string' ? item.body : '';
    const cleaned = cleanNewsText(rawBody);
    const links = Array.from(new Set(cleaned.match(/https:\/\/[^\s<>)\]]+/g) ?? []))
      .map((u) => safeExternalUrl(u))
      .filter((u): u is string => Boolean(u));

    return (
      <article key={`news-${item?.key ?? item?.date ?? idx}`} className="opk-news-card">
        <div className="opk-news-head">
          <Avatar label={ui("ui.Pakka")} url={null} toneSeed="pakka" isPakka />
          <div className="opk-msg-head">
            <span className="opk-msg-author is-official is-static">{ui("ui.Pakka")}</span>
            <span className="opk-msg-badge">{ui("ui.Official")}</span>
            {date && <span className="opk-msg-time">{formatDateTime(date)}</span>}
          </div>
        </div>
        <h3 className="opk-news-title">
          <HighlightMatches text={title} query={activeSearchTerm} />
        </h3>
        {cleaned && <FormattedBody text={cleaned} query={activeSearchTerm} />}
        {typeof item?.image === 'string' && item.image && (
          <div className="opk-attach-card">
            <ImageIcon size={14} />
            <span className="opk-attach-name">{ui("ui.Announcement image")}</span>
            <span className="opk-attach-meta">{ui("ui.Open on web")}</span>
          </div>
        )}
        {links.length > 0 && (
          <div className="opk-news-links">
            {links.map((url) => {
              let host = url;
              try {
                host = new URL(url).host;
              } catch {
                // fallback
              }
              return (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="opk-attach-card"
                >
                  <ExternalLink size={13} />
                  <span>{host}</span>
                </a>
              );
            })}
          </div>
        )}
      </article>
    );
  };

  const renderEventCard = (ev: any) => {
    const start = parseTimestamp(ev?.start);
    const end = parseTimestamp(ev?.end);
    const now = Date.now();
    const isLive = Boolean(start && end && start.getTime() <= now && now < end.getTime());
    const reminded = ev?.remind === true;
    const when =
      start && end
        ? `${formatDateTime(start)} – ${formatClock(end)}`
        : start
          ? formatDateTime(start)
          : '';

    return (
      <article
        key={`event-${ev?.id ?? ev?.title}`}
        className={`opk-event-card ${isLive ? 'is-live' : ''}`}
      >
        <div className="opk-event-top">
          <span className="opk-event-status">{isLive ? '● Live now' : ui("ui.Upcoming")}</span>
          {ev?.game && <span>{String(ev.game)}</span>}
          {when && (
            <span>
              <Calendar size={11} /> {when}
            </span>
          )}
        </div>
        <h4 className="opk-event-title">{String(ev?.title ?? 'Community event')}</h4>
        {typeof ev?.detail === 'string' && ev.detail.trim() && (
          <div className="opk-body">{ev.detail}</div>
        )}
        {typeof ev?.code === 'string' && ev.code.trim() && (
          <div className="opk-event-code">{ui("ui.Room code:")} {ev.code}</div>
        )}
        <div className="opk-msg-foot">
          <button
            type="button"
            className={`opk-conv-pill-btn ${reminded ? 'is-active' : ''}`}
            onClick={() =>
              void runCommunityAction(reminded ? 'forget' : 'remind', { event: String(ev.id) })
            }
          >
            {reminded ? <BellOff size={13} /> : <Bell size={13} />}
            {reminded ? ui("ui.Remove reminder") : ui("ui.Remind me")}
          </button>
        </div>
      </article>
    );
  };

  const renderDmHistory = () => {
    if (dmMessages.length === 0) {
      return (
        <div className="opk-conv-empty">
          <div className="opk-conv-empty-icon">
            <MessageSquare size={20} />
          </div>
          <p className="opk-conv-empty-title">{ui("ui.No messages yet")}</p>
          <p className="opk-conv-empty-sub">{ui("ui.Start a direct conversation with")} {peerLabel}.</p>
        </div>
      );
    }

    let lastDay = '';
    let lastAuthor = '';
    let lastTimeMs = 0;

    return (
      <div className="opk-conv-stack">
        {dmMessages.map((m) => {
          const id = Number(m?.id ?? 0);
          const isMine = m?.from_account !== peer;
          const authorKey = isMine ? 'self' : 'peer';
          const authorLabel = isMine ? meLabel : peerLabel;
          const avatarUrl = isMine ? meAvatarUrl : peerAvatarUrl;
          const sentAt = parseTimestamp(m?.sent_at_unix);
          const sentMs = sentAt?.getTime() ?? 0;
          const dayLabel = formatDayLabel(sentAt);
          const showDay = Boolean(dayLabel && dayLabel !== lastDay);
          const hasReplyRef = Boolean(m?.reply_to && !m?.deleted);
          const isGrouped =
            !showDay &&
            !hasReplyRef &&
            lastAuthor === authorKey &&
            Math.abs(sentMs - lastTimeMs) < 5 * 60 * 1000;

          if (dayLabel) lastDay = dayLabel;
          lastAuthor = authorKey;
          lastTimeMs = sentMs;

          const bodyText = dmMessageText(m);
          const reactions = m?.deleted ? {} : extractDmReactions(m);
          const reactionEntries = Object.entries(reactions);
          const replyTarget = hasReplyRef ? dmById.get(Number(m.reply_to)) : null;
          const replyPreview = replyTarget
            ? redactSpoilers(dmMessageText(replyTarget)).replace(/\s+/g, ' ').trim().slice(0, 110)
            : 'Original message unavailable';
          const copyId = `dm-${id}`;

          return (
            <div key={id}>
              {showDay && <div className="opk-conv-day">{dayLabel}</div>}
              <div
                data-msg-id={id}
                className={[
                  'opk-msg',
                  isGrouped ? 'is-grouped' : 'is-group-start',
                  highlightId === id ? 'is-highlighted' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="opk-msg-gutter">
                  {isGrouped ? (
                    <span className="opk-msg-mini-time">{formatClock(sentAt)}</span>
                  ) : (
                    <Avatar
                      label={authorLabel}
                      url={avatarUrl}
                      toneSeed={authorLabel}
                      onClick={() =>
                        void openPlayerProfile({
                          peerId: isMine ? undefined : peer,
                          isSelf: isMine,
                          fallbackTitle: authorLabel,
                          fallbackAvatarUrl: avatarUrl,
                          contextLabel: 'Direct message',
                        })
                      }
                    />
                  )}
                </div>

                <div className="opk-msg-main">
                  {hasReplyRef && (
                    <button
                      type="button"
                      className="opk-msg-reply-ref"
                      onClick={() => replyTarget && focusMessageById(replyTarget.id)}
                    >
                      <Reply size={12} />
                      <span className="opk-msg-reply-ref-text">{replyPreview}</span>
                    </button>
                  )}

                  {!isGrouped && (
                    <div className="opk-msg-head">
                      <button
                        type="button"
                        className={`opk-msg-author ${isMine ? 'is-self' : ''}`}
                        onClick={() =>
                          void openPlayerProfile({
                            peerId: isMine ? undefined : peer,
                            isSelf: isMine,
                            fallbackTitle: authorLabel,
                            fallbackAvatarUrl: avatarUrl,
                            contextLabel: 'Direct message',
                          })
                        }
                      >
                        {authorLabel}
                      </button>
                      {sentAt && <span className="opk-msg-time">{formatClock(sentAt)}</span>}
                      {m?.edited === true && <span className="opk-msg-time">{ui("ui.· edited")}</span>}
                      {m?.pinned === true && (
                        <span className="opk-msg-badge is-pin">
                          <Pin size={10} /> {ui("ui.Pinned")}
                        </span>
                      )}
                    </div>
                  )}

                  {m?.deleted ? (
                    <div className="opk-body is-deleted">{ui("ui.Message deleted")}</div>
                  ) : (
                    <FormattedBody text={bodyText} query={activeSearchTerm} />
                  )}

                  {!m?.deleted && typeof m?.filename === 'string' && m.filename && (
                    <div className="opk-attach-card" title={ui("ui.DM attachment download requires download_dm IPC")}>
                      {IMAGE_FILENAME_RE.test(m.filename) ? (
                        <ImageIcon size={14} />
                      ) : (
                        <FileText size={14} />
                      )}
                      <span className="opk-attach-name">{m.filename}</span>
                      <span className="opk-attach-meta">{ui("ui.Attachment")}</span>
                    </div>
                  )}

                  {reactionEntries.length > 0 && (
                    <div className="opk-msg-foot">
                      {reactionEntries.map(([emoji, count]) => (
                        <span key={emoji} className="opk-react-pill">
                          <span>{emoji}</span>
                          <span>{count}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {!m?.deleted && (
                  <div className="opk-msg-actions">
                    <button
                      type="button"
                      className="opk-conv-icon-btn"
                      title={ui("ui.Reply")}
                      aria-label={ui("ui.Reply")}
                      onClick={() => {
                        setReplyTo({
                          id,
                          author: authorLabel,
                          preview: redactSpoilers(bodyText).replace(/\s+/g, ' ').trim().slice(0, 90),
                        });
                        nonceRef.current = null;
                        composerRef.current?.focus();
                      }}
                    >
                      <Reply size={14} />
                    </button>
                    <button
                      type="button"
                      className="opk-conv-icon-btn"
                      title={ui("ui.Copy text")}
                      aria-label={ui("ui.Copy text")}
                      onClick={() => void copyText(copyId, bodyText)}
                    >
                      {copiedKey === copyId ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderCommunityHistory = () => {
    const olderCursor = Number(snapshot?.older ?? 0);
    const hasContent =
      newsItems.length > 0 ||
      activeEvents.length > 0 ||
      communityPosts.length > 0 ||
      (isUpdatesChannel && snapshot?.welcome === true);

    if (!hasContent && !newsFailed) {
      return (
        <div className="opk-conv-empty">
          <div className="opk-conv-empty-icon">
            {isUpdatesChannel ? <Megaphone size={20} /> : <MessageSquare size={20} />}
          </div>
          <p className="opk-conv-empty-title">{ui("ui.No messages yet")}</p>
          <p className="opk-conv-empty-sub">
            {canWriteCommunity
              ? `Start the conversation in #${channelName}.`
              : isUpdatesChannel
                ? ui("ui.News and announcements from Pakka will appear here.")
                : ui("ui.Nothing posted in this channel yet.")}
          </p>
        </div>
      );
    }

    let lastDay = '';
    let lastAuthor = '';
    let lastTimeMs = 0;

    return (
      <div className="opk-conv-stack">
        {olderCursor > 0 && (
          <div className="opk-conv-edge-row">
            <button
              type="button"
              className="opk-conv-btn"
              disabled={loading || refreshing}
              onClick={() => void loadView({ background: false, loadOlderBefore: olderCursor })}
            >
              {ui("ui.Load older messages")}
            </button>
          </div>
        )}

        {activeEvents.map(renderEventCard)}

        {newsItems.map(renderNewsCard)}

        {(isUpdatesChannel || channelName === 'rules') && newsFailed && (
          <div className="opk-conv-banner is-error">
            <AlertCircle size={15} />
            <span className="opk-conv-banner-text">{ui("ui.Could not load Pakka updates archive.")}</span>
            <button type="button" className="opk-conv-btn" onClick={() => void fetchNews()}>
              {ui("ui.Retry")}
            </button>
          </div>
        )}

        {communityPosts.map((p) => {
          const id = Number(p?.id ?? 0);
          const { label: authorLabel, avatarUrl, isSelf } = resolveCommunityAuthor(p);
          const created = parseTimestamp(p?.created);
          const createdMs = created?.getTime() ?? 0;
          const dayLabel = formatDayLabel(created);
          const showDay = Boolean(dayLabel && dayLabel !== lastDay);
          const rawBody = typeof p?.body === 'string' ? p.body : '';
          const postRef = POST_LINK_RE.exec(rawBody);
          const sharedPreview = postRef ? snapshot?.previews?.[postRef[2]] : null;
          const noteBody = postRef ? rawBody.replace(POST_LINK_RE, '') : rawBody;
          const hasReply = Boolean(p?.reply);
          const capacity = Number(p?.capacity ?? 0);
          const players = Number(p?.players ?? 0);
          const isGrouped =
            !showDay &&
            !hasReply &&
            !p?.pinned &&
            capacity === 0 &&
            lastAuthor === String(p?.author ?? '') &&
            Math.abs(createdMs - lastTimeMs) < 5 * 60 * 1000;

          if (dayLabel) lastDay = dayLabel;
          lastAuthor = String(p?.author ?? '');
          lastTimeMs = createdMs;

          const replyTarget = hasReply ? communityById.get(Number(p.reply)) : null;
          const replyPreview = replyTarget
            ? redactSpoilers(String(replyTarget.body ?? ''))
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 100)
            : `Reply to #${p.reply}`;

          const isConfirming = confirmAction?.id === id;
          const copyId = `c-${id}`;

          return (
            <div key={id}>
              {showDay && <div className="opk-conv-day">{dayLabel}</div>}
              <div
                data-msg-id={id}
                className={[
                  'opk-msg',
                  isGrouped ? 'is-grouped' : 'is-group-start',
                  highlightId === id ? 'is-highlighted' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="opk-msg-gutter">
                  {isGrouped ? (
                    <span className="opk-msg-mini-time">{formatClock(created)}</span>
                  ) : (
                    <Avatar
                      label={authorLabel}
                      url={avatarUrl}
                      toneSeed={authorLabel}
                      onClick={() =>
                        void openPlayerProfile({
                          peerId: isSelf ? undefined : String(p?.author ?? ''),
                          isSelf,
                          fallbackTitle: authorLabel,
                          fallbackAvatarUrl: avatarUrl,
                          contextLabel: 'Community member',
                        })
                      }
                    />
                  )}
                </div>

                <div className="opk-msg-main">
                  {hasReply && (
                    <button
                      type="button"
                      className="opk-msg-reply-ref"
                      onClick={() => replyTarget && focusMessageById(replyTarget.id)}
                    >
                      <Reply size={12} />
                      <span className="opk-msg-reply-ref-text">{replyPreview}</span>
                    </button>
                  )}

                  {!isGrouped && (
                    <div className="opk-msg-head">
                      <button
                        type="button"
                        className={`opk-msg-author ${isSelf ? 'is-self' : ''}`}
                        onClick={() =>
                          void openPlayerProfile({
                            peerId: isSelf ? undefined : String(p?.author ?? ''),
                            isSelf,
                            fallbackTitle: authorLabel,
                            fallbackAvatarUrl: avatarUrl,
                            contextLabel: 'Community member',
                          })
                        }
                      >
                        {authorLabel}
                      </button>
                      {created && <span className="opk-msg-time">{formatClock(created)}</span>}
                      {p?.pinned === true && (
                        <span className="opk-msg-badge is-pin">
                          <Pin size={10} /> {ui("ui.Pinned")}
                        </span>
                      )}
                      {canManageCommunity && p?.review && (
                        <span className="opk-msg-badge is-mod">{ui("ui.Pakka ·")} {String(p.review)}</span>
                      )}
                    </div>
                  )}

                  {noteBody.trim() && <FormattedBody text={noteBody} query={activeSearchTerm} />}

                  {postRef && (
                    <div className="opk-shared-card">
                      {sharedPreview ? (
                        <>
                          <div className="opk-shared-title">
                            #{String(sharedPreview.channel ?? '')} {ui("ui.· Post #")}{String(sharedPreview.id ?? '')}
                          </div>
                          <div className="opk-shared-excerpt">
                            {redactSpoilers(String(sharedPreview.excerpt ?? ''))}
                          </div>
                        </>
                      ) : (
                        <div className="opk-shared-excerpt">{ui("ui.Original post unavailable")}</div>
                      )}
                    </div>
                  )}

                  {typeof p?.filename === 'string' && p.filename && (
                    <CommunityAttachment
                      filename={p.filename}
                      size={typeof p.size === 'number' ? p.size : undefined}
                      onDownload={() => downloadCommunityAttachment(id, p.filename)}
                    />
                  )}

                  {capacity > 0 && (
                    <div className="opk-room-card">
                      <Users size={14} />
                      <span>
                        {players}/{capacity} {ui("ui.players")}
                      </span>
                      {p?.expires && (
                        <span className="opk-msg-time">
                          {ui("ui.until")} {formatClock(parseTimestamp(p.expires))}
                        </span>
                      )}
                      {p?.joined === true ? (
                        <button
                          type="button"
                          className="opk-conv-btn"
                          onClick={() => void runCommunityAction('leave', { post: id })}
                        >
                          {isSelf ? ui("ui.Close room") : ui("ui.Leave")}
                        </button>
                      ) : (
                        canWriteCommunity &&
                        players < capacity && (
                          <button
                            type="button"
                            className="opk-conv-btn is-primary"
                            onClick={() => void runCommunityAction('join', { post: id })}
                          >
                            {ui("ui.Join room")}
                          </button>
                        )
                      )}
                    </div>
                  )}

                  {(canReactCommunity || Number(p?.likes ?? 0) > 0) && (
                    <div className="opk-msg-foot">
                      <button
                        type="button"
                        className={`opk-react-pill is-heart ${p?.liked === true ? 'is-mine' : ''}`}
                        disabled={!canReactCommunity}
                        onClick={() =>
                          void runCommunityAction(p?.liked === true ? 'unlike' : 'like', {
                            post: id,
                          })
                        }
                        title={
                          !canReactCommunity
                            ? ui("ui.Hearts")
                            : p?.liked === true
                              ? ui("ui.Remove heart")
                              : ui("ui.Add heart")
                        }
                      >
                        <Heart size={12} fill={p?.liked === true ? 'currentColor' : 'none'} />
                        <span>{Number(p?.likes ?? 0)}</span>
                      </button>
                    </div>
                  )}

                  {isConfirming && (
                    <div className="opk-confirm-bar">
                      <span>
                        {confirmAction.kind === 'remove'
                          ? ui("ui.Remove this message?")
                          : ui("ui.Report this message to moderators?")}
                      </span>
                      <button
                        type="button"
                        className="opk-conv-btn is-danger"
                        onClick={() =>
                          void runCommunityAction(
                            confirmAction.kind === 'remove' ? 'remove' : 'report',
                            { post: id },
                          )
                        }
                      >
                        {ui("ui.Confirm")}
                      </button>
                      <button
                        type="button"
                        className="opk-conv-btn"
                        onClick={() => setConfirmAction(null)}
                      >
                        {ui("ui.Cancel")}
                      </button>
                    </div>
                  )}
                </div>

                <div className="opk-msg-actions">
                  {canReactCommunity && (
                    <button
                      type="button"
                      className={`opk-conv-icon-btn ${p?.liked === true ? 'is-active' : ''}`}
                      title={p?.liked === true ? ui("ui.Remove heart") : ui("ui.Heart")}
                      aria-label={p?.liked === true ? ui("ui.Remove heart") : ui("ui.Heart")}
                      onClick={() =>
                        void runCommunityAction(p?.liked === true ? 'unlike' : 'like', {
                          post: id,
                        })
                      }
                    >
                      <Heart size={14} fill={p?.liked === true ? 'currentColor' : 'none'} />
                    </button>
                  )}
                  {canWriteCommunity && (
                    <button
                      type="button"
                      className="opk-conv-icon-btn"
                      title={ui("ui.Reply")}
                      aria-label={ui("ui.Reply")}
                      onClick={() => {
                        setReplyTo({
                          id,
                          author: authorLabel,
                          preview: redactSpoilers(noteBody).replace(/\s+/g, ' ').trim().slice(0, 90),
                        });
                        nonceRef.current = null;
                        composerRef.current?.focus();
                      }}
                    >
                      <Reply size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="opk-conv-icon-btn"
                    title={ui("ui.Copy text")}
                    aria-label={ui("ui.Copy text")}
                    onClick={() => void copyText(copyId, noteBody)}
                  >
                    {copiedKey === copyId ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                  {canManageCommunity && (
                    <button
                      type="button"
                      className="opk-conv-icon-btn"
                      title={p?.pinned === true ? ui("ui.Unpin") : ui("ui.Pin")}
                      aria-label={p?.pinned === true ? ui("ui.Unpin") : ui("ui.Pin")}
                      onClick={() =>
                        void runCommunityAction(p?.pinned === true ? 'unpin' : 'pin', { post: id })
                      }
                    >
                      {p?.pinned === true ? <PinOff size={14} /> : <Pin size={14} />}
                    </button>
                  )}
                  {!isSelf && (
                    <button
                      type="button"
                      className="opk-conv-icon-btn"
                      title={ui("ui.Report")}
                      aria-label={ui("ui.Report")}
                      onClick={() => setConfirmAction({ kind: 'report', id })}
                    >
                      <Flag size={14} />
                    </button>
                  )}
                  {(isSelf || canManageCommunity) && (
                    <button
                      type="button"
                      className="opk-conv-icon-btn is-danger"
                      title={ui("ui.Remove")}
                      aria-label={ui("ui.Remove")}
                      onClick={() => setConfirmAction({ kind: 'remove', id })}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isUpdatesChannel && snapshot?.welcome === true && (
          <article className="opk-news-card is-welcome">
            <div className="opk-news-head">
              <Avatar label={ui("ui.Pakka")} url={null} toneSeed="pakka" isPakka />
              <div className="opk-msg-head">
                <span className="opk-msg-author is-official is-static">{ui("ui.Welcome to OpenPak!")}</span>
                <span className="opk-msg-time">{ui("ui.Only you can see this")}</span>
              </div>
            </div>
            <div className="opk-body">
              {ui("ui.Set up your console, then pick a channel to meet players. Keep personal details and friend codes out of public posts.")}
            </div>
            <div className="opk-msg-foot">
              <button
                type="button"
                className="opk-conv-btn"
                onClick={() => void runCommunityAction('dismiss_welcome')}
              >
                {ui("ui.Dismiss")}
              </button>
            </div>
          </article>
        )}
      </div>
    );
  };

  const renderVerseHistory = () => {
    const canReact = verseFeed?.canReact === true;
    const canReactEmoji = verseFeed?.canReactEmoji === true;
    const unavailableCount = Number(verseFeed?.unavailable ?? 0);
    const hasMore = verseFeed?.more === true && versePage < 10000;
    const isTopDown = verseSort === 'popular' && !verseThread;

    return (
      <div className={`opk-conv-stack ${isTopDown ? 'is-top-down' : ''}`}>
        {channelName === 'rules' && rulePost && renderNewsCard(rulePost, 0)}

        {verseFeed?.rules === false && verseRulesUrl && (
          <div className="opk-conv-banner is-accent">
            <ShieldAlert size={15} />
            <span className="opk-conv-banner-text">
              {ui("ui.Review the OpenVerse community rules before posting.")}
            </span>
            <a
              href={verseRulesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="opk-conv-btn"
            >
              {ui("ui.Open rules")} <ExternalLink size={12} />
            </a>
          </div>
        )}

        {unavailableCount > 0 && (
          <div className="opk-conv-banner">
            <AlertCircle size={15} />
            <span className="opk-conv-banner-text">
              {ui("ui.Some posts are unavailable while their authors are verified.")}
            </span>
          </div>
        )}

        {!verseThread && verseSort === 'fresh' && hasMore && (
          <div className="opk-conv-edge-row">
            <button
              type="button"
              className="opk-conv-btn"
              disabled={loading}
              onClick={() => setVersePage((p) => p + 1)}
            >
              {ui("ui.Older posts (page")} {versePage + 1})
            </button>
          </div>
        )}

        {versePostsOrdered.length === 0 ? (
          <div className="opk-conv-empty">
            <div className="opk-conv-empty-icon">
              <Gamepad2 size={20} />
            </div>
            <p className="opk-conv-empty-title">{ui("ui.No posts yet")}</p>
            <p className="opk-conv-empty-sub">
              {canWriteVerse
                ? ui("ui.Share the first post in this OpenVerse community.")
                : ui("ui.No OpenVerse posts found on this page.")}
            </p>
          </div>
        ) : (
          versePostsOrdered.map((p, idx) => {
            const id = String(p?.id ?? idx);
            const author = formatHandle(p?.author, 'OpenVerse member');
            const isOfficial = p?.official === true;
            const created = parseTimestamp(p?.created);
            const isHiddenSpoiler = p?.spoiler === true && !revealedPosts.has(id);
            const openPakAvatar = safeOpenPakMediaUrl(p?.avatar);
            const liked = p?.yeahed === true;
            const yeahs = Number(p?.yeahs ?? 0);
            const emojiCounts: Array<[string, number]> =
              p?.reactions && typeof p.reactions === 'object'
                ? Object.entries(p.reactions).filter(
                    ([, count]) => typeof count === 'number' && count > 0,
                  ) as Array<[string, number]>
                : [];
            const myReactions =
              p?.myReactions && typeof p.myReactions === 'object' ? p.myReactions : {};
            const replyCount = Number(p?.replies ?? 0);
            const isRoot = Boolean(verseThread && id === verseThread);
            const isBusyReact = reactingIds.has(id);
            const isReported = reportedPosts.has(id);
            const isConfirmDelete = confirmAction?.kind === 'verse-delete' && confirmAction.id === id;
            const copyId = `v-${id}`;

            // Strict https://openpak.org media rule: render inline <img> only for openpak.org /media/,
            // and render parent-handled external links for verse.openpak.org hosted media.
            const inlineMediaUrls: string[] = [];
            const externalMediaLinks: Array<{ label: string; url: string; kind: 'image' | 'video' }> = [];

            if (p?.attachment === true) {
              const url = safeVerseExternalUrl(id, 'media');
              if (url) externalMediaLinks.push({ label: 'View image on OpenVerse', url, kind: 'image' });
            }
            if (p?.video === true) {
              const url = safeVerseExternalUrl(id, 'video');
              if (url) externalMediaLinks.push({ label: 'Watch video on OpenVerse', url, kind: 'video' });
            }
            for (const field of [p?.drawing, p?.image]) {
              if (typeof field !== 'string' || !field) continue;
              const opk = safeOpenPakMediaUrl(field);
              if (opk) {
                inlineMediaUrls.push(opk);
              } else {
                const ext = safeVerseExternalUrl(field, 'path');
                if (ext) {
                  externalMediaLinks.push({
                    label: field === p?.drawing ? 'View drawing on OpenVerse' : 'View image on OpenVerse',
                    url: ext,
                    kind: 'image',
                  });
                }
              }
            }

            return (
              <div
                key={id}
                data-msg-id={id}
                className={[
                  'opk-msg',
                  'is-group-start',
                  isRoot ? 'is-thread-root' : '',
                  highlightId === id ? 'is-highlighted' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="opk-msg-gutter">
                  <Avatar
                    label={author}
                    url={openPakAvatar}
                    toneSeed={author}
                    isPakka={isOfficial && author === '@pakka'}
                    onClick={() =>
                      void openPlayerProfile({
                        versePostId: id,
                        fallbackTitle: author,
                        fallbackAvatarUrl: openPakAvatar,
                        contextLabel: isOfficial ? 'Official account' : 'OpenVerse member',
                      })
                    }
                  />
                </div>

                <div className="opk-msg-main">
                  <div className="opk-msg-head">
                    <button
                      type="button"
                      className={`opk-msg-author ${isOfficial ? 'is-official' : ''}`}
                      onClick={() =>
                        void openPlayerProfile({
                          versePostId: id,
                          fallbackTitle: author,
                          fallbackAvatarUrl: openPakAvatar,
                          contextLabel: isOfficial ? 'Official account' : 'OpenVerse member',
                        })
                      }
                    >
                      {author}
                    </button>
                    {isOfficial && <span className="opk-msg-badge">{ui("ui.Official")}</span>}
                    {created && <span className="opk-msg-time">{formatDateTime(created)}</span>}
                  </div>

                  {isHiddenSpoiler ? (
                    <div>
                      <button
                        type="button"
                        className="opk-post-spoiler-gate"
                        onClick={() => setRevealedPosts((prev) => new Set(prev).add(id))}
                      >
                        <Eye size={14} /> {ui("ui.Reveal spoiler")}
                      </button>
                    </div>
                  ) : (
                    <>
                      {typeof p?.body === 'string' && p.body && (
                        <FormattedBody text={p.body} query={activeSearchTerm} />
                      )}
                      {inlineMediaUrls.map((url) => (
                        <img
                          key={url}
                          src={url}
                          alt={ui("ui.Post media")}
                          className="opk-attach-preview"
                          loading="lazy"
                        />
                      ))}
                      {externalMediaLinks.length > 0 && (
                        <div className="opk-msg-foot">
                          {externalMediaLinks.map((m) => (
                            <a
                              key={m.url}
                              href={m.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="opk-attach-card"
                            >
                              {m.kind === 'video' ? <Video size={14} /> : <ImageIcon size={14} />}
                              <span>{m.label}</span>
                              <ExternalLink size={12} />
                            </a>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  <div className="opk-msg-foot">
                    {(canReact || yeahs > 0) && (
                      <button
                        type="button"
                        className={`opk-react-pill is-heart ${liked ? 'is-mine' : ''}`}
                        disabled={!canReact || isBusyReact || loading}
                        onClick={() => void toggleVerseReaction(p)}
                        title={!canReact ? ui("ui.Hearts") : liked ? ui("ui.Remove heart") : ui("ui.Add heart")}
                      >
                        <Heart size={12} fill={liked ? 'currentColor' : 'none'} />
                        <span>{yeahs}</span>
                      </button>
                    )}

                    {emojiCounts.map(([emoji, count]) => {
                      const mine = myReactions[emoji] === true;
                      return (
                        <button
                          key={emoji}
                          type="button"
                          className={`opk-react-pill ${mine ? 'is-mine' : ''}`}
                          disabled={!canReactEmoji || isBusyReact || loading}
                          onClick={() => void toggleVerseReaction(p, emoji)}
                        >
                          <span>{emoji}</span>
                          <span>{count}</span>
                        </button>
                      );
                    })}

                    {canReactEmoji && (
                      <button
                        type="button"
                        className="opk-react-pill"
                        disabled={isBusyReact || loading}
                        onClick={() =>
                          setEmojiPickerPost((curr) => (curr === id ? null : id))
                        }
                        title={ui("ui.Add reaction")}
                      >
                        <SmilePlus size={12} />
                      </button>
                    )}

                    {!verseThread && (canWriteVerse || replyCount > 0) && (
                      <button
                        type="button"
                        className="opk-conv-pill-btn"
                        disabled={loading}
                        onClick={() => {
                          shouldSnapBottomRef.current = true;
                          setVerseThread(id);
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                      >
                        <MessageSquare size={12} />
                        {replyCount === 1
                          ? '1 reply'
                          : replyCount > 1
                            ? `${replyCount} replies`
                            : ui("ui.Reply")}
                      </button>
                    )}
                  </div>

                  {emojiPickerPost === id && canReactEmoji && (
                    <div className="opk-emoji-popover" role="listbox" aria-label={ui("ui.Choose reaction")}>
                      {QUICK_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          className="opk-emoji-choice"
                          onClick={() => void toggleVerseReaction(p, emoji)}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}

                  {isConfirmDelete && (
                    <div className="opk-confirm-bar">
                      <span>
                        {verseThread && !isRoot ? ui("ui.Delete your reply?") : ui("ui.Delete your post?")}
                      </span>
                      <button
                        type="button"
                        className="opk-conv-btn is-danger"
                        onClick={() => void deleteVersePost(id)}
                      >
                        {ui("ui.Delete")}
                      </button>
                      <button
                        type="button"
                        className="opk-conv-btn"
                        onClick={() => setConfirmAction(null)}
                      >
                        {ui("ui.Cancel")}
                      </button>
                    </div>
                  )}
                </div>

                <div className="opk-msg-actions">
                  {canReact && (
                    <button
                      type="button"
                      className={`opk-conv-icon-btn ${liked ? 'is-active' : ''}`}
                      title={liked ? ui("ui.Remove heart") : ui("ui.Heart")}
                      aria-label={liked ? ui("ui.Remove heart") : ui("ui.Heart")}
                      disabled={isBusyReact}
                      onClick={() => void toggleVerseReaction(p)}
                    >
                      <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
                    </button>
                  )}
                  {!isHiddenSpoiler && typeof p?.body === 'string' && p.body && (
                    <button
                      type="button"
                      className="opk-conv-icon-btn"
                      title={ui("ui.Copy text")}
                      aria-label={ui("ui.Copy text")}
                      onClick={() => void copyText(copyId, p.body)}
                    >
                      {copiedKey === copyId ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  )}
                  {p?.canReport === true && p?.canDelete !== true && (
                    <button
                      type="button"
                      className="opk-conv-icon-btn"
                      disabled={isReported}
                      title={isReported ? ui("ui.Reported") : ui("ui.Report")}
                      aria-label={isReported ? ui("ui.Reported") : ui("ui.Report")}
                      onClick={() => {
                        setReportReason(11);
                        setReportNote('');
                        setReportError(null);
                        setReportModal({ postId: id, isReply: Boolean(verseThread && !isRoot) });
                      }}
                    >
                      <Flag size={14} />
                    </button>
                  )}
                  {canWriteVerse && p?.canDelete === true && !isOfficial && (
                    <button
                      type="button"
                      className="opk-conv-icon-btn is-danger"
                      title={ui("ui.Delete")}
                      aria-label={ui("ui.Delete")}
                      onClick={() => setConfirmAction({ kind: 'verse-delete', id })}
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
          <div className="opk-conv-edge-row">
            {versePage > 1 && (
              <button
                type="button"
                className="opk-conv-btn"
                disabled={loading}
                onClick={() => setVersePage((p) => Math.max(1, p - 1))}
              >
                {ui("ui.Newer posts")}
              </button>
            )}
            {verseSort === 'popular' && hasMore && (
              <button
                type="button"
                className="opk-conv-btn"
                disabled={loading}
                onClick={() => setVersePage((p) => p + 1)}
              >
                {ui("ui.Older posts")}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  /* ── Main Render ─────────────────────────────────────────────────────── */

  const composerPlaceholder =
    mode === 'dm'
      ? `Message ${peerLabel}`
      : mode === 'verse'
        ? verseThread
          ? 'Write a public reply on OpenVerse…'
          : 'Write a public post on OpenVerse…'
        : `Message #${channelName}`;

  const runeCount = countRunes(draft);
  const maxChars = mode === 'verse' ? 280 : 1000;
  const overLimit = runeCount > maxChars;
  const canSubmit =
    !sending &&
    !overLimit &&
    (mode === 'verse' ? draft.trim().length > 0 : draft.trim().length > 0 || attachment !== null);

  return (
    <section className="opk-conv" aria-label={ui("ui.Conversation")}>
      {/* Slim contextual utility bar (parent supplies main header) */}
      <div className="opk-conv-bar">
        <div className="opk-conv-bar-group">
          {mode === 'verse' && verseThread && (
            <button
              type="button"
              className="opk-conv-pill-btn is-active"
              onClick={() => {
                shouldSnapBottomRef.current = true;
                setVerseThread(null);
              }}
            >
              <ArrowLeft size={13} /> {ui("ui.Back to posts")}
            </button>
          )}

          {mode === 'verse' && !verseThread && (
            <>
              <button
                type="button"
                className={`opk-conv-pill-btn ${verseSort === 'fresh' ? 'is-active' : ''}`}
                disabled={loading}
                onClick={() => {
                  shouldSnapBottomRef.current = true;
                  setVerseSort('fresh');
                  setVersePage(1);
                }}
              >
                <Clock size={13} /> {ui("ui.Latest")}
              </button>
              <button
                type="button"
                className={`opk-conv-pill-btn ${verseSort === 'popular' ? 'is-active' : ''}`}
                disabled={loading}
                onClick={() => {
                  setVerseSort('popular');
                  setVersePage(1);
                }}
              >
                <Flame size={13} /> {ui("ui.Popular")}
              </button>
              {versePage > 1 && <span className="opk-conv-meta-chip">{ui("ui.Page")} {versePage}</span>}
            </>
          )}

          {isVerseMappedChannel && (
            <button
              type="button"
              className={`opk-conv-pill-btn ${earlierMessages ? 'is-active' : ''}`}
              onClick={() => {
                shouldSnapBottomRef.current = true;
                setEarlierMessages((v) => !v);
                setSearchOpen(false);
                setSearchQuery('');
              }}
            >
              <History size={13} />
              {earlierMessages ? ui("ui.Back to OpenVerse") : ui("ui.Earlier messages")}
            </button>
          )}

          {isUpdatesChannel && (
            <span className="opk-conv-meta-chip">
              <Megaphone size={12} /> {ui("ui.Read-only updates")}
            </span>
          )}

          {mode === 'community' && !isUpdatesChannel && Number(selectedChannel?.slow ?? 0) > 0 && (
            <span className="opk-conv-meta-chip">
              <Clock size={12} /> {ui("ui.Slow mode ·")} {Number(selectedChannel.slow)}s
            </span>
          )}
        </div>

        <div className="opk-conv-bar-spacer" />

        <div className="opk-conv-bar-group">
          <button
            type="button"
            className={`opk-conv-icon-btn ${searchOpen ? 'is-active' : ''}`}
            title={ui("ui.Search (Ctrl+F)")}
            aria-label={ui("ui.Search conversation")}
            onClick={() => {
              setSearchOpen((open) => {
                const next = !open;
                if (next) requestAnimationFrame(() => searchInputRef.current?.focus());
                else setSearchQuery('');
                return next;
              });
            }}
          >
            <Search size={15} />
          </button>
          <button
            type="button"
            className="opk-conv-icon-btn"
            title={ui("ui.Refresh")}
            aria-label={ui("ui.Refresh conversation")}
            disabled={loading || refreshing}
            onClick={() => void loadView({ background: true })}
          >
            <RefreshCw size={14} className={refreshing ? 'opk-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Collapsible search bar */}
      {searchOpen && (
        <>
          <div className="opk-conv-search">
            <div className="opk-conv-search-box">
              <Search size={14} />
              <input
                ref={searchInputRef}
                type="text"
                className="opk-conv-search-input"
                maxLength={120}
                value={searchQuery}
                placeholder={
                  mode === 'dm'
                    ? `Search messages with ${peerLabel}`
                    : mode === 'verse'
                      ? verseThread
                        ? ui("ui.Search replies")
                        : `Search posts · page ${versePage}`
                      : `Search #${channelName}`
                }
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
                  }
                }}
              />
            </div>
            <span className="opk-conv-search-count">
              {activeSearchCount === 0
                ? '0 / 0'
                : `${Math.min(searchIndex + 1, activeSearchCount)} / ${activeSearchCount}${
                    mode === 'community' && communitySearchOlder > 0 ? '+' : ''
                  }`}
            </span>
            <button
              type="button"
              className="opk-conv-icon-btn"
              title={ui("ui.Previous match")}
              aria-label={ui("ui.Previous match")}
              disabled={activeSearchCount === 0}
              onClick={() => stepSearch(-1)}
            >
              <ChevronUp size={15} />
            </button>
            <button
              type="button"
              className="opk-conv-icon-btn"
              title={ui("ui.Next match")}
              aria-label={ui("ui.Next match")}
              disabled={activeSearchCount === 0 && !(mode === 'community' && communitySearchOlder > 0)}
              onClick={() => stepSearch(1)}
            >
              <ChevronDown size={15} />
            </button>
            <button
              type="button"
              className="opk-conv-icon-btn"
              title={ui("ui.Close search")}
              aria-label={ui("ui.Close search")}
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
              }}
            >
              <X size={15} />
            </button>
          </div>

          {mode === 'community' && activeSearchTerm && (
            <div className="opk-conv-search-results">
              {communitySearchBusy && <div className="opk-msg-time">{ui("ui.Searching…")}</div>}
              {communitySearchError && (
                <div className="opk-conv-banner is-error">{communitySearchError}</div>
              )}
              {!communitySearchBusy && !communitySearchError && communitySearchHits.length === 0 && (
                <div className="opk-msg-time">{ui("ui.No matching messages found.")}</div>
              )}
              {communitySearchHits.map((hit, idx) => (
                <div
                  key={`hit-${hit?.id ?? hit?.key ?? idx}`}
                  className={`opk-conv-search-hit ${idx === searchIndex ? 'is-current' : ''}`}
                >
                  <div className="opk-conv-search-hit-meta">
                    <span>{hit?.title ? String(hit.title) : `Message #${hit?.id ?? ''}`}</span>
                    {(hit?.created || hit?.date) && (
                      <span>· {formatDateTime(parseTimestamp(hit.created ?? hit.date))}</span>
                    )}
                  </div>
                  <FormattedBody
                    text={String(hit?.body ?? '')}
                    query={activeSearchTerm}
                  />
                </div>
              ))}
              {communitySearchOlder > 0 && !communitySearchBusy && (
                <button
                  type="button"
                  className="opk-conv-btn"
                  onClick={() => void runCommunitySearch(searchQuery, communitySearchOlder)}
                >
                  {ui("ui.Search older messages")}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* Main scrollable timeline */}
      <div ref={scrollRef} className="opk-conv-scroll" onScroll={handleScroll}>
        {loading ? (
          <div className="opk-conv-empty">
            <RefreshCw size={20} className="opk-spin" />
            <p className="opk-conv-empty-sub">{ui("ui.Loading conversation…")}</p>
          </div>
        ) : error ? (
          <div className="opk-conv-empty">
            <div className="opk-conv-empty-icon">
              <AlertCircle size={20} />
            </div>
            <p className="opk-conv-empty-title">{ui("ui.Could not load")}</p>
            <p className="opk-conv-empty-sub">{error}</p>
            <button
              type="button"
              className="opk-conv-btn is-primary"
              onClick={() => void loadView({ background: false })}
            >
              {ui("ui.Retry")}
            </button>
          </div>
        ) : mode === 'dm' ? (
          renderDmHistory()
        ) : mode === 'verse' ? (
          renderVerseHistory()
        ) : (
          renderCommunityHistory()
        )}
      </div>

      {/* Floating jump to latest pill when scrolled up */}
      {(scrolledUp || beforeCursor > 0) && !loading && (
        <button
          type="button"
          className={`opk-jump-latest ${showComposer ? '' : 'is-readonly'}`}
          onClick={() => {
            if (beforeCursor > 0) {
              setBeforeCursor(0);
              shouldSnapBottomRef.current = true;
              void loadView({ background: false, loadOlderBefore: 0 });
            } else {
              scrollToBottom('smooth');
            }
          }}
        >
          <ArrowDown size={13} /> {ui("ui.Jump to latest")}
        </button>
      )}

      {/* Bottom Composer (strictly omitted for read-only Updates & non-writable views) */}
      {showComposer && (
        <div className="opk-composer-wrap">
          {sendError && (
            <div className="opk-conv-banner is-error">
              <AlertCircle size={14} />
              <span className="opk-conv-banner-text">{sendError}</span>
              <button
                type="button"
                className="opk-conv-icon-btn"
                aria-label={ui("ui.Dismiss error")}
                onClick={() => setSendError(null)}
              >
                <X size={13} />
              </button>
            </div>
          )}

          {replyTo && mode !== 'verse' && (
            <div className="opk-composer-ctx">
              <Reply size={13} />
              <span className="opk-composer-ctx-text">
                {ui("ui.Replying to")} <strong>{replyTo.author}</strong>: {replyTo.preview}
              </span>
              <button
                type="button"
                className="opk-conv-icon-btn"
                title={ui("ui.Cancel reply")}
                aria-label={ui("ui.Cancel reply")}
                onClick={() => {
                  setReplyTo(null);
                  nonceRef.current = null;
                }}
              >
                <X size={13} />
              </button>
            </div>
          )}

          {attachment && mode !== 'verse' && (
            <div className="opk-composer-ctx">
              {IMAGE_FILENAME_RE.test(attachment.name) ? (
                <ImageIcon size={13} />
              ) : (
                <FileText size={13} />
              )}
              <span className="opk-composer-ctx-text">
                {attachment.name} · {formatFileSize(attachment.size)}
              </span>
              <button
                type="button"
                className="opk-conv-icon-btn"
                title={ui("ui.Remove attachment")}
                aria-label={ui("ui.Remove attachment")}
                onClick={() => {
                  setAttachment(null);
                  nonceRef.current = null;
                }}
              >
                <X size={13} />
              </button>
            </div>
          )}

          <div className="opk-composer-box">
            {mode !== 'verse' && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="opk-file-hidden"
                  accept=".png,.jpg,.jpeg,.txt,.log"
                  onChange={(e) => void handlePickFile(e)}
                />
                <button
                  type="button"
                  className="opk-conv-icon-btn"
                  title={ui("ui.Attach PNG, JPEG, TXT or LOG (up to 1 MiB)")}
                  aria-label={ui("ui.Attach file")}
                  disabled={sending}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip size={15} />
                </button>
              </>
            )}

            <textarea
              ref={composerRef}
              rows={1}
              className="opk-composer-input"
              value={draft}
              disabled={sending}
              placeholder={composerPlaceholder}
              onChange={(e) => {
                setDraft(e.target.value);
                nonceRef.current = null;
                if (sendError) setSendError(null);
              }}
              onKeyDown={handleComposerKeyDown}
            />

            <button
              type="button"
              className="opk-conv-btn is-primary"
              disabled={!canSubmit}
              onClick={() => void handleSend()}
              aria-label={ui("ui.Send")}
            >
              <Send size={13} />
              <span>{sending ? ui("ui.Sending…") : mode === 'verse' ? (verseThread ? ui("ui.Reply") : ui("ui.Post")) : ui("ui.Send")}</span>
            </button>
          </div>

          <div className="opk-composer-foot">
            {mode === 'verse' ? (
              <>
                <button
                  type="button"
                  className={`opk-conv-pill-btn ${verseSpoiler ? 'is-active' : ''}`}
                  onClick={() => setVerseSpoiler((v) => !v)}
                >
                  {verseSpoiler ? <EyeOff size={12} /> : <Eye size={12} />}
                  {ui("ui.Spoiler")}
                </button>
                <span>{ui("ui.Public on OpenVerse")}<span className="opk-key-hint"> {ui("ui.· Enter to send")}</span></span>
              </>
            ) : (
              <span>{ui("ui.Enter to send · Shift+Enter for newline")}</span>
            )}
            <div className="opk-conv-bar-spacer" />
            <span className={`opk-composer-counter ${overLimit ? 'is-over' : ''}`}>
              {runeCount} / {maxChars}
            </span>
          </div>
        </div>
      )}

      {/* Read-only Profile Card Overlay (never displays raw account IDs) */}
      {profileModal && (
        <div
          className="opk-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={ui("ui.Member profile")}
          onClick={() => setProfileModal(null)}
        >
          <div className="opk-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="opk-modal-head">
              <div
                className={`opk-profile-avatar ${avatarToneClass(profileModal.title)}`}
              >
                {(() => {
                  const avatarSrc =
                    profileModal.profile?.avatarUrl ?? profileModal.fallbackAvatarUrl;
                  return avatarSrc ? (
                    <img src={avatarSrc} alt={profileModal.title} className="opk-avatar-img" />
                  ) : (
                    avatarInitial(profileModal.title)
                  );
                })()}
              </div>
              <div className="opk-msg-main">
                <h3 className="opk-modal-title">{profileModal.title}</h3>
                <span className="opk-msg-time">{profileModal.contextLabel}</span>
              </div>
              <button
                type="button"
                className="opk-conv-icon-btn"
                aria-label={ui("ui.Close profile")}
                onClick={() => setProfileModal(null)}
              >
                <X size={15} />
              </button>
            </div>

            {profileModal.loading ? (
              <div className="opk-msg-time">{ui("ui.Loading profile…")}</div>
            ) : profileModal.profile?.failed ? (
              <div className="opk-msg-time">{ui("ui.Profile details unavailable.")}</div>
            ) : (
              <>
                <div className="opk-msg-time">
                  {profileModal.profile?.relationship === 'friends'
                    ? ui("ui.Friends")
                    : profileModal.profile?.relationship === 'self'
                      ? 'Signed-in account'
                      : profileModal.profile?.relationship === 'official'
                        ? ui("ui.Official OpenPak account")
                        : profileModal.profile?.relationship === 'incoming'
                          ? ui("ui.Incoming friend request")
                          : profileModal.profile?.relationship === 'outgoing'
                            ? ui("ui.Friend request pending")
                            : ui("ui.Gameplay history is private.")}
                </div>

                {profileModal.profile?.relationship === 'friends' &&
                  profileModal.profile.recent.length > 0 && (
                    <div className="opk-profile-recent">
                      <strong className="opk-msg-time">{ui("ui.Recently played")}</strong>
                      {profileModal.profile.recent.map((g, idx) => (
                        <div key={`${g.game}-${idx}`} className="opk-profile-recent-row">
                          <span>{g.game}</span>
                          <span className="opk-msg-time">
                            {formatDurationMinutes(g.minutes)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
              </>
            )}
          </div>
        </div>
      )}

      {/* OpenVerse Report Modal */}
      {reportModal && (
        <div
          className="opk-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={ui("ui.Report OpenVerse post")}
          onClick={() => !reportBusy && setReportModal(null)}
        >
          <div className="opk-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="opk-modal-head">
              <h3 className="opk-modal-title">
                {reportModal.isReply ? ui("ui.Report this reply") : ui("ui.Report this post")}
              </h3>
              <button
                type="button"
                className="opk-conv-icon-btn"
                aria-label={ui("ui.Close")}
                disabled={reportBusy}
                onClick={() => setReportModal(null)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="opk-msg-time">
              {ui("ui.OpenVerse moderators review reports privately. Your note is never shown publicly.")}
            </div>

            <select
              className="opk-select"
              value={reportReason}
              disabled={reportBusy}
              onChange={(e) => setReportReason(Number(e.target.value))}
            >
              {VERSE_REPORT_REASONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>

            <textarea
              className="opk-textarea"
              rows={3}
              maxLength={280}
              disabled={reportBusy}
              placeholder={ui("ui.Optional details (up to 280 characters)")}
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
            />

            {reportError && <div className="opk-conv-banner is-error">{reportError}</div>}

            <div className="opk-modal-actions">
              <button
                type="button"
                className="opk-conv-btn"
                disabled={reportBusy}
                onClick={() => setReportModal(null)}
              >
                {ui("ui.Cancel")}
              </button>
              <button
                type="button"
                className="opk-conv-btn is-primary"
                disabled={reportBusy}
                onClick={() => void submitVerseReport()}
              >
                {reportBusy ? ui("ui.Sending…") : ui("ui.Send report")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
