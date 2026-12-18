import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  Gavel,
  Hash,
  Inbox,
  Lock,
  MessageSquare,
  Paperclip,
  Pin,
  RefreshCw,
  ScrollText,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  UserMinus,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type {
  CommunityAppeal,
  CommunityPost,
  NetworkStatusData,
  StaffLogEvent,
  StaffTicketDetail,
  StaffTicketSummary,
} from '../api/types';
import { PakkaBadge, UserAvatar } from '../components/BrandIcons';
import { FormattedText } from '../components/RichMessage';
import { TicketAttachmentPreview } from '../components/TicketAttachmentPreview';
import { platformBridge } from '../platform/bridge';
import './staff_voice.css';

export type StaffTool = 'staff-chat' | 'tickets' | 'alerts' | 'logs' | 'moderation' | 'roles';

const STAFF_TABS: Array<{ id: StaffTool; label: string }> = [
  { id: 'staff-chat', label: '#chat' },
  { id: 'tickets', label: 'Tickets' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'moderation', label: 'Moderation' },
  { id: 'logs', label: 'Activity logs' },
  { id: 'roles', label: 'Roles & permissions' },
];

const SLOW_MODE_OPTIONS = [
  { label: 'Off', seconds: 0 },
  { label: '5s', seconds: 5 },
  { label: '15s', seconds: 15 },
  { label: '30s', seconds: 30 },
  { label: '60s', seconds: 60 },
  { label: '300s', seconds: 300 },
];

function makeNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `opk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function formatTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function extractFirstUrl(text: string): string | null {
  const m = text.match(/(?:https?|t3code|t3-thread):\/\/[^\s)]+/);
  return m ? m[0] : null;
}

export function StaffView({ tool }: { tool: StaffTool }) {
  const { canManageTickets } = useApp();

  return (
    <div className="view-page">
      {tool === 'staff-chat' && <StaffChatTool />}
      {tool === 'tickets' && <StaffTicketsTool canManageTickets={canManageTickets} />}
      {tool === 'alerts' && <StaffAlertsTool />}
      {tool === 'moderation' && <StaffModerationTool focusChannel={null} />}
      {tool === 'logs' && <StaffLogsTool />}
      {tool === 'roles' && <StaffRolesTool />}
    </div>
  );
}

// ── 1. Staff Chat ─────────────────────────────────────────────────────────────

function StaffChatTool() {
  const { client, members, clearChannelUnread, refreshCommunity } = useApp();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const memberMap = useMemo(() => {
    const map = new Map<string, { handle: string; avatar_url?: string }>();
    for (const m of members) map.set(m.account_id, { handle: m.handle, avatar_url: m.avatar_url });
    return map;
  }, [members]);

  const loadPosts = useCallback(
    async (query = '') => {
      setLoading(true);
      setError(null);
      try {
        const snap = await client.community({
          action: 'list',
          channel: 'staff',
          ...(query.trim() ? { search: query.trim() } : {}),
        });
        setPosts(snap.posts ?? []);
        if (!query.trim()) {
          const staffCh = snap.channels?.find((c) => c.name === 'staff');
          if (staffCh?.unread || (staffCh?.unread_count ?? 0) > 0) {
            const maxId = (snap.posts ?? []).reduce((m, p) => Math.max(m, p.id), 0);
            clearChannelUnread('staff');
            void client
              .community({ action: 'read', channel: 'staff', post: maxId })
              .then(() => refreshCommunity())
              .catch(() => {});
          }
        }
      } catch (err: any) {
        setError(err?.message || 'Could not load #staff channel.');
      } finally {
        setLoading(false);
      }
    },
    [clearChannelUnread, client, refreshCommunity],
  );

  useEffect(() => {
    void loadPosts('');
  }, [loadPosts]);

  const visiblePosts = useMemo(() => {
    let list = posts;
    if (pinnedOnly) list = list.filter((p) => p.pinned);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((p) => p.body.toLowerCase().includes(q) || (p.handle || p.author).toLowerCase().includes(q));
    }
    return list;
  }, [pinnedOnly, posts, search]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const snap = await client.community({
        action: 'send',
        channel: 'staff',
        body,
        nonce: makeNonce(),
      });
      setPosts(snap.posts ?? []);
      setDraft('');
    } catch (err: any) {
      setError(err?.message || 'Could not send message to #staff.');
    } finally {
      setSending(false);
    }
  };

  const handleTogglePin = async (post: CommunityPost) => {
    setError(null);
    try {
      const snap = await client.community({
        action: post.pinned ? 'unpin' : 'pin',
        channel: 'staff',
        post: post.id,
      });
      setPosts(snap.posts ?? []);
    } catch (err: any) {
      setError(err?.message || 'Could not update pin state.');
    }
  };

  const handleRemove = async (post: CommunityPost) => {
    setError(null);
    try {
      const snap = await client.community({
        action: 'remove',
        channel: 'staff',
        post: post.id,
      });
      setPosts(snap.posts ?? []);
    } catch (err: any) {
      setError(err?.message || 'Could not remove message.');
    }
  };

  return (
    <div className="staff-detail-pane" style={{ flex: 1 }}>
      <div className="view-toolbar">
        <div className="sv-row" style={{ flex: 1, minWidth: 200 }}>
          <Hash size={14} color="var(--teal)" />
          <strong>chat</strong>
        </div>

        <form
          className="sv-row"
          onSubmit={(e) => {
            e.preventDefault();
            void loadPosts(search);
          }}
        >
          <div style={{ position: 'relative', width: 210 }}>
            <input
              type="search"
              className="input"
              placeholder="Search #chat…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: 28, paddingTop: 5, paddingBottom: 5, fontSize: 12.5 }}
            />
            <Search
              size={13}
              style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)' }}
            />
          </div>
          <button
            type="button"
            className={`chip ${pinnedOnly ? 'is-active' : ''}`}
            onClick={() => setPinnedOnly((p) => !p)}
          >
            <Pin size={12} /> Pinned
          </button>
          <button type="button" className="icon-btn" onClick={() => void loadPosts(search)} title="Refresh">
            <RefreshCw size={14} />
          </button>
        </form>
      </div>

      {error && (
        <div style={{ padding: '10px 16px 0' }}>
          <div className="sv-banner is-error">
            <span>{error}</span>
          </div>
        </div>
      )}

      <div className="staff-chat-list">
        {loading && posts.length === 0 ? (
          <div className="empty-state">
            <p>Loading #staff channel…</p>
          </div>
        ) : visiblePosts.length === 0 ? (
          <div className="empty-state">
            <strong>{pinnedOnly ? 'No pinned messages' : 'No messages yet'}</strong>
            <p>{search ? 'Try a different search term.' : 'Post a note to start a staff discussion.'}</p>
          </div>
        ) : (
          visiblePosts.map((post) => {
            const m = memberMap.get(post.author);
            const label = post.handle || m?.handle || post.author;
            const avatar = post.avatar_url || m?.avatar_url;
            return (
              <article key={post.id} className={`staff-post-card ${post.pinned ? 'is-pinned' : ''}`}>
                <div className="staff-post-head">
                  <UserAvatar label={label} url={avatar} size={24} isPakka={Boolean(post.official)} />
                  <strong>{post.official ? 'Pakka' : `@${label.replace(/^@/, '')}`}</strong>
                  {post.official && <PakkaBadge />}
                  {post.pinned && (
                    <span className="badge badge-teal">
                      <Pin size={10} /> Pinned
                    </span>
                  )}
                  <span className="sv-faint" style={{ fontSize: 11.5 }}>
                    {formatTime(post.created || post.at)}
                  </span>
                  <div className="staff-post-actions">
                    <button
                      type="button"
                      className={`icon-btn ${post.pinned ? 'is-active' : ''}`}
                      onClick={() => void handleTogglePin(post)}
                      title={post.pinned ? 'Unpin message' : 'Pin message'}
                    >
                      <Pin size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn is-danger"
                      onClick={() => void handleRemove(post)}
                      title="Remove message"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <div className="ticket-msg-body">
                  <FormattedText text={post.body} query={search.trim() || undefined} />
                </div>
              </article>
            );
          })
        )}
      </div>

      <form className="ticket-composer" onSubmit={(e) => void handleSend(e)}>
        <div className="sv-row" style={{ alignItems: 'flex-end' }}>
          <textarea
            className="textarea"
            rows={2}
            placeholder="Message #chat…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend(e);
              }
            }}
          />
          <button type="submit" className="btn btn-primary" disabled={!draft.trim() || sending}>
            <Send size={14} /> Send
          </button>
        </div>
      </form>
    </div>
  );
}

// ── 2. Staff Ticket Desk ──────────────────────────────────────────────────────

type TicketFilterTab = 'active' | 'open' | 'waiting' | 'closed';

function StaffTicketsTool({ canManageTickets }: { canManageTickets: boolean }) {
  const { client, syncStaffTicketsCount } = useApp();
  const [statusTab, setStatusTab] = useState<TicketFilterTab>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [buckets, setBuckets] = useState<{
    open: StaffTicketSummary[];
    waiting: StaffTicketSummary[];
    closed: StaffTicketSummary[];
  }>({ open: [], waiting: [], closed: [] });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<StaffTicketDetail | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [composerMode, setComposerMode] = useState<'reply' | 'note'>('reply');
  const [message, setMessage] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [t3ConfirmOpen, setT3ConfirmOpen] = useState(false);
  const [t3Note, setT3Note] = useState('');
  const [t3Result, setT3Result] = useState<string | null>(null);
  const [t3State, setT3State] = useState<{
    opened: boolean;
    report_id?: string;
    thread_id?: string;
    thread_url?: string;
    delivery_id?: string;
  } | null>(null);

  const loadAllQueues = useCallback(async () => {
    if (!canManageTickets) return;
    setLoadingList(true);
    setError(null);
    try {
      const [openRes, waitingRes, closedRes] = await Promise.all([
        client.listStaffTickets('open'),
        client.listStaffTickets('waiting'),
        client.listStaffTickets('closed'),
      ]);
      const openList = openRes?.tickets ?? [];
      setBuckets({
        open: openList,
        waiting: waitingRes?.tickets ?? [],
        closed: closedRes?.tickets ?? [],
      });
      syncStaffTicketsCount(openList.length);
    } catch (err: any) {
      setError(err?.message || 'Could not load support tickets.');
    } finally {
      setLoadingList(false);
    }
  }, [canManageTickets, client, syncStaffTicketsCount]);

  const loadDetail = useCallback(
    async (id: number) => {
      setLoadingDetail(true);
      setError(null);
      try {
        const res = await client.viewStaffTicket(id);
        setDetail(res);
        setT3State(res.ticket.t3?.opened ? res.ticket.t3 : null);
      } catch (err: any) {
        setError(err?.message || 'Could not load ticket details.');
      } finally {
        setLoadingDetail(false);
      }
    },
    [client],
  );

  useEffect(() => {
    void loadAllQueues();
  }, [loadAllQueues]);

  useEffect(() => {
    setT3Result(null);
    setT3Note('');
    setT3State(null);
    if (selectedId !== null) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [loadDetail, selectedId]);

  const activeList = useMemo(() => {
    const combined = [...buckets.open, ...buckets.waiting];
    return combined.sort((a, b) => {
      const ta = new Date(a.updated_at || a.created_at || 0).getTime();
      const tb = new Date(b.updated_at || b.created_at || 0).getTime();
      return tb - ta;
    });
  }, [buckets.open, buckets.waiting]);

  const tickets = useMemo(() => {
    const base =
      statusTab === 'active'
        ? activeList
        : statusTab === 'open'
          ? buckets.open
          : statusTab === 'waiting'
            ? buckets.waiting
            : buckets.closed;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (t) =>
        String(t.id).includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q),
    );
  }, [activeList, buckets.closed, buckets.open, buckets.waiting, searchQuery, statusTab]);

  const publicAttachments = useMemo(
    () =>
      (detail?.messages ?? [])
        .filter((m) => !m.internal && Boolean(m.attachment?.name))
        .map((m) => ({ id: m.id, name: m.attachment!.name })),
    [detail?.messages],
  );

  if (!canManageTickets) {
    return (
      <div className="empty-state">
        <Lock size={24} />
        <strong>Ticket desk access required</strong>
        <p>You need ticket management permissions or an administrator role to view and reply to player tickets.</p>
      </div>
    );
  }

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !message.trim() || busyAction) return;
    setBusyAction(composerMode);
    setError(null);
    try {
      await client.staffTickets({
        action: composerMode,
        id: detail.ticket.id,
        message: message.trim(),
      });
      setMessage('');
      await Promise.all([loadDetail(detail.ticket.id), loadAllQueues()]);
    } catch (err: any) {
      setError(err?.message || 'Could not send ticket update.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDraftWithPakka = async () => {
    if (!detail || busyAction) return;
    setBusyAction('draft');
    setError(null);
    try {
      const res = await client.staffTickets<{ result?: string; draft?: string }>({
        action: 'draft',
        id: detail.ticket.id,
      });
      const text =
        typeof res === 'string' ? res : (res?.result ?? res?.draft ?? '');
      if (text) {
        setComposerMode('reply');
        setMessage(text);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not generate Pakka draft.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleEscalateT3 = async () => {
    if (!detail || busyAction) return;
    const note = t3Note.trim();
    setT3ConfirmOpen(false);
    setBusyAction('t3');
    setError(null);
    try {
      const res = await client.staffTickets<{
        result?: string;
        status?: string;
        report_id?: string;
        t3_thread_id?: string;
        t3_thread_url?: string;
        t3_delivery_id?: string;
        url?: string;
        message?: string;
      }>({
        action: 't3',
        id: detail.ticket.id,
        ...(note ? { note } : {}),
      });
      const text =
        typeof res === 'string'
          ? res
          : res?.result || res?.url || res?.message || 'T3 Code thread updated.';
      setT3Result(text);
      setT3Note('');
      if (typeof res === 'object' && res && (res.report_id || res.t3_thread_id || res.t3_thread_url || res.status === 'opened' || res.status === 'followup' || res.status === 'already_open')) {
        setT3State((prev) => ({
          opened: true,
          report_id: res.report_id || prev?.report_id,
          thread_id: res.t3_thread_id || prev?.thread_id,
          thread_url: res.t3_thread_url || prev?.thread_url,
          delivery_id: res.t3_delivery_id || prev?.delivery_id,
        }));
      }
    } catch (err: any) {
      setError(err?.message || 'Could not create T3 Code thread.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckT3Status = async () => {
    if (!detail || busyAction) return;
    setBusyAction('t3_status');
    setError(null);
    try {
      const res = await client.staffTickets<{
        opened?: boolean;
        report_id?: string;
        t3_thread_id?: string;
        t3_thread_url?: string;
        t3_delivery_id?: string;
      }>({
        action: 't3_status',
        id: detail.ticket.id,
      });
      if (res?.opened) {
        setT3State({
          opened: true,
          report_id: res.report_id,
          thread_id: res.t3_thread_id,
          thread_url: res.t3_thread_url,
          delivery_id: res.t3_delivery_id,
        });
      }
    } catch (err: any) {
      setError(err?.message || 'Could not check T3 Code thread status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleClose = async () => {
    if (!detail || busyAction) return;
    const isClosed = detail.ticket.status === 'closed';
    setBusyAction(isClosed ? 'reopen' : 'close');
    setError(null);
    try {
      await client.staffTickets({
        action: isClosed ? 'reopen' : 'close',
        id: detail.ticket.id,
      });
      await Promise.all([loadDetail(detail.ticket.id), loadAllQueues()]);
    } catch (err: any) {
      setError(err?.message || 'Could not update ticket status.');
    } finally {
      setBusyAction(null);
    }
  };

  const creatorHandle = detail?.ticket.creator?.handle;
  const creatorAvatar = detail?.ticket.creator?.avatar_url;
  const activeT3 = t3State ?? (detail?.ticket.t3?.opened ? detail.ticket.t3 : null);
  const t3Url = activeT3?.thread_url || (t3Result ? extractFirstUrl(t3Result) : null);

  const counts: Record<TicketFilterTab, number> = {
    active: activeList.length,
    open: buckets.open.length,
    waiting: buckets.waiting.length,
    closed: buckets.closed.length,
  };

  // Layered Detail View when a ticket is selected
  if (selectedId !== null) {
    return (
      <section className="staff-detail-pane" style={{ flex: 1 }}>
        <div className="staff-detail-header">
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => setSelectedId(null)}
          >
            <ArrowLeft size={13} /> Back
          </button>

          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 className="staff-detail-title">
              {detail ? `#${detail.ticket.id} · ${detail.ticket.subject}` : `Ticket #${selectedId}`}
            </h2>
            {detail && (
              <div className="sv-row" style={{ fontSize: 12 }}>
                <UserAvatar label={creatorHandle || 'Player'} url={creatorAvatar} size={20} />
                <strong>{creatorHandle ? `@${creatorHandle}` : 'Player'}</strong>
                {!creatorHandle && <span className="sv-faint">(unlinked)</span>}
                <span className="badge">{detail.ticket.category}</span>
                <span
                  className={`badge ${
                    detail.ticket.status === 'open'
                      ? 'badge-teal'
                      : detail.ticket.status === 'waiting'
                        ? 'badge-warn'
                        : ''
                  }`}
                >
                  {detail.ticket.status}
                </span>
              </div>
            )}
          </div>

          {detail && (
            <div className="sv-row">
              {activeT3?.opened && t3Url && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => void platformBridge.openExternal(t3Url)}
                >
                  Open in T3 Code <ArrowUpRight size={13} />
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                disabled={busyAction !== null}
                onClick={() => setT3ConfirmOpen(true)}
              >
                <ArrowUpRight size={13} />
                {activeT3?.opened ? 'T3 follow-up' : 'Create T3 Code thread'}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${detail.ticket.status === 'closed' ? 'btn-primary' : ''}`}
                disabled={busyAction !== null}
                onClick={() => void handleToggleClose()}
              >
                {detail.ticket.status === 'closed' ? 'Reopen' : 'Close'}
              </button>
            </div>
          )}
        </div>

        {error && (
          <div style={{ padding: '10px 16px 0' }}>
            <div className="sv-banner is-error">
              <span>{error}</span>
              <button type="button" className="icon-btn" onClick={() => setError(null)} aria-label="Dismiss">
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {activeT3?.opened && (
          <div style={{ padding: '10px 16px 0' }}>
            <div className="sv-banner is-teal">
              <span>
                T3 Code thread linked
                {activeT3.report_id ? ` · ${activeT3.report_id}` : ''}
                {activeT3.thread_id ? ` (${activeT3.thread_id})` : ''}
              </span>
              <div className="sv-row">
                {t3Url ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => void platformBridge.openExternal(t3Url)}
                  >
                    Open in T3 Code <ArrowUpRight size={12} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyAction !== null}
                    onClick={() => void handleCheckT3Status()}
                  >
                    {busyAction === 't3_status' ? 'Checking…' : 'Check thread link'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyAction !== null}
                  onClick={() => setT3ConfirmOpen(true)}
                >
                  Send follow-up
                </button>
              </div>
            </div>
          </div>
        )}

        {t3Result && (
          <div style={{ padding: '10px 16px 0' }}>
            <div className="sv-banner is-teal">
              <span>{t3Result}</span>
              <div className="sv-row">
                {t3Url && !activeT3?.opened && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => void platformBridge.openExternal(t3Url)}
                  >
                    Open in T3 Code <ArrowUpRight size={12} />
                  </button>
                )}
                <button type="button" className="icon-btn" onClick={() => setT3Result(null)} aria-label="Dismiss">
                  <X size={13} />
                </button>
              </div>
            </div>
          </div>
        )}

        {loadingDetail && !detail ? (
          <div className="empty-state">
            <p>Loading ticket thread…</p>
          </div>
        ) : !detail ? (
          <div className="empty-state">
            <Inbox size={24} />
            <strong>Ticket unavailable</strong>
          </div>
        ) : (
          <>
            <div className="staff-thread-scroll">
              {(detail.messages ?? []).map((msg) => {
                const isInternal = Boolean(msg.internal);
                const isPakka = msg.from === 'staff' && !isInternal;
                return (
                  <article
                    key={msg.id}
                    className={`ticket-msg ${isInternal ? 'is-internal' : isPakka ? 'is-pakka' : ''}`}
                  >
                    <div className="ticket-msg-head">
                      {isPakka ? (
                        <>
                          <UserAvatar label="Pakka" size={22} isPakka />
                          <strong>Pakka</strong>
                          <PakkaBadge />
                        </>
                      ) : isInternal ? (
                        <>
                          <span className="badge badge-warn">
                            <Lock size={10} /> Internal note
                          </span>
                          <span className="sv-faint">Staff only</span>
                        </>
                      ) : (
                        <>
                          <UserAvatar label={creatorHandle || 'Player'} url={creatorAvatar} size={22} />
                          <strong>{creatorHandle ? `@${creatorHandle}` : 'Player'}</strong>
                        </>
                      )}
                      <span className="sv-spacer" />
                      <span className="sv-faint" style={{ fontSize: 11.5 }}>
                        {formatTime(msg.created_at)}
                      </span>
                    </div>

                    <div className="ticket-msg-body">
                      <FormattedText text={msg.body} />
                    </div>

                    {msg.attachment?.name && (
                      <TicketAttachmentPreview attachment={msg.attachment} />
                    )}
                  </article>
                );
              })}
            </div>

            {detail.ticket.status !== 'closed' && (
              <form
                className={`ticket-composer ${composerMode === 'note' ? 'is-internal' : ''}`}
                onSubmit={(e) => void handleSend(e)}
              >
                <div className="sv-row">
                  <div className="ticket-mode-switch" role="tablist" aria-label="Reply mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={composerMode === 'reply'}
                      className={`ticket-mode-btn ${composerMode === 'reply' ? 'is-active' : ''}`}
                      onClick={() => setComposerMode('reply')}
                    >
                      <Send size={12} /> Reply as Pakka
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={composerMode === 'note'}
                      className={`ticket-mode-btn ${composerMode === 'note' ? 'is-active is-note' : ''}`}
                      onClick={() => setComposerMode('note')}
                    >
                      <Lock size={12} /> Internal note
                    </button>
                  </div>

                  <span className="sv-spacer" />

                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyAction !== null}
                    onClick={() => void handleDraftWithPakka()}
                    title="Generate a draft into the reply box for review before sending"
                  >
                    <Sparkles size={13} />
                    {busyAction === 'draft' ? 'Drafting…' : 'Draft with Pakka'}
                  </button>
                </div>

                <textarea
                  className="textarea"
                  rows={3}
                  placeholder={
                    composerMode === 'note'
                      ? 'Write a private staff-only internal note…'
                      : 'Write a public reply attributed to Pakka…'
                  }
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />

                <div className="sv-row">
                  <span className="sv-faint" style={{ fontSize: 11.5 }}>
                    {composerMode === 'note' ? 'Visible only to staff.' : 'Delivered to the player as Pakka.'}
                  </span>
                  <span className="sv-spacer" />
                  <button
                    type="submit"
                    className={`btn btn-sm ${composerMode === 'reply' ? 'btn-primary' : ''}`}
                    disabled={!message.trim() || busyAction !== null}
                  >
                    {composerMode === 'note' ? <Lock size={13} /> : <Send size={13} />}
                    {composerMode === 'note' ? 'Add note' : 'Send as Pakka'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        {/* Explicit T3 Code Thread Dialog */}
        {t3ConfirmOpen && detail && (
          <div className="modal-backdrop" onClick={() => setT3ConfirmOpen(false)}>
            <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <h3>
                  {activeT3?.opened
                    ? `Send follow-up to T3 Code thread`
                    : `Create T3 Code thread for ticket #${detail.ticket.id}?`}
                </h3>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setT3ConfirmOpen(false)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body sv-stack">
                <p style={{ margin: 0, fontSize: 13 }}>
                  {activeT3?.opened ? 'Sends an investigation follow-up for ' : 'Creates an engineering thread from '}
                  <strong>#{detail.ticket.id} · {detail.ticket.subject}</strong>.
                </p>
                <label className="msg-form-field" style={{ marginBottom: 0 }}>
                  <span className="msg-form-label">Investigation note (optional)</span>
                  <textarea
                    className="textarea"
                    rows={3}
                    maxLength={1500}
                    value={t3Note}
                    onChange={(e) => setT3Note(e.target.value)}
                    placeholder="Optional context, logs, or reproduction steps for the T3 agent…"
                  />
                </label>
                <div className="sv-banner is-warn">
                  <span>
                    Public player and Pakka messages, their attachments, and your optional note are included. Internal staff notes are excluded.
                  </span>
                </div>
                {publicAttachments.length > 0 && (
                  <div className="ticket-t3-att-list">
                    <span className="sv-muted">
                      Attachments to forward ({publicAttachments.length}):
                    </span>
                    <div className="ticket-t3-att-pills">
                      {publicAttachments.map((att) => (
                        <span key={att.id} className="support-file-pill">
                          <Paperclip size={12} /> {att.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-foot">
                <button type="button" className="btn" onClick={() => setT3ConfirmOpen(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={activeT3?.opened ? !t3Note.trim() : false}
                  onClick={() => void handleEscalateT3()}
                >
                  <ArrowUpRight size={14} />
                  {activeT3?.opened ? 'Send follow-up' : 'Create thread'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // Layered Inbox View (full-width clean list)
  return (
    <div className="staff-detail-pane" style={{ flex: 1 }}>
      <div className="view-toolbar">
        <div className="view-tabs" role="tablist" aria-label="Ticket queue filter">
          {(['active', 'open', 'waiting', 'closed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              role="tab"
              aria-selected={statusTab === st}
              className={`view-tab ${statusTab === st ? 'is-active' : ''}`}
              onClick={() => setStatusTab(st)}
            >
              {st[0].toUpperCase() + st.slice(1)}
              <span className="view-tab-count">{counts[st]}</span>
            </button>
          ))}
        </div>

        <span className="sv-spacer" />

        <div style={{ position: 'relative', width: 210 }}>
          <input
            type="search"
            className="input"
            placeholder="Search tickets…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: 28, paddingTop: 5, paddingBottom: 5, fontSize: 12.5 }}
          />
          <Search
            size={13}
            style={{
              position: 'absolute',
              left: 9,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-faint)',
            }}
          />
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={() => void loadAllQueues()}
          disabled={loadingList}
          title="Refresh tickets"
          aria-label="Refresh tickets"
        >
          <RefreshCw size={14} />
        </button>
      </div>

      <div className="view-scroll">
        <div className="view-narrow sv-stack">
          {error && (
            <div className="sv-banner is-error">
              <span>{error}</span>
              <button type="button" className="icon-btn" onClick={() => setError(null)} aria-label="Dismiss">
                <X size={14} />
              </button>
            </div>
          )}

          {loadingList && tickets.length === 0 ? (
            <div className="empty-state" style={{ minHeight: 240 }}>
              <p>Loading support tickets…</p>
            </div>
          ) : tickets.length === 0 ? (
            <div className="empty-state" style={{ minHeight: 240 }}>
              <Inbox size={24} />
              <strong>No {statusTab} tickets</strong>
              <p>
                {statusTab === 'active' && buckets.closed.length > 0
                  ? `${buckets.closed.length} closed ticket${buckets.closed.length === 1 ? '' : 's'} archived.`
                  : 'This queue is clear.'}
              </p>
            </div>
          ) : (
            <div className="staff-ticket-list">
              {tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="staff-ticket-row"
                  onClick={() => setSelectedId(t.id)}
                >
                  <div className="staff-ticket-row-main">
                    <div className="sv-row" style={{ gap: 8 }}>
                      <span className="sv-faint sv-mono" style={{ fontSize: 12 }}>
                        #{t.id}
                      </span>
                      <strong className="truncate" style={{ fontSize: 13.5 }}>
                        {t.subject}
                      </strong>
                    </div>
                    <div className="sv-row" style={{ gap: 8, fontSize: 12 }}>
                      <span
                        className={`badge ${
                          t.status === 'open'
                            ? 'badge-teal'
                            : t.status === 'waiting'
                              ? 'badge-warn'
                              : ''
                        }`}
                      >
                        {t.status}
                      </span>
                      <span className="badge">{t.category}</span>
                      {typeof t.messages === 'number' && (
                        <span className="sv-faint">
                          {t.messages} msg{t.messages === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="sv-faint" style={{ fontSize: 11.5, flexShrink: 0 }}>
                    {formatTime(t.updated_at || t.created_at)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── 3. Staff Alerts ───────────────────────────────────────────────────────────

function StaffAlertsTool() {
  const { client, syncNetworkStatus } = useApp();
  const [status, setStatus] = useState<NetworkStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await client.getNetworkStatus();
      setStatus(res);
      syncNetworkStatus(res);
    } catch (err: any) {
      setError(err?.message || 'Could not load network status checks.');
    } finally {
      setLoading(false);
    }
  }, [client, syncNetworkStatus]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const downServices = useMemo(() => {
    if (!status) return [];
    const list: Array<{ network: string; category: string; name: string; checked: string; latency?: string }> = [];
    for (const net of status.Networks ?? []) {
      for (const cat of net.Cats ?? []) {
        for (const row of cat.Rows ?? []) {
          if (!row.Up) {
            list.push({
              network: net.Title,
              category: cat.Title,
              name: row.Name,
              checked: row.Checked,
              latency: row.Latency,
            });
          }
        }
      }
    }
    return list;
  }, [status]);

  return (
    <div className="view-scroll">
      <div className="view-narrow sv-stack">
        <div className="sv-row">
          <h3 className="sv-section-title" style={{ margin: 0 }}>
            <AlertTriangle size={14} /> Service alerts
          </h3>
          {status && (
            <span className="sv-faint" style={{ fontSize: 12 }}>
              {status.Total - status.Down} / {status.Total} healthy · Checked {formatTime(status.Generated)}
            </span>
          )}
          <span className="sv-spacer" />
          <button type="button" className="btn btn-sm" onClick={() => void loadStatus()} disabled={loading}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {error && <div className="sv-banner is-error">{error}</div>}

        {loading && !status ? (
          <div className="surface-card sv-muted">Checking network status…</div>
        ) : downServices.length === 0 ? (
          <div className="sv-banner is-teal">
            <div className="sv-row">
              <CheckCircle2 size={15} />
              <span>
                All monitored services are healthy ({status?.Total ?? 0} checks passing).
              </span>
            </div>
          </div>
        ) : (
          <div className="staff-alerts-grid">
            {downServices.map((svc, idx) => (
              <div key={`${svc.network}-${svc.name}-${idx}`} className="staff-alert-card is-down">
                <div className="sv-row">
                  <span className="badge badge-danger">Down</span>
                  <strong>{svc.name}</strong>
                </div>
                <span className="sv-muted" style={{ fontSize: 12 }}>
                  {svc.network} · {svc.category}
                </span>
                <span className="sv-faint" style={{ fontSize: 11.5 }}>
                  Last check: {formatTime(svc.checked)}
                  {svc.latency ? ` · ${svc.latency}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── 4. Staff Moderation Queue ─────────────────────────────────────────────────

function StaffModerationTool({ focusChannel }: { focusChannel: string | null }) {
  const { client, channels, refreshCommunity } = useApp();

  const managedChannels = useMemo(() => {
    const syntheticStaff = new Set(['tickets', 'alerts', 'logs', 'moderation']);
    return channels
      .filter((c) => c.manage && !syntheticStaff.has(c.name.toLowerCase()))
      .sort((a, b) => {
        const diff = ((b.reports ?? 0) + (b.pending ?? 0)) - ((a.reports ?? 0) + (a.pending ?? 0));
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });
  }, [channels]);

  const flaggedChannels = useMemo(
    () => managedChannels.filter((c) => (c.reports ?? 0) + (c.pending ?? 0) > 0),
    [managedChannels],
  );

  const [tab, setTab] = useState<'queue' | 'channels'>('queue');
  const [selectedChannel, setSelectedChannel] = useState<string | null>(
    () => focusChannel || flaggedChannels[0]?.name || null,
  );
  const [channelQuery, setChannelQuery] = useState('');
  const [flaggedPosts, setFlaggedPosts] = useState<CommunityPost[]>([]);
  const [appeals, setAppeals] = useState<CommunityAppeal[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [resolvedHandles, setResolvedHandles] = useState<Record<string, string>>({});

  useEffect(() => {
    if (focusChannel) {
      setSelectedChannel(focusChannel);
      setTab('queue');
    }
  }, [focusChannel]);

  useEffect(() => {
    if (tab === 'queue' && !selectedChannel && flaggedChannels.length > 0) {
      setSelectedChannel(flaggedChannels[0].name);
    }
  }, [flaggedChannels, selectedChannel, tab]);

  const activeChannelObj = useMemo(
    () => (selectedChannel ? channels.find((c) => c.name === selectedChannel) : undefined),
    [channels, selectedChannel],
  );

  const loadQueue = useCallback(
    async (channelName: string) => {
      if (!channelName) return;
      setLoading(true);
      setError(null);
      try {
        const snap = await client.community({ action: 'queue', channel: channelName });
        const posts = (snap.posts ?? []).filter((p) => p.reported || (p as any).review || !p.removed);
        setFlaggedPosts(posts);
        setAppeals(snap.appeals ?? []);
      } catch (err: any) {
        setError(err?.message || `Could not load moderation queue for #${channelName}.`);
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  useEffect(() => {
    if (selectedChannel) {
      void loadQueue(selectedChannel);
    } else {
      setFlaggedPosts([]);
      setAppeals([]);
    }
  }, [loadQueue, selectedChannel]);

  const handlePostAction = async (action: 'remove' | 'dismiss', postId: number) => {
    if (!selectedChannel) return;
    setBusy(`${action}-${postId}`);
    setError(null);
    try {
      await client.community({ action, channel: selectedChannel, post: postId });
      await Promise.all([loadQueue(selectedChannel), refreshCommunity()]);
    } catch (err: any) {
      setError(err?.message || `Could not ${action} post.`);
    } finally {
      setBusy(null);
    }
  };

  const handleAppealAction = async (action: 'uphold' | 'reverse', postId: number) => {
    if (!selectedChannel) return;
    setBusy(`${action}-${postId}`);
    setError(null);
    try {
      await client.community({ action, channel: selectedChannel, post: postId });
      await loadQueue(selectedChannel);
    } catch (err: any) {
      setError(err?.message || `Could not ${action} appeal.`);
    } finally {
      setBusy(null);
    }
  };

  const handleSlowMode = async (channelName: string, seconds: number) => {
    setBusy(`slow-${channelName}`);
    setError(null);
    try {
      await client.community({ action: 'slow', channel: channelName, seconds });
      await refreshCommunity(channelName);
    } catch (err: any) {
      setError(err?.message || 'Could not update slow mode.');
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    const ids = new Set<string>();
    for (const p of flaggedPosts) {
      if (!p.handle && p.author && !resolvedHandles[p.author]) ids.add(p.author);
    }
    if (ids.size === 0) return;
    let alive = true;
    void Promise.all(
      Array.from(ids).slice(0, 12).map(async (id) => {
        try {
          const card = await client.getPlayerCard(id);
          return [id, card?.handle || ''] as const;
        } catch {
          return [id, ''] as const;
        }
      }),
    ).then((pairs) => {
      if (!alive) return;
      setResolvedHandles((prev) => {
        const next = { ...prev };
        for (const [id, handle] of pairs) next[id] = handle;
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [client, flaggedPosts, resolvedHandles]);

  const filteredChannels = useMemo(() => {
    const q = channelQuery.trim().toLowerCase();
    if (!q) return managedChannels;
    return managedChannels.filter(
      (c) => c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q),
    );
  }, [channelQuery, managedChannels]);

  const totalFlaggedCount = useMemo(
    () => flaggedChannels.reduce((acc, c) => acc + (c.reports ?? 0) + (c.pending ?? 0), 0),
    [flaggedChannels],
  );

  return (
    <div className="staff-detail-pane" style={{ flex: 1 }}>
      {/* Clean single top toolbar */}
      <div className="view-toolbar">
        <div className="view-tabs" role="tablist" aria-label="Moderation view">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'queue'}
            className={`view-tab ${tab === 'queue' ? 'is-active' : ''}`}
            onClick={() => {
              setTab('queue');
              if (flaggedChannels.length > 0 && !selectedChannel) {
                setSelectedChannel(flaggedChannels[0].name);
              }
            }}
          >
            Queue
            {totalFlaggedCount > 0 && <span className="view-tab-count">{totalFlaggedCount}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'channels'}
            className={`view-tab ${tab === 'channels' ? 'is-active' : ''}`}
            onClick={() => setTab('channels')}
          >
            Channels
            <span className="view-tab-count">{managedChannels.length}</span>
          </button>
        </div>

        <span className="sv-spacer" />

        {tab === 'channels' && (
          <div style={{ position: 'relative', width: 210 }}>
            <input
              type="search"
              className="input"
              placeholder="Filter channels…"
              value={channelQuery}
              onChange={(e) => setChannelQuery(e.target.value)}
              style={{ paddingLeft: 28, paddingTop: 5, paddingBottom: 5, fontSize: 12.5 }}
            />
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 9,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-faint)',
              }}
            />
          </div>
        )}

        <button
          type="button"
          className="icon-btn"
          title="Refresh"
          aria-label="Refresh moderation"
          onClick={() => {
            void refreshCommunity();
            if (selectedChannel) void loadQueue(selectedChannel);
          }}
        >
          <RefreshCw size={14} />
        </button>
      </div>

      <div className="view-scroll">
        <div className="view-narrow sv-stack">
          {error && <div className="sv-banner is-error">{error}</div>}

          {tab === 'channels' ? (
            <div className="staff-mod-channel-grid">
              {filteredChannels.map((ch) => {
                const count = (ch.reports ?? 0) + (ch.pending ?? 0);
                return (
                  <div key={ch.name} className="staff-mod-channel-row">
                    <button
                      type="button"
                      className="staff-mod-channel-main"
                      onClick={() => {
                        setSelectedChannel(ch.name);
                        setTab('queue');
                      }}
                    >
                      <Hash size={13} color="var(--text-muted)" />
                      <strong className="truncate">{ch.name}</strong>
                      {count > 0 && <span className="app-nav-badge is-alert">{count}</span>}
                    </button>
                    <div className="sv-row" style={{ gap: 6 }}>
                      <Clock size={12} color="var(--text-faint)" />
                      <select
                        aria-label={`Slow mode for #${ch.name}`}
                        className="select"
                        style={{ width: 'auto', padding: '3px 7px', fontSize: 11.5 }}
                        value={ch.slow ?? 0}
                        disabled={busy === `slow-${ch.name}`}
                        onChange={(e) => void handleSlowMode(ch.name, Number(e.target.value))}
                      >
                        {SLOW_MODE_OPTIONS.map((opt) => (
                          <option key={opt.seconds} value={opt.seconds}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : !selectedChannel && flaggedChannels.length === 0 ? (
            <div className="empty-state" style={{ minHeight: 280 }}>
              <CheckCircle2 size={24} style={{ color: 'var(--teal)' }} />
              <strong>Moderation queue is clear</strong>
              <p>No reported posts, Pakka review flags, or pending appeals.</p>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setTab('channels')}
              >
                Manage channel slow mode
              </button>
            </div>
          ) : (
            <>
              {/* Channel selector pills when multiple flagged channels exist or inspecting a channel */}
              <div className="sv-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                {flaggedChannels.length === 0 && selectedChannel && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => setSelectedChannel(null)}
                  >
                    <ArrowLeft size={13} /> Back
                  </button>
                )}

                {flaggedChannels.map((ch) => {
                  const count = (ch.reports ?? 0) + (ch.pending ?? 0);
                  return (
                    <button
                      key={ch.name}
                      type="button"
                      className={`chip ${selectedChannel === ch.name ? 'is-active' : ''}`}
                      onClick={() => setSelectedChannel(ch.name)}
                    >
                      #{ch.name}
                      {count > 0 && <span className="view-tab-count">{count}</span>}
                    </button>
                  );
                })}

                {selectedChannel && !flaggedChannels.some((c) => c.name === selectedChannel) && (
                  <span className="chip is-active">#{selectedChannel}</span>
                )}

                <span className="sv-spacer" />

                {selectedChannel && (
                  <div className="sv-row" style={{ gap: 6 }}>
                    <Clock size={13} color="var(--text-muted)" />
                    <label htmlFor="mod-slow-mode" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Slow mode
                    </label>
                    <select
                      id="mod-slow-mode"
                      className="select"
                      style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                      value={activeChannelObj?.slow ?? 0}
                      disabled={busy === `slow-${selectedChannel}`}
                      onChange={(e) => void handleSlowMode(selectedChannel, Number(e.target.value))}
                    >
                      {SLOW_MODE_OPTIONS.map((opt) => (
                        <option key={opt.seconds} value={opt.seconds}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {loading && flaggedPosts.length === 0 && appeals.length === 0 ? (
                <div className="empty-state" style={{ minHeight: 200 }}>
                  <p>Loading #{selectedChannel} queue…</p>
                </div>
              ) : flaggedPosts.length === 0 && appeals.length === 0 ? (
                <div className="empty-state" style={{ minHeight: 200 }}>
                  <CheckCircle2 size={22} style={{ color: 'var(--teal)' }} />
                  <strong>#{selectedChannel} is clear</strong>
                  <p>No reported posts or pending appeals in this channel.</p>
                </div>
              ) : (
                <>
                  {flaggedPosts.length > 0 && (
                    <section className="sv-stack">
                      <h4 className="sv-section-title">
                        <ShieldAlert size={13} /> Flagged posts ({flaggedPosts.length})
                      </h4>
                      {flaggedPosts.map((post) => {
                        const reviewTag = (post as unknown as { review?: string }).review;
                        return (
                          <div key={post.id} className="staff-mod-card">
                            <div className="sv-row">
                              <strong>
                                {post.handle
                                  ? `@${post.handle}`
                                  : resolvedHandles[post.author]
                                    ? `@${resolvedHandles[post.author]}`
                                    : 'Community member'}
                              </strong>
                              <span className="sv-faint" style={{ fontSize: 11.5 }}>
                                #{post.id} · {formatTime(post.created || post.at)}
                              </span>
                              {post.reported && <span className="badge badge-danger">Reported</span>}
                              {reviewTag && <span className="badge badge-warn">Pakka: {reviewTag}</span>}
                            </div>
                            <div className="ticket-msg-body">
                              <FormattedText text={post.body} />
                            </div>
                            <div className="sv-row">
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                disabled={busy !== null}
                                onClick={() => void handlePostAction('remove', post.id)}
                              >
                                <Trash2 size={12} /> Remove
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={busy !== null}
                                onClick={() => void handlePostAction('dismiss', post.id)}
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </section>
                  )}

                  {appeals.length > 0 && (
                    <section className="sv-stack">
                      <h4 className="sv-section-title">
                        <Gavel size={13} /> Member appeals ({appeals.length})
                      </h4>
                      {appeals.map((appeal, idx) => {
                        const raw = appeal as unknown as { category?: string; issued?: string; count?: number };
                        const reason = appeal.reason || raw.category || 'Automated moderation notice';
                        const timestamp = appeal.created || raw.issued;
                        return (
                          <div key={`${appeal.id || appeal.post}-${idx}`} className="staff-mod-card">
                            <div className="sv-row">
                              <strong>{appeal.author ? `@${appeal.author}` : `Post #${appeal.post}`}</strong>
                              <span className="badge badge-warn">{appeal.status || 'appealed'}</span>
                              <span className="sv-faint" style={{ fontSize: 11.5 }}>
                                #{appeal.post}
                                {timestamp ? ` · ${formatTime(timestamp)}` : ''}
                              </span>
                            </div>
                            <p style={{ margin: 0, fontSize: 13 }}>{reason}</p>
                            <div className="sv-row">
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={busy !== null}
                                onClick={() => void handleAppealAction('reverse', appeal.post)}
                              >
                                Reverse
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                disabled={busy !== null}
                                onClick={() => void handleAppealAction('uphold', appeal.post)}
                              >
                                Uphold
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── 5. Activity Logs ──────────────────────────────────────────────────────────

const LOG_KINDS = ['all', 'service', 'moderation', 'account', 'error'] as const;

function StaffLogsTool() {
  const { client, markStaffLogsSeen } = useApp();
  const [events, setEvents] = useState<StaffLogEvent[]>([]);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [kindFilter, setKindFilter] = useState<(typeof LOG_KINDS)[number]>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await client.getStaffLogs();
      const list = res.events ?? [];
      setEvents(list);
      setUnavailable(res.unavailable ?? []);
      markStaffLogsSeen(list);
    } catch (err: any) {
      setError(err?.message || 'Could not load staff activity logs.');
    } finally {
      setLoading(false);
    }
  }, [client, markStaffLogsSeen]);

  useEffect(() => {
    void loadLogs();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadLogs();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [loadLogs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((ev) => {
      if (kindFilter !== 'all' && ev.kind !== kindFilter) return false;
      if (q && !ev.message.toLowerCase().includes(q) && !ev.kind.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [events, kindFilter, query]);

  return (
    <div className="staff-detail-pane" style={{ flex: 1 }}>
      <div className="view-toolbar">
        <div className="sv-row" style={{ gap: 6 }}>
          {LOG_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className={`chip ${kindFilter === k ? 'is-active' : ''}`}
              onClick={() => setKindFilter(k)}
            >
              {k[0].toUpperCase() + k.slice(1)}
            </button>
          ))}
        </div>
        <span className="sv-spacer" />
        <div style={{ position: 'relative', width: 220 }}>
          <input
            type="search"
            className="input"
            placeholder="Filter activity logs…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ paddingLeft: 28, paddingTop: 5, paddingBottom: 5, fontSize: 12.5 }}
          />
          <Search
            size={13}
            style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)' }}
          />
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadLogs()} disabled={loading}>
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      <div className="view-scroll sv-stack">
        {error && <div className="sv-banner is-error">{error}</div>}
        {unavailable.length > 0 && (
          <div className="sv-banner is-warn">
            <span>Some log feeds are currently unavailable: {unavailable.join(', ')}</span>
          </div>
        )}

        {loading && events.length === 0 ? (
          <div className="empty-state">
            <p>Loading activity timeline…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <strong>No matching log entries</strong>
            <p>Adjust your kind filter or search text. Logs auto-refresh every 60 seconds.</p>
          </div>
        ) : (
          <div className="staff-log-list">
            {filtered.map((ev, idx) => (
              <div key={`${ev.at}-${idx}`} className="staff-log-row">
                <span className="sv-faint sv-mono" style={{ fontSize: 11.5 }}>
                  {formatTime(ev.at)}
                </span>
                <span>
                  <span
                    className={`badge ${
                      ev.kind === 'error'
                        ? 'badge-danger'
                        : ev.kind === 'moderation'
                          ? 'badge-warn'
                          : ev.kind === 'service'
                            ? 'badge-teal'
                            : ''
                    }`}
                  >
                    {ev.kind}
                  </span>
                </span>
                <span>{ev.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── 6. Roles & Channel Permissions Manager ────────────────────────────────────

const BUILTIN_ROLES = ['admin', 'moderator', 'developer', 'member'] as const;
const CAPABILITIES = ['view', 'history', 'send', 'react', 'manage'] as const;
const EFFECTS = ['allow', 'deny', 'inherit'] as const;

function StaffRolesTool() {
  const { client, channels, members, roles, refreshCommunity } = useApp();
  const isAdmin = roles.includes('admin');

  const [feedback, setFeedback] = useState<{ kind: 'teal' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Assign / revoke role
  const [roleTarget, setRoleTarget] = useState('');
  const [rolePreset, setRolePreset] = useState<string>('moderator');
  const [customRoleName, setCustomRoleName] = useState('');

  // Create private channel
  const [newChannelSlug, setNewChannelSlug] = useState('');
  const [newChannelRole, setNewChannelRole] = useState('moderator');

  // Permission override
  const [ovChannel, setOvChannel] = useState(() => channels[0]?.name || 'general');
  const [ovScope, setOvScope] = useState<'channel' | 'category'>('channel');
  const [ovSubjectKind, setOvSubjectKind] = useState<'role' | 'member'>('role');
  const [ovRole, setOvRole] = useState('member');
  const [ovTarget, setOvTarget] = useState('');
  const [ovCapability, setOvCapability] = useState<(typeof CAPABILITIES)[number]>('send');
  const [ovEffect, setOvEffect] = useState<(typeof EFFECTS)[number]>('allow');

  // Channel audit log
  const [auditChannel, setAuditChannel] = useState(() => channels[0]?.name || 'general');
  const [auditEntries, setAuditEntries] = useState<
    Array<{ at: string; actor: string; action: string; detail?: string; subject?: string }>
  >([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const loadAudit = useCallback(
    async (chName: string) => {
      if (!chName) return;
      setLoadingAudit(true);
      try {
        const snap = await client.community({ action: 'audit', channel: chName });
        setAuditEntries((snap.audit ?? []) as Array<{ at: string; actor: string; action: string; detail?: string; subject?: string }>);
      } catch (err: any) {
        setFeedback({ kind: 'error', text: err?.message || 'Could not load audit log.' });
      } finally {
        setLoadingAudit(false);
      }
    },
    [client],
  );

  useEffect(() => {
    void loadAudit(auditChannel);
  }, [auditChannel, loadAudit]);

  const effectiveRole = rolePreset === '__custom__' ? customRoleName.trim().toLowerCase() : rolePreset;

  const handleRoleAction = async (action: 'grant' | 'revoke') => {
    const target = roleTarget.trim();
    if (!target || !effectiveRole) {
      setFeedback({ kind: 'error', text: 'Select a target account and role name.' });
      return;
    }
    setBusy(action);
    setFeedback(null);
    try {
      await client.community({ action, target, role: effectiveRole });
      setFeedback({
        kind: 'teal',
        text: `${action === 'grant' ? 'Granted' : 'Revoked'} role "${effectiveRole}" for ${target}.`,
      });
      await refreshCommunity();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || `Could not ${action} role.` });
    } finally {
      setBusy(null);
    }
  };

  const handleCreatePrivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = newChannelSlug.trim().toLowerCase();
    const role = newChannelRole.trim().toLowerCase();
    if (!slug || !role) {
      setFeedback({ kind: 'error', text: 'Enter a channel slug and initial role.' });
      return;
    }
    setBusy('create_private');
    setFeedback(null);
    try {
      await client.community({ action: 'create_private', channel: slug, role });
      setNewChannelSlug('');
      setFeedback({ kind: 'teal', text: `Created private channel #${slug} for role "${role}".` });
      await refreshCommunity();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Could not create private channel.' });
    } finally {
      setBusy(null);
    }
  };

  const handleApplyOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd: Record<string, unknown> = {
      action: 'override',
      channel: ovChannel,
      scope: ovScope,
      capability: ovCapability,
      effect: ovEffect,
    };
    if (ovSubjectKind === 'member') {
      if (!ovTarget.trim()) {
        setFeedback({ kind: 'error', text: 'Enter or select a member account ID.' });
        return;
      }
      cmd.target = ovTarget.trim();
    } else {
      if (!ovRole.trim()) {
        setFeedback({ kind: 'error', text: 'Enter a role name.' });
        return;
      }
      cmd.role = ovRole.trim().toLowerCase();
    }
    setBusy('override');
    setFeedback(null);
    try {
      await client.community(cmd);
      setFeedback({
        kind: 'teal',
        text: `Applied ${ovEffect} for "${ovCapability}" on ${ovScope} #${ovChannel}.`,
      });
      await Promise.all([refreshCommunity(), loadAudit(ovChannel)]);
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Could not save permission override.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="view-scroll">
      <div className="view-narrow sv-stack">
        {!isAdmin && (
          <div className="sv-banner is-warn">
            <span>Administrator role is required to modify roles, private channels, or permission overrides.</span>
          </div>
        )}

        {feedback && (
          <div className={`sv-banner ${feedback.kind === 'error' ? 'is-error' : 'is-teal'}`}>
            <span>{feedback.text}</span>
            <button type="button" className="icon-btn" onClick={() => setFeedback(null)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        )}

        <div className="staff-roles-grid">
          {/* Assign / Revoke Roles */}
          <section className="surface-card sv-stack">
            <h4 className="sv-section-title" style={{ margin: 0 }}>
              <UserCheck size={13} /> Assign or revoke role
            </h4>

            <div className="voice-field">
              <label htmlFor="role-member-select">Community member</label>
              <select
                id="role-member-select"
                className="select"
                value={members.some((m) => m.account_id === roleTarget) ? roleTarget : ''}
                onChange={(e) => {
                  if (e.target.value) setRoleTarget(e.target.value);
                }}
              >
                <option value="">Select member or paste account ID below…</option>
                {members.map((m) => (
                  <option key={m.account_id} value={m.account_id}>
                    @{m.handle} ({m.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="voice-field">
              <label htmlFor="role-target-input">Target account ID</label>
              <input
                id="role-target-input"
                type="text"
                className="input sv-mono"
                placeholder="Account UUID"
                value={roleTarget}
                onChange={(e) => setRoleTarget(e.target.value)}
              />
            </div>

            <div className="voice-field">
              <label htmlFor="role-name-select">Role</label>
              <select
                id="role-name-select"
                className="select"
                value={rolePreset}
                onChange={(e) => setRolePreset(e.target.value)}
              >
                {BUILTIN_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
                <option value="__custom__">Custom role…</option>
              </select>
            </div>

            {rolePreset === '__custom__' && (
              <div className="voice-field">
                <label htmlFor="role-custom-input">Custom role name</label>
                <input
                  id="role-custom-input"
                  type="text"
                  className="input"
                  placeholder="e.g. tournament-host"
                  value={customRoleName}
                  onChange={(e) => setCustomRoleName(e.target.value)}
                />
              </div>
            )}

            <div className="sv-row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!isAdmin || busy !== null}
                onClick={() => void handleRoleAction('grant')}
              >
                <UserCheck size={13} /> Grant role
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={!isAdmin || busy !== null}
                onClick={() => void handleRoleAction('revoke')}
              >
                <UserMinus size={13} /> Revoke role
              </button>
            </div>
          </section>

          {/* Create Private Channel */}
          <form className="surface-card sv-stack" onSubmit={(e) => void handleCreatePrivate(e)}>
            <h4 className="sv-section-title" style={{ margin: 0 }}>
              <Lock size={13} /> Create private channel
            </h4>

            <div className="voice-field">
              <label htmlFor="priv-ch-slug">Channel slug</label>
              <input
                id="priv-ch-slug"
                type="text"
                className="input sv-mono"
                placeholder="e.g. cup-organizers"
                value={newChannelSlug}
                onChange={(e) => setNewChannelSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              />
            </div>

            <div className="voice-field">
              <label htmlFor="priv-ch-role">Initial allowed role</label>
              <input
                id="priv-ch-role"
                type="text"
                className="input"
                placeholder="moderator, developer, or custom role"
                value={newChannelRole}
                onChange={(e) => setNewChannelRole(e.target.value)}
              />
            </div>

            <span className="sv-faint" style={{ fontSize: 11.5 }}>
              Private channels are visible only to administrators and members holding allowed roles.
            </span>

            <div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={!isAdmin || busy !== null}>
                <Lock size={13} /> Create private channel
              </button>
            </div>
          </form>
        </div>

        {/* Per-Channel / Category Permission Overrides */}
        <form className="surface-card sv-stack" onSubmit={(e) => void handleApplyOverride(e)}>
          <h4 className="sv-section-title" style={{ margin: 0 }}>
            <Shield size={13} /> Channel &amp; category permission overrides
          </h4>

          <div className="staff-form-grid">
            <div className="voice-field">
              <label htmlFor="ov-channel">Channel</label>
              <select
                id="ov-channel"
                className="select"
                value={ovChannel}
                onChange={(e) => setOvChannel(e.target.value)}
              >
                {channels.map((ch) => (
                  <option key={ch.name} value={ch.name}>
                    #{ch.name} ({ch.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="voice-field">
              <label htmlFor="ov-scope">Scope</label>
              <select
                id="ov-scope"
                className="select"
                value={ovScope}
                onChange={(e) => setOvScope(e.target.value as 'channel' | 'category')}
              >
                <option value="channel">This channel only</option>
                <option value="category">Entire category</option>
              </select>
            </div>

            <div className="voice-field">
              <label htmlFor="ov-subject-kind">Target type</label>
              <select
                id="ov-subject-kind"
                className="select"
                value={ovSubjectKind}
                onChange={(e) => setOvSubjectKind(e.target.value as 'role' | 'member')}
              >
                <option value="role">Role</option>
                <option value="member">Specific member</option>
              </select>
            </div>

            {ovSubjectKind === 'role' ? (
              <div className="voice-field">
                <label htmlFor="ov-role">Role</label>
                <input
                  id="ov-role"
                  type="text"
                  className="input"
                  value={ovRole}
                  onChange={(e) => setOvRole(e.target.value)}
                  placeholder="member, moderator, developer…"
                />
              </div>
            ) : (
              <div className="voice-field">
                <label htmlFor="ov-member">Member account ID</label>
                <input
                  id="ov-member"
                  type="text"
                  className="input sv-mono"
                  value={ovTarget}
                  onChange={(e) => setOvTarget(e.target.value)}
                  placeholder="Account UUID"
                />
              </div>
            )}

            <div className="voice-field">
              <label htmlFor="ov-cap">Capability</label>
              <select
                id="ov-cap"
                className="select"
                value={ovCapability}
                onChange={(e) => setOvCapability(e.target.value as (typeof CAPABILITIES)[number])}
              >
                {CAPABILITIES.map((cap) => (
                  <option key={cap} value={cap}>
                    {cap}
                  </option>
                ))}
              </select>
            </div>

            <div className="voice-field">
              <label htmlFor="ov-effect">Effect</label>
              <select
                id="ov-effect"
                className="select"
                value={ovEffect}
                onChange={(e) => setOvEffect(e.target.value as (typeof EFFECTS)[number])}
              >
                {EFFECTS.map((eff) => (
                  <option key={eff} value={eff}>
                    {eff}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="sv-row">
            <span className="sv-faint" style={{ fontSize: 11.5 }}>
              Member overrides apply after role overrides; deny beats allow within the same tier.
            </span>
            <span className="sv-spacer" />
            <button type="submit" className="btn btn-primary btn-sm" disabled={!isAdmin || busy !== null}>
              Apply override
            </button>
          </div>
        </form>

        {/* Channel Audit Log */}
        <section className="surface-card sv-stack">
          <div className="sv-section-head" style={{ marginBottom: 0 }}>
            <h4 className="sv-section-title">
              <FileText size={13} /> Channel audit log
            </h4>
            <div className="sv-row">
              <select
                className="select"
                style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                value={auditChannel}
                onChange={(e) => setAuditChannel(e.target.value)}
                aria-label="Select channel for audit log"
              >
                {channels.map((ch) => (
                  <option key={ch.name} value={ch.name}>
                    #{ch.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void loadAudit(auditChannel)}
                disabled={loadingAudit}
              >
                <RefreshCw size={12} />
              </button>
            </div>
          </div>

          {loadingAudit && auditEntries.length === 0 ? (
            <span className="sv-muted" style={{ fontSize: 12.5 }}>
              Loading audit entries…
            </span>
          ) : auditEntries.length === 0 ? (
            <span className="sv-muted" style={{ fontSize: 12.5 }}>
              No audit events recorded for #{auditChannel}.
            </span>
          ) : (
            <div className="sv-stack" style={{ gap: 6 }}>
              {auditEntries.map((entry, i) => (
                <div key={`${entry.at}-${i}`} className="staff-audit-row">
                  <div className="sv-row" style={{ gap: 8 }}>
                    <strong>{entry.actor}</strong>
                    <span className="badge">{entry.action}</span>
                    <span className="sv-muted">{entry.detail || entry.subject || ''}</span>
                  </div>
                  <span className="sv-faint sv-mono" style={{ fontSize: 11 }}>
                    {formatTime(entry.at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
