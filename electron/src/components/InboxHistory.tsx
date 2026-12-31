import { useInterfaceText } from '../i18n/interfaceText';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state/AppContext';
import { sessionDmCache, sessionGroupCache, syncDmHistory } from '../state/dmSession';
import type { OpenPakClient } from '../api/client';
import type { PrivateGroupMessage } from '../api/types';

export async function fullGroupHistory(client: Pick<OpenPakClient, 'getGroupHistory'>, id: string, current: () => boolean) {
  const latest = await client.getGroupHistory(id);
  const messages = new Map<number, PrivateGroupMessage>();
  let page = latest;
  let before: number | undefined;
  while (current()) {
    for (const m of page.messages ?? []) if (!messages.has(m.id)) messages.set(m.id, m);
    if (!page.older) return { ...latest, older: undefined, messages: [...messages.values()].sort((a, b) => a.id - b.id) };
    if (before && page.older >= before) throw new Error('History cursor did not advance');
    before = page.older;
    page = await client.getGroupHistory(id, { before });
  }
  return null;
}

// Explicit opt-in because a large inbox may require many requests.
export function InboxHistory({ onLoaded }: { onLoaded: () => void }) {
  const ui = useInterfaceText();
  const { client, dmConversations, groups } = useApp();
  const generation = useRef(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => () => { generation.current++; }, []);

  async function load() {
    const run = ++generation.current;
    const token = client.token;
    const current = () => generation.current === run && !!token && client.token === token;
    const tasks = [
      ...dmConversations.map(({ peer }) => async () => {
        const previous = sessionDmCache.get(peer);
        const history = await syncDmHistory(client, peer, current, previous);
        if (history && current() && sessionDmCache.get(peer) === previous) sessionDmCache.set(peer, history);
      }),
      ...groups.filter((g) => g.joined && !g.unavailable).map(({ id }) => async () => {
        const history = await fullGroupHistory(client, id, current);
        if (history && current()) sessionGroupCache.set(id, history);
      }),
    ];
    setBusy(true);
    let failed = 0;
    for (const [index, task] of tasks.entries()) {
      if (!current()) return;
      setStatus(`Loading ${index + 1} of ${tasks.length}…`);
      try { await task(); } catch { failed++; }
      if (!current()) return;
      onLoaded();
    }
    setBusy(false);
    setStatus(failed ? `${failed} conversations unavailable. Results may be incomplete.` : 'History loaded. Showing up to 60 matches.');
  }

  return <div>
    <button className="btn btn-sm" type="button" onClick={() => {
      if (!busy) { void load(); return; }
      generation.current++;
      setStatus('Stopped. Searching loaded messages.');
      setBusy(false);
    }}>{busy ? ui("ui.Stop loading") : ui("ui.Load all conversations")}</button>
    <small role="status"> {status}</small>
  </div>;
}
