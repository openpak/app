import { AndroidAppDistribution, platformBridge } from './bridge';

// Community authenticates independently. No intent URL, account or token goes here.
export async function openCommunityInbox() {
  if (platformBridge.platform() === 'android') {
    try {
      await AndroidAppDistribution.openCommunityInbox();
      return;
    } catch {
      // The app may be absent, disabled or running an older native bridge.
    }
  }
  await platformBridge.openExternal('https://community.openpak.org/channels/@me');
}
