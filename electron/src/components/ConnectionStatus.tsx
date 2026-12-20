import { useEffect, useState } from 'react';
import { CloudOff, Radio, RefreshCw } from 'lucide-react';
import { useApp } from '../state/AppContext';

export function ConnectionStatus() {
  const { liveConnected, t } = useApp();
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const connected = () => setOnline(true);
    const disconnected = () => setOnline(false);
    window.addEventListener('online', connected);
    window.addEventListener('offline', disconnected);
    return () => {
      window.removeEventListener('online', connected);
      window.removeEventListener('offline', disconnected);
    };
  }, []);

  const status = !online ? 'offline' : liveConnected ? 'live' : 'reconnecting';
  const Icon = !online ? CloudOff : liveConnected ? Radio : RefreshCw;
  const label = t(`connection.${status}`);
  return (
    <span role="status" title={label} className={`connection-status is-${status}`}>
      <Icon aria-hidden="true" size={15} />
      <span>{label}</span>
    </span>
  );
}
