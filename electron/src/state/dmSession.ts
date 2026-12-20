import { clearMessagePositions } from '../hooks/useMessageNavigation';
import { clearOutbox } from '../components/MessageOutbox';
import type { DirectMessage, PrivateGroupHistory } from '../api/types';
import { createDraftStore, createTextDrafts } from '../hooks/useSessionDraft';
import type { PendingAttachment } from '../utils/messageAttachments';

// Session-scoped draft & loaded history caches (survives switching views)
export const sessionDrafts = createTextDrafts('private');
export const attachments = createDraftStore<PendingAttachment | null>(null);
export const sessionDmCache = new Map<string, DirectMessage[]>();
export const sessionGroupCache = new Map<string, PrivateGroupHistory>();

export function clearDmSessionCaches(accountId?: string): void {
  sessionDrafts.clear(accountId);
  attachments.clear();
  clearOutbox();
  clearMessagePositions();
  sessionDmCache.clear();
  sessionGroupCache.clear();
}

export function appendDmDraft(accountId: string, peer: string, text: string) {
  sessionDrafts.append(accountId, 'dm:' + peer, text);
}

// Sync pages are ordered by revision, not by the message IDs displayed in chat.
export async function syncDmHistory(
  client: Pick<import('../api/client').OpenPakClient, 'getDmMessages'>,
  peer: string,
  current: () => boolean,
  previous: DirectMessage[] = [],
) {
  const messages = new Map(previous.map((message) => [message.id, message]));
  let after = previous.reduce((cursor, message) => Math.max(cursor, message.revision ?? message.id), 0);
  while (current()) {
    const { messages: page = [] } = await client.getDmMessages(peer, { sync: true, ...(after ? { after } : {}) });
    if (!current()) return null;
    const start = after;
    for (const message of page) {
      const revision = message.revision ?? message.id;
      const prior = messages.get(message.id);
      if (!prior || (prior.revision ?? prior.id) <= revision) messages.set(message.id, message);
      after = Math.max(after, revision);
    }
    if (page.length < 200 || after <= start) break;
  }
  return Array.from(messages.values()).sort((a, b) => a.id - b.id);
}
