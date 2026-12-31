import { useInterfaceText } from '../i18n/interfaceText';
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
  const ui = useInterfaceText();
  const { client, friends, setRoute, subscribeLive, refreshDmsAndGroups } = useApp();
  const session = client.token;
  const [threads, setThreads] = useState<CommunityThread[]>([]);
  const [messages, setMessages] = useState<CommunityDM[]>([]);
  const newestFetched = useRef('');
  const historyWindow = useRef(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [reload, refresh] = useState(0);
  const outbox = client.communityOutbox;
  const [attempt, setAttempt] = useState(() => peer ? outbox.get(peer) : undefined);
  const [draft, setDraft] = useState(attempt?.body ?? '');
  const sending = !!attempt && !attempt.failed;
  const failed = attempt?.failed;
  const [older, setOlder] = useState(false);
  const [paging, setPaging] = useState(false);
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

  // Reattach to the original request when returning to a conversation.
  useEffect(() => {
    if (!attempt || attempt.failed) return;
    let active = true;
    void attempt.delivery.then(
      ({ message }) => {
        if (!active || session !== client.token) return;
        pin.current = true;
        setMessages((rows) =>
          [...rows.filter((m) => m.id !== message.id), message].sort((a, b) => compare(a.id, b.id)),
        );
        setDraft('');
        setAttempt(undefined);
        refresh((n) => n + 1);
      },
      () => {
        if (active && session === client.token) setAttempt({ ...attempt, failed: true });
      },
    );
    return () => { active = false; };
  }, [attempt, client, session]);

  function send() {
    const body = draft.trim();
    if (!peer || !body || !ready || !session || session !== client.token) return;
    const previous = outbox.get(peer);
    if (previous && !previous.failed) return;
    const nonce = previous?.body === body ? previous.nonce :
      Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
    const delivery = client.sendCommunityDM(peer, body, nonce);
    const next = { body, nonce, delivery, failed: false };
    outbox.set(peer, next);
    setAttempt(next);
    // Settle even if the player switches chats before the response arrives.
    void delivery.then(
      () => { if (outbox.get(peer) === next) outbox.delete(peer); },
      () => { if (outbox.get(peer) === next) outbox.set(peer, { ...next, failed: true }); },
    );
  }

  return (
    <section className="shared-dms">
      <header>
        {peer && (
          <button className="icon-btn" aria-label={ui("ui.All messages")} onClick={() => setRoute({ kind: 'dms' })}>
            <ArrowLeft />
          </button>
        )}
        <strong>{peer ? (friend ? label(friend) : ui("ui.Conversation")) : ui("ui.Messages")}</strong>
        <button className="icon-btn" aria-label={ui("ui.Refresh messages")} onClick={() => refresh((n) => n + 1)}>
          <RefreshCw size={18} />
        </button>
      </header>
      {error && <p role="alert">{ui("ui.Couldn’t load Community messages. Try refreshing.")}</p>}
      {!ready && !error && <p role="status">{ui("ui.Loading messages…")}</p>}
      {!peer ? (
        <div className="shared-contacts">
          <button className="btn btn-sm" onClick={() => setRoute({ kind: 'dms', legacy: true })}>
            {ui("ui.Groups and older chats")}
          </button>
          {ready && !contacts.length && <p>{ui("ui.Add a friend to start a conversation.")}</p>}
          {contacts.map((f) => (
            <button
              key={f.account_id}
              className="shared-contact"
              onClick={() => setRoute({ kind: 'dms', peer: f.account_id })}
            >
              <UserAvatar label={label(f)} url={f.avatar_url} size={38} />
              <strong>{label(f)}</strong>
              {byPeer.get(f.account_id)?.unread && <span>{ui("ui.Unread")}</span>}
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
                {ui("ui.Earlier messages")}
              </button>
            )}
            {ready && !messages.length && <p>{ui("ui.Start a conversation")}</p>}
            {messages.map((m) => (
              <article key={m.id} className={m.mine ? 'mine' : ''}>
                {m.body}
                {m.attachment && <div>{ui("ui.[attachment]")}</div>}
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
              {ui("ui.New messages")} <ArrowDown size={16} aria-hidden="true" />
            </button>
          )}
          {sending && <p role="status">{ui("ui.Sending…")}</p>}
          {failed && (
            <div className="shared-retry" role="alert">
              {ui("ui.Couldn’t confirm delivery. Check the conversation before retrying.")}
              <button type="button" className="btn btn-sm" onClick={() => {
                if (peer && session === client.token) outbox.delete(peer);
                setAttempt(undefined);
                setDraft('');
              }}>{ui("ui.Discard draft")}</button>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              aria-label={ui("ui.Message")}
              placeholder={ui("ui.Message")}
              rows={2}
              maxLength={2000}
              value={draft}
              disabled={sending || !ready}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button className="btn" aria-label={failed && attempt.body === draft.trim() ? ui("ui.Retry send") : ui("ui.Send")} disabled={sending || !ready || !draft.trim()}>
              {failed && attempt.body === draft.trim() ? ui("ui.Retry") : <Send size={20} />}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
