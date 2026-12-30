import { useEffect, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';
import { Keyboard } from '@capacitor/keyboard';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useApp } from '../state/AppContext';
import { appendDmDraft } from '../state/dmSession';
import { AndroidAppDistribution, platformBridge } from '../platform/bridge';
import { bindPush, disablePush, enablePush, pushStatus, subscribePush } from '../platform/mobilePush';
import { localRoute } from '../platform/notificationRoutes';
import type { AppRoute } from '../api/types';

export function MobilePushSetting() {
  const { client, t } = useApp();
  const status = useSyncExternalStore(subscribePush, pushStatus);
  if (status === 'unavailable') return null;
  return (
    <div>
      <label className="mobile-push-setting">
        {t('mobile.push')}
        <input type="checkbox" checked={status === 'on' || status === 'pending'}
          disabled={status === 'pending'}
          onChange={(e) => void (e.target.checked ? enablePush() : disablePush(client))} />
      </label>
      {status === 'error' && (
        <div role="alert">
          {t('mobile.pushFailed')}
          <button type="button" className="btn btn-sm" onClick={() => void disablePush(client)}>{t('common.cancel')}</button>
        </div>
      )}
    </div>
  );
}

export function MobileIntegration({ setYouOpen }: { setYouOpen: Dispatch<SetStateAction<boolean>> }) {
  const { account, client, friends, dmConversations, setRoute, setPreferencesOpen, t } = useApp();
  const owner = account?.account_id;
  const [shared, setShared] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  function navigate(route: AppRoute) {
    setYouOpen(false);
    setPreferencesOpen(false);
    setRoute(route);
    void platformBridge.hapticTap();
  }

  useEffect(() => {
    if (!owner) return;
    let active = true;
    const unbindPush = bindPush(client, owner, navigate);
    const listeners = [
      LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
        const route = localRoute(notification.extra, owner, true);
        if (active && route) navigate(route);
      }),
      Keyboard.addListener('keyboardDidShow', () => {
        if (!active) return;
        document.documentElement.classList.add('native-keyboard');
        document.activeElement?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }),
      Keyboard.addListener('keyboardDidHide', () => document.documentElement.classList.remove('native-keyboard')),
    ];
    if (platformBridge.platform() === 'android') {
      listeners.push(AndroidAppDistribution.addListener('sharedText', ({ text }) => {
        if (active && typeof text === 'string' && text.trim() && text.length <= 4096) setShared(text);
      }));
    }
    const handles = listeners.map((listener) => listener.catch(() => null));
    return () => {
      active = false;
      unbindPush();
      handles.forEach((handle) => void handle.then((h) => h?.remove()).catch(() => {}));
      document.documentElement.classList.remove('native-keyboard');
    };
  }, [client, owner, setPreferencesOpen, setRoute, setYouOpen]);

  useEffect(() => {
    if (shared) dialog.current?.showModal();
  }, [shared]);

  if (!shared || !owner) return null;
  const peers = new Map<string, string>();
  for (const dm of dmConversations) peers.set(dm.peer, dm.handle || dm.display_name || dm.peer);
  for (const f of friends) peers.set(f.account_id, f.handle || f.display_name || f.account_id);

  return (
    <dialog ref={dialog} className="mobile-share" aria-labelledby="share-title" onCancel={() => setShared('')}>
      <h2 id="share-title">{t('mobile.shareDraft')}</h2>
      <p dir="auto">{shared}</p>
      <div className="mobile-share-list">
        {Array.from(peers, ([peer, label]) => (
          <button type="button" key={peer} className="btn" onClick={() => {
            appendDmDraft(owner, peer, shared);
            setShared('');
            navigate({ kind: 'dms', peer });
          }}>{label}</button>
        ))}
        {!peers.size && <span>{t('mobile.noRecipients')}</span>}
      </div>
      <button type="button" className="btn" onClick={() => setShared('')}>{t('common.cancel')}</button>
    </dialog>
  );
}
