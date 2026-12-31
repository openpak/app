import { useInterfaceText } from '../i18n/interfaceText';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bug,
  Check,
  CheckCircle2,
  CircleDot,
  Copy,
  Hash,
  Inbox,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { SectionTabs } from '../components/IonUI';
import type { PlayerTicket } from '../api/types';
import { PakkaBadge, UserAvatar } from '../components/BrandIcons';
import { useContextMenu } from '../components/ContextMenu';
import { FormattedText } from '../components/RichMessage';
import { TicketAttachmentPreview } from '../components/TicketAttachmentPreview';
import { useAutoResizeTextarea } from '../hooks/useAutoResizeTextarea';
import { platformBridge } from '../platform/bridge';
import './staff_voice.css';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MiB
const DEFAULT_CATEGORIES = ['app', 'network', 'switch', 'wiiu-3ds', 'emulator', 'account', 'other'];

const CATEGORY_LABELS: Record<string, string> = {
  account: 'Account & login',
  network: 'Network & services',
  'wii-ds': 'Wii / DS',
  'wiiu-3ds': 'Wii U / 3DS',
  switch: 'Nintendo Switch',
  ps3: 'PlayStation 3',
  ps4: 'PlayStation 4',
  ps5: 'PlayStation 5',
  xbox: 'Xbox',
  xbox360: 'Xbox 360',
  emulator: 'Emulators (Harbor / Quay / Marina)',
  saves: 'Cloud saves',
  app: 'OpenPak app',
  other: 'Other',
};

function labelCategory(cat: string): string {
  return CATEGORY_LABELS[cat.toLowerCase()] ?? cat;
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

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function isBugTicket(t: PlayerTicket): boolean {
  return /^\[bug\]/i.test(t.subject.trim()) || /bug/i.test(t.category);
}

export function SupportTicketsView({ mode = 'support' }: { mode?: 'support' | 'bugs' }) {
  const ui = useInterfaceText();
  const { client, account, channels, clearChannelUnread, refreshCommunity } = useApp();
  const contextMenu = useContextMenu();
  const isBugs = mode === 'bugs';
  const bugsUnread = Boolean(
    isBugs && channels.some((c) => c.name === 'bugs' && (c.unread || (c.unread_count ?? 0) > 0)),
  );

  const [tickets, setTickets] = useState<PlayerTicket[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [attachmentsAllowed, setAttachmentsAllowed] = useState(true);

  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<PlayerTicket | null>(null);
  const [creatingNew, setCreatingNew] = useState<boolean>(isBugs);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New ticket form state
  const [newCategory, setNewCategory] = useState(isBugs ? 'app' : DEFAULT_CATEGORIES[0]);
  const [newSubject, setNewSubject] = useState('');
  const [checking, setChecking] = useState(false);
  const [suggestion, setSuggestion] = useState<{draft: string; answer: string}>();
  const [newBody, setNewBody] = useState('');
  const draft = JSON.stringify([newSubject, newCategory, newBody]);
  const checkGuide = async () => {
    setChecking(true);
    try {
      const result = await client.suggestTicket({subject: newSubject.trim(), category: newCategory, message: newBody.trim()});
      setSuggestion({draft, answer: result.answer || 'No guide found. You can send this to support.'});
    } catch {
      setSuggestion({draft, answer: 'Guide check unavailable. You can still send this to support.'});
    } finally {
      setChecking(false);
    }
  };
  const [newFile, setNewFile] = useState<File | null>(null);
  const [submittingNew, setSubmittingNew] = useState(false);
  const newFileInputRef = useRef<HTMLInputElement | null>(null);

  // Reply composer state
  const [replyBody, setReplyBody] = useState('');
  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  useAutoResizeTextarea(replyTextareaRef, replyBody, { minHeight: 44, maxHeight: 110 });
  const [replyFile, setReplyFile] = useState<File | null>(null);
  const [sendingReply, setSendingReply] = useState(false);
  const replyFileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyTicketText = useCallback((key: string, text: string) => {
    if (!text) return;
    void platformBridge.copyText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1500);
  }, []);

  useEffect(() => {
    setSelectedId(null);
    setSelectedTicket(null);
    setCreatingNew(isBugs);
    setError(null);
  }, [isBugs]);

  useEffect(() => {
    if (!bugsUnread) return;
    clearChannelUnread('bugs');
    void client
      .community({ action: 'read', channel: 'bugs', post: 0 })
      .then(() => refreshCommunity())
      .catch(() => {});
  }, [bugsUnread, clearChannelUnread, client, refreshCommunity]);

  const loadTickets = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const res = await client.getPlayerTickets();
      const list = res.tickets ?? [];
      const cats = res.categories?.length ? res.categories : DEFAULT_CATEGORIES;
      setTickets(list);
      setCategories(cats);
      setNewCategory((prev) => {
        if (cats.includes(prev)) return prev;
        if (isBugs) {
          const preferred = cats.find((c) => /bug|app|emulator|network/i.test(c));
          if (preferred) return preferred;
        }
        return cats[0];
      });
      setAttachmentsAllowed(res.attachments !== false);
    } catch (err: any) {
      setError(err?.message || 'Could not load your tickets.');
    } finally {
      setLoadingList(false);
    }
  }, [client, isBugs]);

  const loadTicketDetail = useCallback(
    async (id: number) => {
      setLoadingThread(true);
      setError(null);
      try {
        const t = await client.getPlayerTicket(id);
        setSelectedTicket(t);
      } catch (err: any) {
        setError(err?.message || 'Could not load ticket conversation.');
      } finally {
        setLoadingThread(false);
      }
    },
    [client],
  );

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    if (creatingNew || selectedId === null) {
      if (selectedId === null) setSelectedTicket(null);
      return;
    }
    void loadTicketDetail(selectedId);
  }, [creatingNew, loadTicketDetail, selectedId]);

  const scopedTickets = useMemo(() => {
    const base = isBugs ? tickets.filter(isBugTicket) : tickets;
    if (statusFilter === 'open') return base.filter((t) => t.status !== 'closed');
    if (statusFilter === 'closed') return base.filter((t) => t.status === 'closed');
    return base;
  }, [isBugs, statusFilter, tickets]);

  const counts = useMemo(() => {
    const base = isBugs ? tickets.filter(isBugTicket) : tickets;
    return {
      all: base.length,
      open: base.filter((t) => t.status !== 'closed').length,
      closed: base.filter((t) => t.status === 'closed').length,
    };
  }, [isBugs, tickets]);

  const validateFile = (file: File | null | undefined, onValid: (f: File | null) => void) => {
    if (!file) {
      onValid(null);
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError(ui("ui.Attachments must be 10 MiB or smaller."));
      onValid(null);
      return;
    }
    setError(null);
    onValid(file);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawSubject = newSubject.trim();
    const message = newBody.trim();
    if (!rawSubject || !message || submittingNew) return;
    const subject =
      isBugs && !/^\[bug\]/i.test(rawSubject) ? `[Bug] ${rawSubject}` : rawSubject;

    setSubmittingNew(true);
    setError(null);
    try {
      const created = (await client.createPlayerTicket({
        subject,
        category: newCategory,
        message,
        file: newFile ?? undefined,
      })) as PlayerTicket | { id?: number; ticket?: PlayerTicket };

      setNewSubject('');
      setNewBody('');
      setNewFile(null);
      if (newFileInputRef.current) newFileInputRef.current.value = '';
      setCreatingNew(false);

      const createdId =
        typeof (created as PlayerTicket)?.id === 'number'
          ? (created as PlayerTicket).id
          : (created as { ticket?: PlayerTicket })?.ticket?.id ?? null;

      await loadTickets();
      if (createdId !== null) {
        setSelectedId(createdId);
        await loadTicketDetail(createdId);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not submit ticket.');
    } finally {
      setSubmittingNew(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim() || sendingReply) return;
    setSendingReply(true);
    setError(null);
    try {
      await client.replyPlayerTicket(selectedTicket.id, replyBody.trim(), replyFile ?? undefined);
      setReplyBody('');
      setReplyFile(null);
      if (replyFileInputRef.current) replyFileInputRef.current.value = '';
      await Promise.all([loadTicketDetail(selectedTicket.id), loadTickets()]);
    } catch (err: any) {
      setError(err?.message || 'Could not send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const playerLabel = account?.handle ? `@${account.handle}` : account?.display_name || 'You';

  // ── View 1: Ticket Thread Detail ────────────────────────────────────────────
  if (selectedId !== null && !creatingNew) {
    return (
      <div className="view-page">
        <section className="staff-detail-pane" style={{ flex: 1 }}>
          <div className="staff-detail-header">
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setSelectedId(null);
                setSelectedTicket(null);
              }}
            >
              <ArrowLeft size={13} /> {ui("ui.Back")}
            </button>

            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 className="staff-detail-title">
                {selectedTicket ? `#${selectedTicket.id} · ${selectedTicket.subject}` : `Ticket #${selectedId}`}
              </h2>
              {selectedTicket && (
                <div className="sv-row" style={{ fontSize: 12 }}>
                  <span className="badge">{labelCategory(selectedTicket.category)}</span>
                  <span
                    className={`badge ${
                      selectedTicket.status === 'open'
                        ? 'badge-teal'
                        : selectedTicket.status === 'waiting'
                          ? 'badge-warn'
                          : ''
                    }`}
                  >
                    {selectedTicket.status}
                  </span>
                  <span className="sv-faint">{ui("ui.Updated")} {formatTime(selectedTicket.updated_at)}</span>
                </div>
              )}
            </div>

            {selectedTicket && (selectedTicket.thread?.length ?? 0) > 0 && (
              <button
                type="button"
                className={`icon-btn ticket-msg-copy-btn${copiedKey === `thread:${selectedTicket.id}` ? ' is-copied' : ''}`}
                onClick={() => {
                  const transcript = (selectedTicket.thread ?? [])
                    .map((m) => {
                      const author = m.from !== 'player' && m.from !== 'you' ? (m.sender || 'Pakka') : playerLabel;
                      return `[${author}] ${m.body}`;
                    })
                    .join('\n\n');
                  copyTicketText(`thread:${selectedTicket.id}`, `#${selectedTicket.id} ${selectedTicket.subject}\n\n${transcript}`);
                }}
                title={copiedKey === `thread:${selectedTicket.id}` ? ui("ui.Copied") : ui("ui.Copy full thread")}
                aria-label={ui("ui.Copy full thread")}
              >
                {copiedKey === `thread:${selectedTicket.id}` ? <Check size={14} /> : <Copy size={14} />}
              </button>
            )}

            <button
              type="button"
              className="icon-btn"
              onClick={() => void loadTicketDetail(selectedId)}
              title={ui("ui.Refresh thread")}
              aria-label={ui("ui.Refresh thread")}
            >
              <RefreshCw size={14} />
            </button>
          </div>

          {error && (
            <div style={{ padding: '10px 16px 0' }}>
              <div className="sv-banner is-error">
                <span>{error}</span>
                <button type="button" className="icon-btn" onClick={() => setError(null)} aria-label={ui("ui.Dismiss")}>
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {loadingThread && !selectedTicket ? (
            <div className="empty-state">
              <p>{ui("ui.Loading ticket…")}</p>
            </div>
          ) : !selectedTicket ? (
            <div className="empty-state">
              <Inbox size={24} />
              <strong>{ui("ui.Ticket unavailable")}</strong>
            </div>
          ) : (
            <>
              <div className="staff-thread-scroll">
                {(selectedTicket.thread ?? []).map((msg) => {
                  const isStaffReply = msg.from !== 'player' && msg.from !== 'you';
                  const msgKey = `msg:${msg.id}`;
                  const isCopied = copiedKey === msgKey;
                  const transcript = (selectedTicket.thread ?? [])
                    .map((m) => {
                      const author = m.from !== 'player' && m.from !== 'you' ? (m.sender || 'Pakka') : playerLabel;
                      return `[${author}] ${m.body}`;
                    })
                    .join('\n\n');
                  return (
                    <article
                      key={msg.id}
                      className={`ticket-msg ${isStaffReply ? 'is-pakka' : ''}`}
                      onContextMenu={(e) => {
                        contextMenu.open(e, [
                          ...(msg.body
                            ? [
                                {
                                  id: 'ticket-copy-msg',
                                  label: 'Copy message',
                                  icon: <Copy size={14} />,
                                  onSelect: () => copyTicketText(msgKey, msg.body),
                                },
                              ]
                            : []),
                          {
                            id: 'ticket-copy-thread',
                            label: 'Copy full thread',
                            icon: <Copy size={14} />,
                            onSelect: () =>
                              copyTicketText(
                                `thread:${selectedTicket.id}`,
                                `#${selectedTicket.id} ${selectedTicket.subject}\n\n${transcript}`,
                              ),
                          },
                          {
                            id: 'ticket-copy-id',
                            label: `Copy ticket #${selectedTicket.id}`,
                            icon: <Hash size={14} />,
                            onSelect: () => copyTicketText(`id:${selectedTicket.id}`, `#${selectedTicket.id}`),
                          },
                        ]);
                      }}
                    >
                      <div className="ticket-msg-head">
                        {isStaffReply && msg.sender && msg.sender !== 'Pakka' ? <strong>{msg.sender}</strong> : isStaffReply ? (
                          <>
                            <UserAvatar label={ui("ui.Pakka")} size={22} isPakka />
                            <strong>{ui("ui.Pakka")}</strong>
                            <PakkaBadge />
                          </>
                        ) : (
                          <>
                            <UserAvatar label={playerLabel} url={account?.avatar_url} size={22} />
                            <strong>{playerLabel}</strong>
                          </>
                        )}
                        <span className="sv-spacer" />
                        <span className="sv-faint" style={{ fontSize: 11.5 }}>
                          {formatTime(msg.created_at)}
                        </span>
                        {msg.body && (
                          <button
                            type="button"
                            className={`icon-btn ticket-msg-copy-btn${isCopied ? ' is-copied' : ''}`}
                            title={isCopied ? ui("ui.Copied") : ui("ui.Copy message")}
                            aria-label={isCopied ? ui("ui.Copied") : ui("ui.Copy message")}
                            onClick={() => copyTicketText(msgKey, msg.body)}
                          >
                            {isCopied ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        )}
                      </div>

                      <div className="ticket-msg-body">
                        <FormattedText text={msg.body} />
                      </div>

                      {msg.attachment && (
                        <TicketAttachmentPreview attachment={msg.attachment} />
                      )}
                    </article>
                  );
                })}
              </div>

              <form className="ticket-composer" onSubmit={(e) => void handleSendReply(e)}>
                {selectedTicket.status === 'closed' && (
                  <span className="sv-muted" style={{ fontSize: 12.5 }}>
                    {ui("ui.Still need help? Reply here to reopen this ticket for the support team.")}
                  </span>
                )}
                <textarea
                  ref={replyTextareaRef}
                  className="textarea"
                  rows={3}
                  placeholder={ui("ui.Reply to OpenPak support…")}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                />
                <div className="sv-row">
                  {attachmentsAllowed && (
                    <>
                      <input
                        ref={replyFileInputRef}
                        type="file"
                        onChange={(e) => validateFile(e.target.files?.[0], setReplyFile)}
                        style={{ display: 'none' }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => replyFileInputRef.current?.click()}
                      >
                        <Paperclip size={13} /> {ui("ui.Attach")}
                      </button>
                      {replyFile && (
                        <span className="support-file-pill">
                          <Paperclip size={12} />
                          <span>
                            {replyFile.name} ({formatSize(replyFile.size)})
                          </span>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 18, height: 18 }}
                            onClick={() => {
                              setReplyFile(null);
                              if (replyFileInputRef.current) replyFileInputRef.current.value = '';
                            }}
                            aria-label={ui("ui.Remove attachment")}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      )}
                    </>
                  )}
                  <span className="sv-spacer" />
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={!replyBody.trim() || sendingReply}
                  >
                    <Send size={13} /> {sendingReply ? ui("ui.Sending…") : selectedTicket.status === 'closed' ? ui("ui.Reply and reopen") : ui("ui.Send reply")}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    );
  }

  // ── View 2 & 3: Layered Toolbar + (New Ticket Form OR Ticket Inbox List) ───
  return (
    <div className="view-page">
      <div className="staff-detail-pane" style={{ flex: 1 }}>
        <div className="view-toolbar">
          {isBugs ? (
            <SectionTabs
              ariaLabel="Bug reports"
              value={creatingNew ? 'new' : 'mine'}
              onChange={(v) => {
                setCreatingNew(v === 'new');
                setError(null);
              }}
              items={[
                { value: 'new', label: 'Report a bug', icon: <Bug size={13} /> },
                { value: 'mine', label: 'My bug tickets', icon: <Inbox size={13} />, badge: counts.all, badgeTone: 'neutral' },
              ]}
            />
          ) : creatingNew ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setCreatingNew(false);
                setError(null);
              }}
            >
              <ArrowLeft size={13} /> {ui("ui.Back to tickets")}
            </button>
          ) : (
            <SectionTabs
              ariaLabel="Ticket filter"
              value={statusFilter}
              onChange={setStatusFilter}
              items={[
                { value: 'all', label: 'All', icon: <Inbox size={13} />, badge: counts.all, badgeTone: 'neutral' },
                { value: 'open', label: 'Open', icon: <CircleDot size={13} />, badge: counts.open, badgeTone: counts.open > 0 ? 'accent' : 'neutral' },
                { value: 'closed', label: 'Closed', icon: <CheckCircle2 size={13} />, badge: counts.closed, badgeTone: 'neutral' },
              ]}
            />
          )}

          <span className="sv-spacer" />

          {!isBugs && !creatingNew && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setCreatingNew(true);
                setError(null);
              }}
            >
              <Plus size={13} /> {ui("ui.New ticket")}
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={() => void loadTickets()}
            disabled={loadingList}
            title={ui("ui.Refresh")}
            aria-label={ui("ui.Refresh tickets")}
          >
            <RefreshCw size={14} />
          </button>
        </div>

        <div className="view-scroll">
          <div className="view-narrow sv-stack">
            {error && (
              <div className="sv-banner is-error">
                <span>{error}</span>
                <button type="button" className="icon-btn" onClick={() => setError(null)} aria-label={ui("ui.Dismiss")}>
                  <X size={14} />
                </button>
              </div>
            )}

            {creatingNew ? (
              <form className="surface-card sv-stack" onSubmit={(e) => void handleCreateTicket(e)}>
                <div className="sv-row">
                  <div>
                    <h2 className="staff-detail-title">
                      {isBugs ? ui("ui.Report a bug") : ui("ui.New support ticket")}
                    </h2>
                    <p className="sv-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                      {isBugs
                        ? ui("ui.Opens a private bug ticket with OpenPak staff. Updates appear here.")
                        : ui("ui.Private conversation with OpenPak staff.")}
                    </p>
                  </div>
                </div>

                <div className="voice-field">
                  <label htmlFor="support-category">{isBugs ? ui("ui.Affected area") : ui("ui.Category")}</label>
                  <select
                    id="support-category"
                    className="select"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {labelCategory(cat)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="voice-field">
                  <label htmlFor="support-subject">{isBugs ? ui("ui.Bug summary") : ui("ui.Subject")}</label>
                  <input
                    id="support-subject"
                    type="text"
                    className="input"
                    placeholder={
                      isBugs
                        ? 'e.g. Crash when joining a Splatoon 3 lobby on Harbor'
                        : ui("ui.Short summary of your issue")
                    }
                    maxLength={140}
                    required
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                  />
                </div>

                <div className="voice-field">
                  <label htmlFor="support-description">
                    {isBugs ? ui("ui.Steps to reproduce & details") : ui("ui.Description")}
                  </label>
                  <textarea
                    id="support-description"
                    className="textarea"
                    rows={6}
                    placeholder={
                      isBugs
                        ? ui("ui.What happened, what you expected, console/emulator version, and error codes…")
                        : ui("ui.Include your console or emulator, game title, error code, and steps to reproduce…")
                    }
                    required
                    value={newBody}
                    onChange={(e) => setNewBody(e.target.value)}
                  />
                </div>

                {!isBugs && <div className="voice-field">
                  <button type="button" className="btn btn-sm" disabled={checking || !newSubject.trim() || !newBody.trim()} onClick={checkGuide}>
                    {checking ? ui("ui.Checking…") : ui("ui.Check for a guide before sending")}
                  </button>
                  {suggestion?.draft === draft && <div role="status">
                    <FormattedText text={suggestion.answer} />
                    <button type="button" className="btn btn-sm" onClick={() => {
                      setNewBody(newBody + '\n\nWhat I tried: \nWhat happened: ');
                      document.getElementById('support-description')?.focus();
                    }}>{ui("ui.Still need help? Add what you tried")}</button>
                  </div>}
                </div>}

                {attachmentsAllowed && (
                  <div className="voice-field">
                    <label htmlFor="support-file">
                      {isBugs ? ui("ui.Log or screenshot (optional, max 10 MiB)") : ui("ui.Attachment (optional, max 10 MiB)")}
                    </label>
                    <div className="sv-row">
                      <input
                        ref={newFileInputRef}
                        id="support-file"
                        type="file"
                        onChange={(e) => validateFile(e.target.files?.[0], setNewFile)}
                        style={{ display: 'none' }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => newFileInputRef.current?.click()}
                      >
                        <Paperclip size={13} /> {ui("ui.Choose file")}
                      </button>
                      {newFile && (
                        <span className="support-file-pill">
                          <Paperclip size={12} />
                          <span>
                            {newFile.name} ({formatSize(newFile.size)})
                          </span>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 18, height: 18 }}
                            onClick={() => {
                              setNewFile(null);
                              if (newFileInputRef.current) newFileInputRef.current.value = '';
                            }}
                            aria-label={ui("ui.Remove attachment")}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="sv-row">
                  <span className="sv-spacer" />
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!newSubject.trim() || !newBody.trim() || submittingNew}
                  >
                    <Send size={14} />{' '}
                    {submittingNew ? ui("ui.Submitting…") : isBugs ? ui("ui.Submit bug ticket") : ui("ui.Submit ticket")}
                  </button>
                </div>
              </form>
            ) : loadingList && scopedTickets.length === 0 ? (
              <div className="empty-state" style={{ minHeight: 240 }}>
                <p>{ui("ui.Loading tickets…")}</p>
              </div>
            ) : scopedTickets.length === 0 ? (
              <div className="empty-state" style={{ minHeight: 260 }}>
                {isBugs ? <Bug size={24} style={{ color: 'var(--teal)' }} /> : <Inbox size={24} />}
                <strong>{isBugs ? ui("ui.No bug tickets yet") : ui("ui.No support tickets yet")}</strong>
                <p>
                  {isBugs
                    ? ui("ui.Submit a private bug ticket and track staff replies here.")
                    : ui("ui.Open a private ticket whenever you need account or connection help.")}
                </p>
              </div>
            ) : (
              <div className="staff-ticket-list">
                {scopedTickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="staff-ticket-row"
                    onClick={() => {
                      setCreatingNew(false);
                      setSelectedId(t.id);
                    }}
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
                        <span className="badge">{labelCategory(t.category)}</span>
                      </div>
                    </div>
                    <span className="sv-faint" style={{ fontSize: 11.5, flexShrink: 0 }}>
                      {formatTime(t.updated_at)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
