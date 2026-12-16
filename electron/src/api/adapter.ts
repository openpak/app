import type { OpenPakClient } from './client';
import type { CatalogueGame } from './types';

export function createPanelApi(client: OpenPakClient, getCatalogue: () => CatalogueGame[]) {
  return async (command: string, data: any = {}): Promise<any> => {
    switch (command) {
      case 'catalogue': {
        const cached = getCatalogue();
        if (cached.length > 0) return { items: cached };
        return client.getCatalogue();
      }
      case 'friends':
        return client.getFriends();
      case 'player':
        return client.getPlayerCard(String(data.peer || ''));
      case 'lobbies':
        return client.getLobbies();
      case 'calendar': {
        const snap = await client.community({ action: 'list' });
        return { events: snap.events ?? [], offline: snap.offline ?? [] };
      }
      case 'community':
        return client.community(data || {});
      case 'verse':
        return client.verse(data || {});
      case 'news':
        return client.getNews();
      case 'messages':
        return client.getDmMessages(String(data.peer || ''), { sync: true });
      case 'sendMessage':
        return client.sendDm(String(data.peer || ''), {
          body: String(data.body || ''),
          nonce: data.nonce,
          reply_to: data.reply_to,
          filename: data.filename,
          attachment: data.attachment,
        });
      case 'readMessage':
        return client.markDmRead(String(data.peer || ''), Number(data.through || 0));
      case 'download_dm':
        return client.downloadDmAttachment(String(data.peer || ''), Number(data.message || 0));
      default:
        throw new Error(`Unsupported command: ${command}`);
    }
  };
}
