import { useInterfaceText } from '../i18n/interfaceText';
import { embeddedStaff } from '../state/staffHandoff';
import { canSpeakAsPakka } from '../state/staffDrafts';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Flag,
  Flame,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { CommunityPost, VerseFeed, VersePost } from '../api/types';
import { isPakkaAuthor, PakkaBadge, UserAvatar } from '../components/BrandIcons';
import { useContextMenu } from '../components/ContextMenu';
import { FormattedText } from '../components/RichMessage';
import { useAutoResizeTextarea } from '../hooks/useAutoResizeTextarea';
import { platformBridge } from '../platform/bridge';
import { useApp } from '../state/AppContext';
import { formatHelpChannelLabel, isHelpChannel } from '../utils/channels';
import { IonFilterSelect, IonSearchField, SectionTabs } from '../components/IonUI';
import './gaming.css';

const SUGGESTION_TAGS = ['Feature', 'UI / UX', 'Game', 'Emulator', 'Network'] as const;
const HELP_TAGS = ['Setup', 'Switch', 'Wii U / 3DS', 'Emulator', 'Account', 'Other'] as const;

interface SuggestionTopic {
  id: string;
  rawId: number | string;
  tag: string | null;
  title: string;
  body: string;
  author: string;
  authorId: string;
  avatarUrl: string | null;
  official: boolean;
  pinned?: boolean;
  created: string;
  votes: number;
  voted: boolean;
  replyCount: number;
  canDelete: boolean;
}

interface SuggestionReply {
  id: string;
  author: string;
  authorId: string;
  avatarUrl: string | null;
  official: boolean;
  body: string;
  created: string;
}

const VERSE_ORIGIN = 'https://verse.openpak.org';

function makeNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sug-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseTopicText(raw: string): { tag: string | null; title: string; body: string } {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return { tag: null, title: 'Untitled suggestion', body: '' };
  const lines = cleaned.split(/\r?\n/);
  const firstLine = lines[0].trim();
  let title = firstLine
    .replace(/^#{1,3}\s+/, '')
    .replace(/^\*\*(.+)\*\*$/, '$1')
    .trim();
  let tag: string | null = null;
  const tagMatch = title.match(/^\[([A-Za-z0-9 /_-]{2,20})\]\s*(.+)$/);
  if (tagMatch) {
    tag = tagMatch[1].trim();
    title = tagMatch[2].trim();
  }
  const rest = lines.slice(1).join('\n').trim();
  return {
    tag,
    title: title || 'Untitled suggestion',
    body: rest,
  };
}

function formatTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function resolveVerseAvatar(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\s\\]/.test(trimmed) || trimmed.startsWith('//')) return null;
  if (/^\/(cdn|avatars|static)\//.test(trimmed)) return `${VERSE_ORIGIN}${trimmed}`;
  if (trimmed.startsWith('/media/')) return `https://openpak.org${trimmed}`;
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin === VERSE_ORIGIN || parsed.origin === 'https://openpak.org') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function SuggestionsForumView({
  mode = 'suggestions',
  initialChannel,
  initialPostId,
}: {
  mode?: 'suggestions' | 'help';
  initialChannel?: string;
  initialPostId?: number;
} = {}) {
  const ui = useInterfaceText();
  const isHelp = mode === 'help';
  const tagsList: readonly string[] = isHelp ? HELP_TAGS : SUGGESTION_TAGS;

  const {
    client,
    roles,
    account,
    channels,
    members,
    setProfilePopover,
    subscribeLive,
    refreshCommunity,
    clearChannelUnread,
    t,
  } = useApp();

  const helpChannels = useMemo(
    () =>
      channels
        .filter((c) => isHelpChannel(c.name, c.category))
        .sort((a, b) => {
          if (a.name.toLowerCase() === 'help') return -1;
          if (b.name.toLowerCase() === 'help') return 1;
          return a.name.localeCompare(b.name);
        }),
    [channels],
  );

  const [selectedHelpChannel, setSelectedHelpChannel] = useState<string>(
    () => initialChannel || 'help',
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());
  const contextMenu = useContextMenu();

  const copyForumText = useCallback((key: string, text: string) => {
    if (!text) return;
    void platformBridge.copyText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1500);
  }, []);

  useEffect(() => {
    if (!isHelp) return;
    if (initialChannel && isHelpChannel(initialChannel)) {
      setSelectedHelpChannel(initialChannel);
    } else if (helpChannels.length > 0 && !helpChannels.some((c) => c.name === selectedHelpChannel)) {
      setSelectedHelpChannel(helpChannels[0].name);
    }
  }, [helpChannels, initialChannel, isHelp, selectedHelpChannel]);

  const activeChannel = isHelp ? selectedHelpChannel : 'suggestions';

  const channelMeta = useMemo(
    () => channels.find((c) => c.name === activeChannel),
    [activeChannel, channels],
  );
  const channelMetaRef = useRef(channelMeta);
  channelMetaRef.current = channelMeta;
  const isVerse = Boolean(channelMeta?.verse_url && channelMeta.history !== false);

  const handleReportEntry = useCallback(
    async (id: string, rawId?: number | string) => {
      if (reportedIds.has(id)) return;
      try {
        if (isVerse) {
          await client.verse({
            channel: activeChannel,
            action: 'report',
            post: id,
            reason: 11,
            body: '',
          });
        } else {
          await client.community({
            action: 'report',
            channel: activeChannel,
            post: Number(rawId ?? id),
          });
        }
        setReportedIds((prev) => new Set(prev).add(id));
      } catch (err: any) {
        setError(err?.message || 'Could not submit report.');
      }
    },
    [activeChannel, client, isVerse, reportedIds],
  );

  const { memberMap, memberByHandle } = useMemo(() => {
    const byId = new Map<string, { handle: string; avatar_url?: string }>();
    const byHandle = new Map<string, { account_id: string; avatar_url?: string }>();
    for (const m of members) {
      byId.set(m.account_id, { handle: m.handle, avatar_url: m.avatar_url });
      if (m.handle) {
        byHandle.set(m.handle.replace(/^@+/, '').toLowerCase(), {
          account_id: m.account_id,
          avatar_url: m.avatar_url,
        });
      }
    }
    return { memberMap: byId, memberByHandle: byHandle };
  }, [members]);

  // Feed state
  const [sort, setSort] = useState<'newest' | 'votes'>('newest');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [chatPosts, setChatPosts] = useState<CommunityPost[]>([]);
  const [verseFeed, setVerseFeed] = useState<VerseFeed | null>(null);
  const [verseThreadPosts, setVerseThreadPosts] = useState<VersePost[] | null>(null);
  const [activeTopicId, setActiveTopicId] = useState<string | null>(() =>
    initialPostId && initialPostId > 0 ? String(initialPostId) : null,
  );

  useEffect(() => {
    if (initialPostId && initialPostId > 0) {
      setActiveTopicId(String(initialPostId));
    }
  }, [initialPostId]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New topic modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTag, setNewTag] = useState<string>(isHelp ? HELP_TAGS[0] : SUGGESTION_TAGS[0]);
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Reply state
  const [replyDraft, setReplyDraft] = useState('');
  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  useAutoResizeTextarea(replyTextareaRef, replyDraft, { minHeight: 44, maxHeight: 110 });
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [votingId, setVotingId] = useState<string | null>(null);

  const reqSeqRef = useRef(0);

  const loadBoard = useCallback(
    async (background = false) => {
      const seq = ++reqSeqRef.current;
      if (background) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        if (isVerse) {
          const data = await client.verse({
            channel: activeChannel,
            action: sort === 'votes' ? 'popular' : 'fresh',
            page: 1,
          });
          if (seq !== reqSeqRef.current) return;
          setVerseFeed(data);
          if (!background) {
            const cur = channelMetaRef.current;
            if (cur?.unread || (cur?.unread_count ?? 0) > 0) {
              clearChannelUnread(activeChannel);
              void refreshCommunity();
            }
          }
        } else {
          const snap = await client.community({ action: 'list', channel: activeChannel });
          if (seq !== reqSeqRef.current) return;
          setChatPosts(snap.posts ?? []);
          const ch = snap.channels?.find((c) => c.name === activeChannel);
          if (ch?.unread || (ch?.unread_count ?? 0) > 0) {
            const maxId = (snap.posts ?? []).reduce((m, p) => Math.max(m, p.id), 0);
            clearChannelUnread(activeChannel);
            client
              .community({ action: 'read', channel: activeChannel, post: maxId })
              .then(() => refreshCommunity())
              .catch(() => {});
          }
        }
      } catch (err: any) {
        if (seq === reqSeqRef.current) {
          setError(err?.message || (isHelp ? 'Could not load help topics.' : 'Could not load suggestions.'));
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeChannel, clearChannelUnread, client, isHelp, isVerse, refreshCommunity, sort],
  );

  const loadVerseThread = useCallback(
    async (topicId: string) => {
      if (!isVerse) return;
      try {
        const data = await client.verse({
          channel: activeChannel,
          action: 'thread',
          post: topicId,
          page: 1,
        });
        setVerseThreadPosts(data.posts ?? []);
      } catch (err: any) {
        setReplyError(err?.message || 'Could not load discussion thread.');
      }
    },
    [activeChannel, client, isVerse],
  );

  useEffect(() => {
    void loadBoard(false);
  }, [loadBoard]);

  useEffect(() => {
    if (isVerse && activeTopicId) {
      setVerseThreadPosts(null);
      void loadVerseThread(activeTopicId);
    }
  }, [activeTopicId, isVerse, loadVerseThread]);

  useEffect(() => {
    return subscribeLive((ev) => {
      if (ev.kind === 'channel' || ev.kind === 'verse') {
        void loadBoard(true);
        if (isVerse && activeTopicId) void loadVerseThread(activeTopicId);
      }
    });
  }, [activeTopicId, isVerse, loadBoard, loadVerseThread, subscribeLive]);

  const canWrite = isVerse
    ? verseFeed?.writable !== false
    : channelMeta?.write !== false;

  const resolveAuthorAvatar = useCallback(
    (rawAvatar: string | null | undefined, handleOrId: string): string | null => {
      const direct = resolveVerseAvatar(rawAvatar);
      if (direct) return direct;
      const clean = handleOrId.replace(/^@+/, '').toLowerCase();
      const byId = memberMap.get(handleOrId);
      if (byId?.avatar_url) return client.mediaUrl(byId.avatar_url);
      const byH = memberByHandle.get(clean);
      if (byH?.avatar_url) return client.mediaUrl(byH.avatar_url);
      if (
        account &&
        (account.account_id === handleOrId ||
          (account.handle && account.handle.replace(/^@+/, '').toLowerCase() === clean))
      ) {
        return client.mediaUrl(account.avatar_url);
      }
      return null;
    },
    [account, client, memberByHandle, memberMap],
  );

  // Build normalized topics & reply maps
  const { topics, chatRepliesByRoot } = useMemo(() => {
    if (isVerse) {
      const list: SuggestionTopic[] = (verseFeed?.posts ?? []).map((p) => {
        const parsed = parseTopicText(p.body || '');
        const cleanAuthor = String(p.author || '').replace(/^@+/, '');
        return {
          id: String(p.id),
          rawId: p.id,
          tag: parsed.tag,
          title: parsed.title,
          body: parsed.body,
          author: p.official ? cleanAuthor || 'Pakka' : `@${cleanAuthor || 'member'}`,
          authorId: memberByHandle.get(cleanAuthor.toLowerCase())?.account_id ?? cleanAuthor,
          avatarUrl: resolveAuthorAvatar(p.avatar, cleanAuthor),
          official: Boolean(p.official),
          created: p.created || '',
          votes: Number(p.yeahs ?? 0),
          voted: Boolean(p.yeahed),
          replyCount: Number(p.replies ?? 0),
          canDelete: Boolean(p.canDelete),
        };
      });
      return { topics: list, chatRepliesByRoot: new Map<string, SuggestionReply[]>() };
    }

    const byId = new Map<number, CommunityPost>();
    for (const p of chatPosts) byId.set(p.id, p);

    const repliesMap = new Map<string, SuggestionReply[]>();
    const roots: CommunityPost[] = [];

    for (const p of chatPosts) {
      if (p.removed) continue;
      const replyRef = Number(p.reply_to ?? (p as any).reply ?? 0);
      if (replyRef > 0 && byId.has(replyRef)) {
        // Walk up to root topic if reply targets another reply
        let rootId = replyRef;
        let guard = 0;
        while (guard++ < 8) {
          const parent = byId.get(rootId);
          const parentRef = Number(parent?.reply_to ?? (parent as any)?.reply ?? 0);
          if (parentRef > 0 && byId.has(parentRef)) rootId = parentRef;
          else break;
        }
        const m = memberMap.get(p.author);
        const handle = p.handle || m?.handle || '';
        const isOfficial = isPakkaAuthor(p.author, handle, p.official);
        const list = repliesMap.get(String(rootId)) ?? [];
        list.push({
          id: String(p.id),
          author: isOfficial ? 'Pakka' : handle ? `@${handle.replace(/^@+/, '')}` : 'Community member',
          authorId: p.author,
          avatarUrl: resolveAuthorAvatar(p.avatar_url || m?.avatar_url, handle || p.author),
          official: isOfficial,
          body: p.body,
          created: p.created || p.at || '',
        });
        repliesMap.set(String(rootId), list);
      } else {
        roots.push(p);
      }
    }

    const list: SuggestionTopic[] = roots.map((p) => {
      const parsed = parseTopicText(p.body || '');
      const m = memberMap.get(p.author);
      const handle = p.handle || m?.handle || '';
      const isOfficial = isPakkaAuthor(p.author, handle, p.official);
      const replyList = repliesMap.get(String(p.id)) ?? [];
      return {
        id: String(p.id),
        rawId: p.id,
        tag: parsed.tag,
        title: parsed.title,
        body: parsed.body,
        author: isOfficial ? 'Pakka' : handle ? `@${handle.replace(/^@+/, '')}` : 'Community member',
        authorId: p.author,
        avatarUrl: resolveAuthorAvatar(p.avatar_url || m?.avatar_url, handle || p.author),
        official: isOfficial,
        pinned: Boolean(p.pinned),
        created: p.created || p.at || '',
        votes: Number(p.likes ?? 0),
        voted: Boolean(p.liked),
        replyCount: replyList.length,
        canDelete: Boolean(account && (p.author === account.account_id || (embeddedStaff() && channelMeta?.manage))),
      };
    });

    return { topics: list, chatRepliesByRoot: repliesMap };
  }, [account, channelMeta?.manage, chatPosts, isVerse, memberByHandle, memberMap, resolveAuthorAvatar, verseFeed?.posts]);

  const visibleTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = topics.filter((t) => {
      if (tagFilter !== 'all' && (t.tag || '').toLowerCase() !== tagFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        t.author.toLowerCase().includes(q) ||
        (t.tag || '').toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sort === 'votes' && b.votes !== a.votes) return b.votes - a.votes;
      if (sort === 'newest' && Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      const ta = new Date(a.created || 0).getTime();
      const tb = new Date(b.created || 0).getTime();
      return tb - ta;
    });
  }, [query, sort, tagFilter, topics]);

  const activeTopic = useMemo(
    () => (activeTopicId ? topics.find((t) => t.id === activeTopicId) ?? null : null),
    [activeTopicId, topics],
  );

  const activeReplies = useMemo<SuggestionReply[]>(() => {
    if (!activeTopicId) return [];
    if (isVerse) {
      return (verseThreadPosts ?? [])
        .filter((p) => String(p.id) !== activeTopicId)
        .map((p) => {
          const clean = String(p.author || '').replace(/^@+/, '');
          return {
            id: String(p.id),
            author: p.official ? clean || 'Pakka' : `@${clean || 'member'}`,
            authorId: clean,
            avatarUrl: resolveVerseAvatar(p.avatar),
            official: Boolean(p.official),
            body: p.body || '',
            created: p.created || '',
          };
        });
    }
    return chatRepliesByRoot.get(activeTopicId) ?? [];
  }, [activeTopicId, chatRepliesByRoot, isVerse, verseThreadPosts]);

  const handleToggleVote = async (topic: SuggestionTopic) => {
    if (votingId) return;
    setVotingId(topic.id);
    try {
      if (isVerse) {
        await client.verse({
          channel: activeChannel,
          action: topic.voted ? 'unyeah' : 'yeah',
          post: topic.id,
        });
      } else {
        await client.community({
          action: topic.voted ? 'unlike' : 'like',
          channel: activeChannel,
          post: Number(topic.rawId),
        });
      }
      await loadBoard(true);
    } catch {
      // ignore transient vote failure
    } finally {
      setVotingId(null);
    }
  };

  const staffSender = !isVerse && canWrite && canSpeakAsPakka(roles);
  const draftTarget = useRef('');
  draftTarget.current = activeChannel + ':' + activeTopicId;
  const [generating, setGenerating] = useState(false);
  const draftMenu = (post: number) => !staffSender ? [] : [{
    id: 'forum-draft', label: 'Draft reply with Pakka',
    disabled: generating || replying || Boolean(replyDraft),
    onSelect: async () => {
      const selected = draftTarget.current;
      setGenerating(true);
      try {
        const { result } = await client.draftChannelReply(activeChannel, post);
        if (draftTarget.current === selected) setReplyDraft((text) => text || result);
      } catch {
        if (draftTarget.current === selected) setReplyError('Could not draft a reply. Please try again.');
      } finally {
        setGenerating(false);
      }
    },
  }];

  const handleCreateSuggestion = async (asPakka = false) => {
    const title = newTitle.trim();
    const details = newBody.trim();
    if (!title || creating) return;

    const heading = newTag ? `[${newTag}] ${title}` : title;
    const combined = details ? `**${heading}**\n\n${details}` : `**${heading}**`;
    const maxLen = isVerse ? 280 : 1000;
    if (Array.from(combined).length > maxLen) {
      setCreateError(`${isHelp ? 'Post' : 'Suggestion'} must be ${maxLen} characters or shorter.`);
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      if (isVerse) {
        await client.verse({
          channel: activeChannel,
          action: 'post',
          body: combined,
          spoiler: false,
        });
      } else {
        await client.community({
          action: 'send',
          ...(asPakka && staffSender ? { as_pakka: true } : {}),
          channel: activeChannel,
          body: combined,
          nonce: makeNonce(),
        });
      }
      setNewTitle('');
      setNewBody('');
      setCreateOpen(false);
      await loadBoard(false);
    } catch (err: any) {
      setCreateError(err?.message || (isHelp ? 'Could not post question.' : 'Could not post suggestion.'));
    } finally {
      setCreating(false);
    }
  };

  const handleSendReply = async (asPakka = false) => {
    if (!activeTopic || !replyDraft.trim() || replying) return;
    setReplying(true);
    setReplyError(null);
    try {
      if (isVerse) {
        await client.verse({
          channel: activeChannel,
          action: 'reply',
          post: activeTopic.id,
          body: replyDraft.trim(),
          spoiler: false,
        });
        setReplyDraft('');
        await Promise.all([loadVerseThread(activeTopic.id), loadBoard(true)]);
      } else {
        await client.community({
          action: 'send',
          ...(asPakka && staffSender ? { as_pakka: true } : {}),
          channel: activeChannel,
          body: replyDraft.trim(),
          post: Number(activeTopic.rawId),
          nonce: makeNonce(),
        });
        setReplyDraft('');
        await loadBoard(true);
      }
    } catch (err: any) {
      setReplyError(err?.message || 'Could not post reply.');
    } finally {
      setReplying(false);
    }
  };

  const handleDeleteTopic = async (topic: SuggestionTopic) => {
    try {
      if (isVerse) {
        await client.verse({
          channel: activeChannel,
          action: 'delete',
          post: topic.id,
        });
      } else {
        await client.community({
          action: 'remove',
          channel: activeChannel,
          post: Number(topic.rawId),
        });
      }
      if (activeTopicId === topic.id) setActiveTopicId(null);
      await loadBoard(true);
    } catch (err: any) {
      setError(err?.message || (isHelp ? 'Could not delete help topic.' : 'Could not delete suggestion.'));
    }
  };

  const handleReplyKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendReply();
    }
  };

  // Topic Thread Detail View
  if (activeTopic) {
    return (
      <section className="gm-view" aria-label={isHelp ? ui("ui.Help discussion") : ui("ui.Suggestion discussion")}>
        <div className="gm-toolbar">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => {
              setActiveTopicId(null);
              setReplyDraft('');
              setReplyError(null);
            }}
          >
            <ArrowLeft size={13} /> {isHelp ? ui("ui.Back to help forum") : ui("ui.Back to suggestions")}
          </button>

          <div className="gm-toolbar-spacer" />

          <button
            type="button"
            className={`gm-vote-btn ${activeTopic.voted ? 'is-works-active' : ''}`}
            disabled={votingId === activeTopic.id}
            onClick={() => void handleToggleVote(activeTopic)}
          >
            <ArrowUp size={13} />
            {ui("ui.Upvote ·")} {activeTopic.votes}
          </button>

          {activeTopic.canDelete && (
            <button
              type="button"
              className="icon-btn"
              title={ui("ui.Delete suggestion")}
              aria-label={ui("ui.Delete suggestion")}
              onClick={() => void handleDeleteTopic(activeTopic)}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>

        <div className="gm-scroll">
          <div className="gm-inner">
            <article
              className="gm-forum-hero"
              onContextMenu={(e) => {
                const fullText = activeTopic.body
                  ? `${activeTopic.title}\n\n${activeTopic.body}`
                  : activeTopic.title;
                const canReportTopic =
                  !activeTopic.official &&
                  Boolean(activeTopic.authorId) &&
                  activeTopic.authorId !== account?.account_id &&
                  !reportedIds.has(activeTopic.id);
                contextMenu.open(e, [
                  {
                    id: 'forum-copy-topic',
                    label: 'Copy text',
                    icon: <Copy size={14} />,
                    onSelect: () => copyForumText(`topic:${activeTopic.id}`, fullText),
                  },
                  ...draftMenu(Number(activeTopic.rawId)),
                  ...(canReportTopic
                    ? [
                        {
                          id: 'forum-report-topic',
                          label: 'Report post',
                          icon: <Flag size={14} />,
                          danger: true,
                          onSelect: () => void handleReportEntry(activeTopic.id, activeTopic.rawId),
                        },
                      ]
                    : []),
                ]);
              }}
            >
              <div className="gm-verse-post-head">
                <button
                  type="button"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 0, padding: 0, color: 'inherit', cursor: 'pointer' }}
                  aria-label={`View profile for ${activeTopic.author}`}
                  onClick={() => {
                    if (!activeTopic.authorId) return;
                    setProfilePopover({
                      accountId: activeTopic.authorId,
                      fallbackHandle: activeTopic.author,
                      fallbackAvatarUrl: activeTopic.avatarUrl,
                    });
                  }}
                >
                  <UserAvatar
                    label={activeTopic.author}
                    url={activeTopic.avatarUrl}
                    size={24}
                    isPakka={activeTopic.official}
                  />
                  <strong style={{ fontSize: 13 }}>{activeTopic.author}</strong>
                </button>
                {activeTopic.official && <PakkaBadge />}
                {activeTopic.created && (
                  <span className="gm-verse-time">{formatTime(activeTopic.created)}</span>
                )}
                <span style={{ flex: 1 }} />
                {!activeTopic.official && activeTopic.authorId && activeTopic.authorId !== account?.account_id && (
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 26, height: 26 }}
                    disabled={reportedIds.has(activeTopic.id)}
                    title={reportedIds.has(activeTopic.id) ? ui("ui.Reported") : ui("ui.Report post")}
                    aria-label={reportedIds.has(activeTopic.id) ? ui("ui.Reported") : ui("ui.Report post")}
                    onClick={() => void handleReportEntry(activeTopic.id, activeTopic.rawId)}
                  >
                    <Flag size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26, color: copiedKey === `topic:${activeTopic.id}` ? 'var(--teal)' : undefined }}
                  title={copiedKey === `topic:${activeTopic.id}` ? ui("ui.Copied") : ui("ui.Copy text")}
                  aria-label={copiedKey === `topic:${activeTopic.id}` ? ui("ui.Copied") : ui("ui.Copy text")}
                  onClick={() => {
                    const fullText = activeTopic.body
                      ? `${activeTopic.title}\n\n${activeTopic.body}`
                      : activeTopic.title;
                    copyForumText(`topic:${activeTopic.id}`, fullText);
                  }}
                >
                  {copiedKey === `topic:${activeTopic.id}` ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
              <h2 className="gm-forum-hero-title">{activeTopic.title}</h2>
              {activeTopic.body && (
                <div className="gm-verse-body">
                  <FormattedText text={activeTopic.body} />
                </div>
              )}
            </article>

            <div className="gm-section-head">
              <span>{ui("ui.Discussion (")}{activeReplies.length})</span>
            </div>

            {activeReplies.length === 0 ? (
              <div className="empty-state" style={{ minHeight: 140 }}>
                <MessageSquare size={20} />
                <strong>{ui("ui.No replies yet")}</strong>
                <p>{ui("ui.Share feedback or build on this idea below.")}</p>
              </div>
            ) : (
              <div className="gm-verse-feed">
                {activeReplies.map((r) => {
                  const rKey = `reply:${r.id}`;
                  const isCopied = copiedKey === rKey;
                  const isReported = reportedIds.has(r.id);
                  const canReportReply = !r.official && Boolean(r.authorId) && r.authorId !== account?.account_id;
                  return (
                    <article
                      key={r.id}
                      className="gm-verse-post"
                      onContextMenu={(e) => {
                        contextMenu.open(e, [
                          ...draftMenu(Number(r.id)),
                          ...(r.body
                            ? [
                                {
                                  id: 'forum-copy-reply',
                                  label: 'Copy text',
                                  icon: <Copy size={14} />,
                                  onSelect: () => copyForumText(rKey, r.body),
                                },
                              ]
                            : []),
                          ...(canReportReply && !isReported
                            ? [
                                {
                                  id: 'forum-report-reply',
                                  label: 'Report reply',
                                  icon: <Flag size={14} />,
                                  danger: true,
                                  onSelect: () => void handleReportEntry(r.id),
                                },
                              ]
                            : []),
                        ]);
                      }}
                    >
                      <button
                        type="button"
                        style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', alignSelf: 'flex-start' }}
                        aria-label={`View profile for ${r.author}`}
                        onClick={() => {
                          if (!r.authorId) return;
                          setProfilePopover({
                            accountId: r.authorId,
                            fallbackHandle: r.author,
                            fallbackAvatarUrl: r.avatarUrl,
                          });
                        }}
                      >
                        <UserAvatar
                          label={r.author}
                          url={r.avatarUrl}
                          size={28}
                          isPakka={r.official}
                        />
                      </button>
                      <div className="gm-verse-post-main">
                        <div className="gm-verse-post-head">
                          <button
                            type="button"
                            style={{ background: 'none', border: 0, padding: 0, color: 'inherit', cursor: 'pointer', fontWeight: 600, fontSize: 13 }}
                            onClick={() => {
                              if (!r.authorId) return;
                              setProfilePopover({
                                accountId: r.authorId,
                                fallbackHandle: r.author,
                                fallbackAvatarUrl: r.avatarUrl,
                              });
                            }}
                          >
                            {r.author}
                          </button>
                          {r.official && <PakkaBadge />}
                          {r.created && <span className="gm-verse-time">{formatTime(r.created)}</span>}
                          <span style={{ flex: 1 }} />
                          {canReportReply && (
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 26, height: 26 }}
                              disabled={isReported}
                              title={isReported ? ui("ui.Reported") : ui("ui.Report reply")}
                              aria-label={isReported ? ui("ui.Reported") : ui("ui.Report reply")}
                              onClick={() => void handleReportEntry(r.id)}
                            >
                              <Flag size={13} />
                            </button>
                          )}
                          {r.body && (
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ width: 26, height: 26, color: isCopied ? 'var(--teal)' : undefined }}
                              title={isCopied ? ui("ui.Copied") : ui("ui.Copy text")}
                              aria-label={isCopied ? ui("ui.Copied") : ui("ui.Copy text")}
                              onClick={() => copyForumText(rKey, r.body)}
                            >
                              {isCopied ? <Check size={13} /> : <Copy size={13} />}
                            </button>
                          )}
                        </div>
                        <div className="gm-verse-body">
                          <FormattedText text={r.body} />
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {canWrite && (
          <div className="gm-composer">
            {replyError && (
              <div className="gm-banner is-error" role="alert">
                <AlertCircle size={14} />
                <span className="gm-banner-text">{replyError}</span>
              </div>
            )}
            <div className="gm-composer-box">
              <textarea
                ref={replyTextareaRef}
                rows={2}
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                onKeyDown={handleReplyKeyDown}
                placeholder={isHelp ? ui("ui.Reply with an answer or follow-up…") : ui("ui.Add a reply to this suggestion…")}
              />
              <div className="gm-composer-bar">
                <span style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>
                  {ui("ui.Enter to reply · Shift+Enter for newline")}
                </span>
                {generating && <span role="status">{ui("ui.Drafting…")}</span>}
                {staffSender && <button type="button" className="btn btn-sm" disabled={replying || !replyDraft.trim()}
                  onClick={() => void handleSendReply(true)}>{ui("ui.Send as Pakka")}</button>}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={replying || !replyDraft.trim()}
                  onClick={() => void handleSendReply()}
                >
                  <Send size={13} />
                  {replying ? ui("ui.Sending…") : staffSender ? ui("ui.Send") : ui("ui.Reply")}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // Forum Board View
  return (
    <section className="gm-view" aria-label={isHelp ? ui("ui.Help forum") : ui("ui.Suggestions forum")}>
      <div className="gm-toolbar">
        <SectionTabs
          ariaLabel={isHelp ? 'Sort help topics' : 'Sort suggestions'}
          value={sort}
          onChange={setSort}
          items={[
            { value: 'newest', label: t('forum.newest'), icon: <Clock size={13} /> },
            { value: 'votes', label: isHelp ? t('forum.mostHelpful') : t('forum.mostVoted'), icon: <Flame size={13} /> },
          ]}
        />

        {isHelp && helpChannels.length > 1 && (
          <IonFilterSelect
            ariaLabel="Help language"
            value={selectedHelpChannel}
            onChange={(next) => {
              setActiveTopicId(null);
              setSelectedHelpChannel(next);
            }}
            options={helpChannels.map((c) => ({
              value: c.name,
              label: formatHelpChannelLabel(c),
            }))}
          />
        )}

        <IonSearchField
          value={query}
          onChange={setQuery}
          placeholder={isHelp ? t('forum.searchHelp') : t('forum.searchSuggestions')}
          ariaLabel={isHelp ? 'Search help topics' : 'Search suggestions'}
        />

        <div className="gm-toolbar-spacer" />

        {canWrite && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setCreateError(null);
              setNewTag(tagsList[0]);
              setCreateOpen(true);
            }}
          >
            <Plus size={14} /> {isHelp ? t('forum.askForHelp') : t('forum.newSuggestion')}
          </button>
        )}

        <button
          type="button"
          className="icon-btn"
          title={isHelp ? ui("ui.Refresh help forum") : ui("ui.Refresh suggestions")}
          aria-label={isHelp ? ui("ui.Refresh help forum") : ui("ui.Refresh suggestions")}
          disabled={loading || refreshing}
          onClick={() => void loadBoard(true)}
        >
          <RefreshCw size={14} className={refreshing ? 'gm-spin' : ''} />
        </button>
      </div>

      <div className="gm-scroll">
        <div className="gm-inner gm-forum-inner">
          {topics.some((t) => Boolean(t.tag)) && (
            <div className="gm-forum-tags" role="group" aria-label={ui("ui.Filter by category")}>
              <button
                type="button"
                className={`chip ${tagFilter === 'all' ? 'is-active' : ''}`}
                onClick={() => setTagFilter('all')}
              >
                {ui("ui.All")}
              </button>
              {tagsList.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`chip ${tagFilter === tag ? 'is-active' : ''}`}
                  onClick={() => setTagFilter(tag)}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="gm-banner is-error" role="alert">
              <AlertCircle size={14} />
              <span className="gm-banner-text">{error}</span>
            </div>
          )}

          {loading && visibleTopics.length === 0 ? (
            <div className="empty-state">
              <RefreshCw size={20} className="gm-spin" />
              <strong>{isHelp ? ui("ui.Loading help topics…") : ui("ui.Loading suggestions…")}</strong>
            </div>
          ) : visibleTopics.length === 0 ? (
            <div className="empty-state" style={{ minHeight: 260 }}>
              {isHelp ? (
                <HelpCircle size={24} style={{ color: 'var(--teal)' }} />
              ) : (
                <Lightbulb size={24} style={{ color: 'var(--teal)' }} />
              )}
              <strong>
                {query || tagFilter !== 'all'
                  ? isHelp
                    ? ui("ui.No matching help topics")
                    : ui("ui.No matching suggestions")
                  : isHelp
                    ? t('forum.noHelpTopics')
                    : t('forum.noSuggestions')}
              </strong>
              <p>
                {query || tagFilter !== 'all'
                  ? ui("ui.Try clearing your filter or search term.")
                  : isHelp
                    ? t('forum.noHelpHint')
                    : t('forum.noSuggestionsHint')}
              </p>
              {canWrite && !query && tagFilter === 'all' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setCreateOpen(true)}
                >
                  <Plus size={14} /> {isHelp ? t('forum.askForHelp') : t('forum.newSuggestion')}
                </button>
              )}
            </div>
          ) : (
            <div className="gm-forum-list">
              {visibleTopics.map((topic) => (
                <article key={topic.id} className="gm-forum-card">
                  <button
                    type="button"
                    className="gm-forum-card-body"
                    onClick={() => setActiveTopicId(topic.id)}
                  >
                    <div className="gm-forum-card-head">
                      <span className="gm-forum-card-title">{topic.title}</span>
                      {topic.pinned && (
                        <span className="badge" title={ui("ui.Pinned guide")}>
                          <Pin size={10} />
                        </span>
                      )}
                      {topic.tag && <span className="badge">{topic.tag}</span>}
                    </div>
                    {topic.body && <p className="gm-forum-card-preview">{topic.body}</p>}
                    <div className="gm-forum-card-meta">
                      <span
                        className="gm-forum-author"
                        onClick={(e) => {
                          e.stopPropagation();
                          setProfilePopover({
                            accountId: topic.authorId,
                            fallbackHandle: topic.author.replace(/^@+/, ''),
                            fallbackAvatarUrl: topic.avatarUrl,
                          });
                        }}
                      >
                        <UserAvatar
                          label={topic.author}
                          url={topic.avatarUrl}
                          size={18}
                          isPakka={topic.official}
                        />
                        {topic.author}
                        {topic.official && <PakkaBadge />}
                      </span>
                      {topic.created && <span>· {formatTime(topic.created)}</span>}
                      <span className="gm-forum-replies">
                        <MessageSquare size={12} /> {topic.replyCount}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`gm-forum-vote${topic.voted ? ' is-voted' : ''}`}
                    disabled={votingId === topic.id}
                    onClick={() => void handleToggleVote(topic)}
                    aria-label={topic.voted ? `Remove upvote (${topic.votes})` : `Upvote (${topic.votes})`}
                  >
                    <ArrowUp size={13} />
                    <span>{topic.votes}</span>
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* New Suggestion Modal */}
      {createOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-suggestion-title"
          onClick={() => !creating && setCreateOpen(false)}
        >
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 id="new-suggestion-title">{isHelp ? ui("ui.Ask for help") : ui("ui.New suggestion")}</h3>
              <button
                type="button"
                className="icon-btn"
                aria-label={ui("ui.Close")}
                disabled={creating}
                onClick={() => setCreateOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                  {isHelp ? ui("ui.Topic") : ui("ui.Category")}
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {tagsList.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`chip ${newTag === tag ? 'is-active' : ''}`}
                      onClick={() => setNewTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{ui("ui.Title")}</span>
                <input
                  type="text"
                  className="input"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={isHelp ? ui("ui.Short summary of your issue or error code…") : 'Short, clear title for your idea…'}
                  autoFocus
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
                <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                  {ui("ui.Details (optional)")}
                </span>
                <textarea
                  className="textarea"
                  rows={4}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder={
                    isHelp
                      ? ui("ui.Include your console or emulator, game, and what you have already tried…")
                      : ui("ui.Explain the problem it solves or how it should work…")
                  }
                />
              </label>

              {createError && (
                <div className="gm-banner is-error" role="alert">
                  <AlertCircle size={14} />
                  <span className="gm-banner-text">{createError}</span>
                </div>
              )}
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn-sm"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
              >
                {ui("ui.Cancel")}
              </button>
              {staffSender && <button type="button" className="btn btn-sm" disabled={creating || !newTitle.trim()}
                onClick={() => void handleCreateSuggestion(true)}>{ui("ui.Send as Pakka")}</button>}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={creating || !newTitle.trim()}
                onClick={() => void handleCreateSuggestion()}
              >
                <Send size={13} /> {creating ? ui("ui.Posting…") : isHelp ? ui("ui.Post question") : ui("ui.Post suggestion")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
