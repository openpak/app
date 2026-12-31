import { useInterfaceText } from '../i18n/interfaceText';
import { Component, useEffect, useState, type ReactNode } from 'react';
import { platformBridge } from '../platform/bridge';
import { useApp } from '../state/AppContext';

const key = 'openpak.diagnostics';
type Incident = 'render' | 'script' | 'promise';
const counts = { render: 0, script: 0, promise: 0 };
function enabled() {
  try { return localStorage.getItem(key) === 'on'; } catch { return false; }
}

export function recordIncident(kind: Incident) {
  if (enabled()) counts[kind]++;
}

// No message, stack, user, URL, device identifier, or automatic upload.
export function DiagnosticsSetting() {
  const ui = useInterfaceText();
  const [active, setActive] = useState(enabled);
  const [message, setMessage] = useState('');
  return <div>
    <label>
      <input type="checkbox" checked={active} onChange={(e) => {
        const next = e.target.checked;
        try {
          if (next) localStorage.setItem(key, 'on');
          else {
            localStorage.removeItem(key);
            counts.render = counts.script = counts.promise = 0;
          }
          setActive(next);
          setMessage('');
        } catch { setMessage(ui("ui.Device storage is unavailable.")); }
      }} /> {ui("ui.Count app errors on this device")}
    </label>
    {active && <p>{ui("ui.Counts reset on restart. Nothing is sent automatically.")} <CopyReport onResult={setMessage} /></p>}
    <span role="status">{message}</span>
  </div>;
}

function CopyReport({ onResult }: { onResult: (message: string) => void }) {
  const ui = useInterfaceText();
  return <button type="button" className="btn btn-sm" onClick={async () => {
    const report = JSON.stringify({ version: platformBridge.version(), ...counts });
    onResult(await platformBridge.copyText(report) ? 'Copied error counts and app version.' : report);
  }}>{ui("ui.Copy error summary")}</button>;
}

class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean; message: string }> {
  state = { failed: false, message: '' };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { recordIncident('render'); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="empty-state" role="alert">
      <strong>This screen couldn’t open.</strong>
      <button className="btn" onClick={() => this.setState({ failed: false })}>Try again</button>
      {enabled() && <CopyReport onResult={(message) => this.setState({ message })} />}
      {this.state.message}
    </div>;
  }
}

export function ScreenRecovery({ children }: { children: ReactNode }) {
  const { route } = useApp();
  useEffect(() => {
    const onError = () => recordIncident('script');
    const onRejection = () => recordIncident('promise');
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
  return <ScreenBoundary key={route.kind}>{children}</ScreenBoundary>;
}
