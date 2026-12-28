import { platformBridge } from './bridge';

// Community authenticates independently. No intent URL, account or token goes here.
export const openCommunityInbox = () =>
  platformBridge.openExternal('https://community.openpak.org/channels/@me');
