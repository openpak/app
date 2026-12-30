import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, RefreshCw, Send } from 'lucide-react';
import type { CommunityDM, CommunityThread, Friend } from '../api/types';
import { UserAvatar } from '../components/BrandIcons';
import { useApp } from '../state/AppContext';
import '../styles/shared-messages.css';

const label = (friend: Friend) => friend.display_name || friend.handle || friend.account_id;
// Snowflakes exceed Number.MAX_SAFE_INTEGER.
const compare = (a: string, b: string) => a.length - b.length || a.localeCompare(b);

export default function SharedMessages({ peer }: { peer?: string }) {
  const { client, friends, setRoute, subscribeLive, refreshDmsAndGroups } = useApp();
  const session = client.token;
  const [threads, setThreads] = useState<CommunityThread[]>([]);
  const [messages, setMessages] = useState<CommunityDM[]>([]);
  const newestFetched = useRef('');
  const historyWindow = useRef(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [reload, refresh] = useState(0);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [older, setOlder] = useState(false);
  const [paging, setPaging] = useState(false);
  const pending = useRef<{ body: string; nonce: string } | undefined>(undefined);
  const log = useRef<HTMLDivElement>(null);
  const pin = useRef(true);
  const [unseen, setUnseen] = useState('');
  const acknowledged = useRef('');
  const friend = friends.find((f) => f.account_id === peer);
  const byPeer = new Map(threads.map((t) => [t.peer, t]));
  const contacts = [...friends].sort(
    (a, b) =>
      compare(byPeer.get(b.account_id)?.last ?? '', byPeer.get(a.account_id)?.last ?? '') ||
      label(a).localeCompare(label(b)),
  );

  useEffect(() => {
    let active = true;
    let busy = false;
    let queued = false;
    const valid = () => active && session && session === client.token;
    async function load() {
      if (!valid() || document.hidden) return;
      if (busy) {
        queued = true;
        return;
      }
      queued = false;
      busy = true;
      try {
        if (peer) {
          const { messages: page } = await client.communityHistory(peer);
          if (!valid()) return;
          page.sort((a, b) => compare(a.id, b.id));
          // A whole page may have arrived while the app was in the background.
          // Only join pages when the previous server history still overlaps.
          const full = page.length === 30;
          const overlaps = full && page.some((m) => m.id === newestFetched.current);
          const previousLast = newestFetched.current;
          if (!pin.current && previousLast) {
            const reply = page.find((m) => !m.mine && compare(m.id, previousLast) > 0);
            if (reply) setUnseen(reply.id);
          }
          newestFetched.current = page.at(-1)?.id ?? '';
          if (!overlaps) {
            historyWindow.current++;
            setOlder(full);
          }
          setMessages((previous) => {
            const prefix = overlaps ? previous.filter((m) => compare(m.id, page[0].id) < 0) : [];
            return [...prefix, ...page];
          });
        } else {
          const result = await client.communityThreads();
          if (!valid()) return;
          setThreads(result.conversations);
        }
        setReady(true);
        setError(false);
      } catch {
        if (valid()) {
          setUnseen('');
          setMessages([]);
          setThreads([]);
          newestFetched.current = '';
          historyWindow.current++;
          setReady(false);
          setError(true);
        }
      } finally {
        busy = false;
        if (queued) void load();
      }
    }
    void load();
    const timer = window.setInterval(() => { if (!busy) void load(); }, peer ? 8000 : 30000);
    const stop = subscribeLive((event) => {
      if (event.kind === 'community-dm') void load();
    });
    document.addEventListener('visibilitychange', load);
    return () => {
      active = false;
      stop();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [client, session, peer, reload, subscribeLive]);

  function markRead() {
    const last = messages.at(-1)?.id;
    if (
      !peer ||
      !last ||
      document.hidden ||
      !pin.current ||
      session !== client.token ||
      compare(acknowledged.current, last) >= 0
    )
      return;
    acknowledged.current = last;
    void client
      .readCommunityDM(peer, last)
      .then(() => {
        if (session === client.token) void refreshDmsAndGroups();
      })
      .catch(() => {
        if (acknowledged.current === last) acknowledged.current = '';
      });
  }
  useLayoutEffect(() => {
    if (log.current && pin.current) {
      log.current.scrollTop = log.current.scrollHeight;
      setUnseen('');
    }
    markRead();
  }, [messages]);

  async function previousPage() {
    if (!peer || !messages.length || paging || session !== client.token) return;
    const windowId = historyWindow.current;
    setPaging(true);
    try {
      const first = messages[0].id;
      const { messages: page } = await client.communityHistory(peer, first);
      if (session !== client.token || windowId !== historyWindow.current) return;
      if (page.length) pin.current = false;
      setMessages((rows) =>
        rows[0]?.id === first ? [...page.sort((a, b) => compare(a.id, b.id)), ...rows] : rows,
      );
      setOlder(page.length === 30);
    } catch {
      if (session === client.token && windowId === historyWindow.current) setError(true);
    } finally {
      setPaging(false);
    }
  }

  async function send() {
    const body = draft.trim();
    if (!peer || !body || sending || !ready || session !== client.token) return;
    if (pending.current?.body !== body)
      pending.current = {
        body,
        nonce: Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
          n.toString(16).padStart(2, '0'),
        ).join(''),
      };
    setSending(true);
    setFailed(false);
    try {
      const { message } = await client.sendCommunityDM(peer, body, pending.current.nonce);
      if (session !== client.token) return;
      pending.current = undefined;
      pin.current = true;
      setMessages((rows) => [...rows.filter((m) => m.id !== message.id), message]);
      setDraft('');
      refresh((n) => n + 1);
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="shared-dms">
      <header>
        {peer && (
          <button className="icon-btn" aria-label="All messages" onClick={() => setRoute({ kind: 'dms' })}>
            <ArrowLeft />
          </button>
        )}
        <strong>{peer ? (friend ? label(friend) : 'Conversation') : 'Messages'}</strong>
        <button className="icon-btn" aria-label="Refresh messages" onClick={() => refresh((n) => n + 1)}>
          <RefreshCw size={18} />
        </button>
      </header>
      {error && <p role="alert">Couldn’t load Community messages. Try refreshing.</p>}
      {!ready && !error && <p role="status">Loading messages…</p>}
      {!peer ? (
        <div className="shared-contacts">
          <button className="btn btn-sm" onClick={() => setRoute({ kind: 'dms', legacy: true })}>
            Groups and older chats
          </button>
          {ready && !contacts.length && <p>Add a friend to start a conversation.</p>}
          {contacts.map((f) => (
            <button
              key={f.account_id}
              className="shared-contact"
              onClick={() => setRoute({ kind: 'dms', peer: f.account_id })}
            >
              <UserAvatar label={label(f)} url={f.avatar_url} size={38} />
              <strong>{label(f)}</strong>
              {byPeer.get(f.account_id)?.unread && <span>Unread</span>}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div
            role="log"
            className="shared-log"
            ref={log}
            onScroll={(e) => {
              const el = e.currentTarget;
              pin.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
              if (pin.current) setUnseen('');
              markRead();
            }}
          >
            {older && (
              <button disabled={paging} className="btn btn-sm" onClick={previousPage}>
                Earlier messages
              </button>
            )}
            {ready && !messages.length && <p>Start a conversation</p>}
            {messages.map((m) => (
              <article key={m.id} className={m.mine ? 'mine' : ''}>
                {m.body}
                {m.attachment && <div>[attachment]</div>}
                <time dateTime={m.timestamp}>
                  {new Date(m.timestamp).toLocaleString(undefined, {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </time>
              </article>
            ))}
          </div>
          {unseen && messages.some((m) => m.id === unseen) && (
            <button
              className="btn btn-sm shared-jump"
              onClick={() => {
                if (!log.current) return;
                pin.current = true;
                log.current.scrollTop = log.current.scrollHeight;
                setUnseen('');
                markRead();
              }}
            >
              New messages <ArrowDown size={16} aria-hidden="true" />
            </button>
          )}
          {failed && <p role="alert">Couldn’t confirm delivery. Your draft is still here.</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              aria-label="Message"
              placeholder="Message"
              rows={2}
              maxLength={2000}
              value={draft}
              disabled={sending || !ready}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="btn" aria-label="Send" disabled={sending || !ready || !draft.trim()}>
              <Send size={20} />
            </button>
          </form>
        </>
      )}
    </section>
  );
}
