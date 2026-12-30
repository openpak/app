import { useEffect, useState } from 'react';
import { MessagesSquare, X } from 'lucide-react';
import { openCommunityInbox } from '../platform/communityInbox';
import { useApp } from '../state/AppContext';

export function CommunityInbox() {
  const { account, client, prefs, presenceMode, route, setRoute, subscribeLive } = useApp();
  const enabled = prefs.desktopNotifications && presenceMode !== 'dnd';
  const session = client.token;
  const [notice, setNotice] = useState(false);
  useEffect(() => {
    setNotice(false);
    if (!enabled || !account || !session) return;
    return subscribeLive((event) => {
      if (event.kind === 'community-dm' && session === client.token && !document.hidden) {
        setNotice(true);
      }
    });
  }, [enabled, account?.account_id, session, client, subscribeLive]);

  const inbox = route.kind === 'dms' && !route.peer && !route.groupId;
  if (!account || !session || (!inbox && !notice)) return null;
  return (
    <div className="cp-community-inbox" role="status">
      <button className="btn btn-sm" onClick={() => {
        setNotice(false);
        if (notice) setRoute({ kind: 'dms' });
        else void openCommunityInbox();
      }}>
        <MessagesSquare size={18} />
        {notice ? 'New Community message · Open inbox' : 'Open full Community app'}
      </button>
      {notice && (
        <button className="icon-btn" aria-label="Dismiss Community alert" onClick={() => setNotice(false)}>
          <X size={18} />
        </button>
      )}
    </div>
  );
}
