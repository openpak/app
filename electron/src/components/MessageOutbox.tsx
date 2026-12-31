import { useInterfaceText } from '../i18n/interfaceText';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Clock, X } from 'lucide-react';
import type { OpenPakClient } from '../api/client';
import type { PendingAttachment } from '../utils/messageAttachments';

type Destination = { kind: 'dm'; peer: string } | { kind: 'group'; groupId: string } | { kind: 'channel'; name: string };
type Delivery = {
  asPakka: boolean;
  key: string;
  body: string;
  file?: PendingAttachment;
  reply?: number;
  nonce: string;
  target: Destination;
  client: OpenPakClient;
  token: string | null;
  status: 'sending' | 'failed' | 'scheduled' | 'queued';
  at: number;
  timer?: number;
};

let rows: Delivery[] = [];
const listeners = new Set<(delivered?: string) => void>();
function update(next: Delivery[], delivered?: string) {
  rows = next;
  listeners.forEach((listener) => listener(delivered));
}
function subscribe(listener: (key?: string) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function clearOutbox() {
  rows.forEach((row) => window.clearTimeout(row.timer));
  update([]);
}

function dismiss(row: Delivery, delivered = false) {
  window.clearTimeout(row.timer);
  update(rows.filter((item) => item !== row), delivered ? row.key : undefined);
}

async function deliver(row: Delivery) {
  if (!rows.includes(row) || row.status === 'sending') return;
  const { client, target, file, nonce, body, reply } = row;
  if (!row.token || row.token !== client.token) {
    dismiss(row);
    return;
  }
  row.status = 'sending';
  update([...rows]);
  const payload = {
    body, nonce,
    ...(file ? { filename: file.name, attachment: file.base64 } : {}),
  };
  try {
    if (target.kind === 'channel') {
      await client.community({ action: 'send', channel: target.name, post: reply ?? 0, ...(row.asPakka ? { as_pakka: true } : {}), ...payload });
    } else {
      const message = { ...payload, ...(reply ? { reply_to: reply } : {}) };
      if (target.kind === 'dm') await client.sendDm(target.peer, message);
      else await client.chatGroups({ action: 'send', room: target.groupId, ...message });
    }
  } catch {
    if (rows.includes(row)) {
      row.status = 'failed';
      update([...rows]);
    }
    return;
  }
  if (rows.includes(row)) dismiss(row, true);
}

export function useOutbox(client: OpenPakClient, key: string, target: Destination | null, onDelivered: () => void) {
  const token = client.token;
  const snapshot = useSyncExternalStore(subscribe, () => rows);
  const items = snapshot.filter((row) => row.key === key && row.client === client && row.token === client.token);
  const callback = useRef(onDelivered);
  callback.current = onDelivered;
  useEffect(() => subscribe((delivered) => {
    if (delivered && delivered === key) callback.current();
  }), [key]);

  function submit(body: string, file?: PendingAttachment | null, reply?: number, at = 0, asPakka = false) {
    if (!target || !key || !token || token !== client.token) return false;
    const batch = file ? [file, ...(file.additional ?? [])] : [undefined];
    const pending = batch.map((part, index): Delivery => ({
      client, token: client.token, key, target, reply, file: part, at, asPakka,
      body: index === 0 && body ? body : part ? 'Attachment: ' + part.name : '',
      nonce: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''),
      status: at > Date.now() ? 'scheduled' : 'queued',
    }));
    update([...rows, ...pending]);
    const send = async () => {
      for (const row of pending) await deliver(row);
    };
    if (at > Date.now()) {
      // Each scheduled row is independently cancellable.
      for (const row of pending) row.timer = window.setTimeout(() => void deliver(row), at - Date.now());
    } else void send();
    return true;
  }
  const feedback = items.length > 0 && (
    <div className="msg-outbox" aria-live="polite">
      {items.map((row) => (
        <div key={row.nonce} className={'msg-delivery is-' + row.status}>
          {row.asPakka && <strong>As Pakka</strong>}
          <span className="msg-delivery-body">{row.body.replace(/\|\|[\s\S]*?\|\|/g, '[spoiler]')}</span>
          {row.status === 'scheduled' && <span>Scheduled for {new Date(row.at).toLocaleString()}</span>}
          {(row.status === 'queued' || row.status === 'sending') && <span>Sending…</span>}
          {row.status === 'failed' && <>
            <span>Delivery unconfirmed</span>
            <button type="button" className="btn btn-sm" onClick={() => void deliver(row)}>Retry</button>
          </>}
          {(row.status === 'failed' || row.status === 'scheduled') && <button type="button" className="icon-btn"
            aria-label={row.status === 'scheduled' ? 'Cancel scheduled message' : 'Discard failed message'}
            onClick={() => dismiss(row)}><X size={14} /></button>}
        </div>
      ))}
    </div>
  );
  return { submit, feedback };
}

export function ScheduleMessage({ disabled, onSchedule }: { disabled: boolean; onSchedule: (at: number) => void }) {
  const ui = useInterfaceText();
  const [open, setOpen] = useState(false);
  return <div className="msg-schedule">
    <button type="button" className="icon-btn" title={ui("ui.Schedule message")} aria-label={ui("ui.Schedule message")}
      aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}><Clock size={15} /></button>
    {open && !disabled && <div className="msg-schedule-options">
      <strong>{ui("ui.Send later")}</strong>
      <span>{ui("ui.Keep the app open and stay signed in. If the device sleeps, delivery may be delayed.")}</span>
      {[5, 30, 60].map((minutes) => <button key={minutes} type="button" className="btn btn-sm"
        onClick={() => { setOpen(false); onSchedule(Date.now() + minutes * 60000); }}>{ui("ui.In")} {minutes} {ui("ui.minutes")}</button>)}
      <button type="button" className="btn btn-sm" onClick={() => setOpen(false)}>{ui("ui.Cancel")}</button>
    </div>}
  </div>;
}
