import type { AppRoute } from '../api/types';
import { platformBridge } from '../platform/bridge';

export const embeddedStaff = () => import.meta.env.VITE_LEGACY_STAFF === 'true';

// Only fixed workspace names cross origins. Staff signs in independently.
const sections = {
  'staff-chat': 'chat',
  tickets: 'inbox',
  alerts: 'operations',
  logs: 'activity',
  moderation: 'channels',
  roles: 'players',
} as const;

export function openStaff(tool?: Extract<AppRoute, { kind: 'staff' }>['tool']) {
  const section = tool && Object.prototype.hasOwnProperty.call(sections, tool) ? sections[tool] : '';
  return platformBridge.openExternal('https://staff.openpak.org/' + (section ? '#' + section : ''));
}
