import type { DirectMessage, PrivateGroupHistory } from '../api/types';
import { createDraftStore } from '../hooks/useSessionDraft';
import type { PendingAttachment } from '../utils/messageAttachments';

// Session-scoped draft & loaded history caches (survives switching views)
export const sessionDrafts = createDraftStore('');
export const pendingSends = createDraftStore<boolean>(false);
export const attachments = createDraftStore<PendingAttachment | null>(null);
export const sessionDmCache = new Map<string, DirectMessage[]>();
export const sessionGroupCache = new Map<string, PrivateGroupHistory>();

export function clearDmSessionCaches(): void {
  sessionDrafts.clear();
  attachments.clear();
  pendingSends.clear();
  sessionDmCache.clear();
  sessionGroupCache.clear();
}
