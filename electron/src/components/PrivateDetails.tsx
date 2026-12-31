import { useInterfaceText } from '../i18n/interfaceText';
import { useEffect, useState } from 'react';
import { ChevronDown, Copy, Eye, EyeOff, Lock } from 'lucide-react';
import type { Account } from '../api/types';
import { platformBridge } from '../platform/bridge';

type Field = { label: string; value: string };

export function accountDetails(account: Account): Field[] {
  const values = new Map<string, string>();
  if (account.email) values.set(account.email, 'Email');
  for (const entry of account.friend_codes ?? []) {
    const value = entry.code?.trim();
    const kind = entry.kind || entry.namespace;
    if (!value || kind === 'handle' || (!kind && value === account.handle)) continue;
    if (kind === 'email' || value.includes('@')) {
      values.set(value, 'Email');
      continue;
    }
    const label = entry.label || entry.console || kind;
    values.set(
      value,
      label === 'switch' || label === 'Switch'
        ? 'Switch friend code'
        : label?.toLowerCase() === '3ds'
          ? '3DS friend code'
          : label || 'Friend code',
    );
  }
  if (
    !account.friend_codes?.length &&
    account.friend_code &&
    !values.has(account.friend_code) &&
    account.friend_code !== account.handle
  )
    values.set(account.friend_code, 'Friend code');
  return Array.from(values, ([value, label]) => ({ value, label }));
}

function usePrivacyReset(reset: () => void) {
  useEffect(() => {
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('pagehide', reset);
    window.addEventListener('blur', reset);
    return () => {
      document.removeEventListener('visibilitychange', reset);
      window.removeEventListener('pagehide', reset);
      window.removeEventListener('blur', reset);
    };
  }, [reset]);
}

export function PrivateValue({ label, value }: Field) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const hide = () => setShown(false);
    window.addEventListener('openpak-reveal', hide);
    return () => window.removeEventListener('openpak-reveal', hide);
  }, []);
  const [feedback, setFeedback] = useState('');
  usePrivacyReset(() => setShown(false));
  useEffect(() => {
    if (!shown) return;
    const id = window.setTimeout(() => setShown(false), 30000);
    return () => window.clearTimeout(id);
  }, [shown]);
  useEffect(() => {
    if (!feedback) return;
    const id = window.setTimeout(() => setFeedback(''), 2000);
    return () => window.clearTimeout(id);
  }, [feedback]);
  return (
    <div className="cp-private-value">
      <span>{shown ? value : '••••••••'}</span>
      <button
        type="button"
        className="icon-btn"
        aria-label={(shown ? 'Hide ' : 'Show ') + label}
        onClick={() => {
          if (!shown) window.dispatchEvent(new Event('openpak-reveal'));
          setShown(!shown);
        }}
      >
        {shown ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={'Copy ' + label}
        onClick={async () =>
          setFeedback((await platformBridge.copyText(value)) ? 'Copied' : 'Could not copy')
        }
      >
        <Copy size={17} />
      </button>
      {feedback && <small role="status">{feedback}</small>}
    </div>
  );
}

export function PrivateDetails({ account }: { account: Account }) {
  const ui = useInterfaceText();
  const [open, setOpen] = useState(false);
  usePrivacyReset(() => setOpen(false));
  const fields = accountDetails(account);
  if (!fields.length) return null;
  return (
    <div className="cp-private">
      <button className="cp-disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Lock size={16} />
        {ui("ui.Private details")}
        <ChevronDown size={16} />
      </button>
      {open &&
        fields.map(({ label, value }, i) => (
          <div className="cp-field" key={i}>
            <strong>{label}</strong>
            <PrivateValue label={label} value={value} />
          </div>
        ))}
    </div>
  );
}
