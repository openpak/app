import { embeddedStaff } from '../state/staffHandoff';
import { createDraftStore } from '../hooks/useSessionDraft';

// Keep private ticket text in memory. Clearing the session also invalidates
// setters captured by any requests still in flight.
export const ticketReplies = createDraftStore('');
export const ticketNotes = createDraftStore('');
export const ticketDraftStatus = createDraftStore('');
export function clearStaffDrafts() {
  ticketReplies.clear();
  ticketNotes.clear();
  ticketDraftStatus.clear();
}

export function canSpeakAsPakka(roles: string[]) {
  return embeddedStaff() && roles.some((role) => ['admin', 'developer', 'moderator'].includes(role));
}
