import { useInterfaceText } from '../i18n/interfaceText';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Gamepad2, Lock, Radio, RefreshCw, Volume2, Wifi, X } from 'lucide-react';
import { normalizePin, OPST_DEFAULT_TCP_PORT } from '../../electron/opst';
import { platformBridge } from '../platform/bridge';
import {
  ConsoleStreamSession,
  loadSavedConsolePins,
  saveConsolePin,
  type ConsoleStreamStats,
  type DiscoveredConsole,
} from '../platform/consoleStream';
import { CONSOLE_MAX_VIEWERS } from '../state/voiceMedia';
import type { ActiveConsoleStream } from '../state/VoiceContext';

interface ConsoleStreamModalProps {
  onClose: () => void;
  onPublish: (stream: MediaStream, info: ActiveConsoleStream, onStop: () => void) => Promise<void>;
  initialVolume: number;
  onVolumeChange: (volume: number) => void;
}

export function ConsoleStreamModal({
  onClose,
  onPublish,
  initialVolume,
  onVolumeChange,
}: ConsoleStreamModalProps) {
  const ui = useInterfaceText();
  const [scanning, setScanning] = useState(false);
  const [consoles, setConsoles] = useState<DiscoveredConsole[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [manualOpen, setManualOpen] = useState(false);
  const [manualHost, setManualHost] = useState('');
  const [manualPort, setManualPort] = useState(String(OPST_DEFAULT_TCP_PORT));
  const [pin, setPin] = useState('');
  const [savedPins, setSavedPins] = useState<Record<string, string>>({});
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewSession, setPreviewSession] = useState<ConsoleStreamSession | null>(null);
  const [stats, setStats] = useState<ConsoleStreamStats | null>(null);
  const [volume, setVolume] = useState(initialVolume);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const publishedRef = useRef(false);
  const sessionRef = useRef<ConsoleStreamSession | null>(null);

  const stopPreview = useCallback(() => {
    const s = sessionRef.current;
    sessionRef.current = null;
    setPreviewSession(null);
    setStats(null);
    if (s && !publishedRef.current) {
      s.stop();
    }
  }, []);

  const runScan = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      const found = await platformBridge.discoverConsoles(1500);
      setConsoles(found);
      if (found.length > 0 && !selectedId) {
        const first = found[0];
        setSelectedId(first.deviceId);
        if (savedPins[first.deviceId]) setPin(savedPins[first.deviceId]);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not scan your local network.');
    } finally {
      setScanning(false);
    }
  }, [savedPins, selectedId]);

  useEffect(() => {
    let mounted = true;
    void loadSavedConsolePins().then((pins) => {
      if (!mounted) return;
      setSavedPins(pins);
      void platformBridge.discoverConsoles(1500).then((found) => {
        if (!mounted) return;
        setConsoles(found);
        if (found.length > 0) {
          setSelectedId(found[0].deviceId);
          if (pins[found[0].deviceId]) setPin(pins[found[0].deviceId]);
        }
      }).catch(() => {});
    });
    return () => {
      mounted = false;
      stopPreview();
    };
  }, [stopPreview]);

  useEffect(() => {
    const el = previewVideoRef.current;
    if (!el) return;
    el.srcObject = previewSession ? previewSession.mediaStream : null;
    if (previewSession) void el.play().catch(() => {});
  }, [previewSession]);

  const selectedConsole = consoles.find((c) => c.deviceId === selectedId) ?? null;

  const handleSelectConsole = (item: DiscoveredConsole) => {
    setSelectedId(item.deviceId);
    setManualOpen(false);
    setError(null);
    if (savedPins[item.deviceId]) {
      setPin(savedPins[item.deviceId]);
    } else {
      setPin('');
    }
  };

  const handleConnectPreview = async () => {
    setError(null);
    const cleanPin = normalizePin(pin);
    if (!cleanPin) {
      setError(ui("ui.Enter the 6-digit PIN shown on your Switch or Harbor."));
      return;
    }

    const host = manualOpen ? manualHost.trim() : (selectedConsole?.host ?? '');
    const port = manualOpen
      ? Number.parseInt(manualPort, 10) || OPST_DEFAULT_TCP_PORT
      : (selectedConsole?.tcpPort ?? OPST_DEFAULT_TCP_PORT);

    if (!host) {
      setError(ui("ui.Select a discovered console or enter its local IP address."));
      return;
    }

    stopPreview();
    setConnecting(true);
    try {
      const session = await ConsoleStreamSession.connect(
        { host, port, pin: cleanPin },
        {
          onStats: (s) => setStats(s),
          onError: (msg) => setError(msg),
          onEnded: () => {
            if (!publishedRef.current) {
              sessionRef.current = null;
              setPreviewSession(null);
              setError(ui("ui.Console stream ended."));
            }
          },
        },
      );
      sessionRef.current = session;
      setPreviewSession(session);
      const saveKey = selectedConsole?.deviceId || `${host}:${port}`;
      void saveConsolePin(saveKey, cleanPin);
      setSavedPins((prev) => ({ ...prev, [saveKey]: cleanPin }));
    } catch (err: any) {
      setError(err?.message || 'Could not connect to console.');
    } finally {
      setConnecting(false);
    }
  };

  const handleGoLive = async () => {
    const session = sessionRef.current;
    if (!session) return;
    setError(null);
    publishedRef.current = true;
    try {
      onVolumeChange(volume);
      await onPublish(
        session.mediaStream,
        {
          source: session.welcome.source,
          deviceName: session.welcome.deviceName,
          titleName: session.welcome.titleName || selectedConsole?.titleName,
          host: session.host,
          port: session.port,
          width: session.welcome.width,
          height: session.welcome.height,
          fps: session.welcome.fps,
        },
        () => session.stop(),
      );
      onClose();
    } catch (err: any) {
      publishedRef.current = false;
      setError(err?.message || 'Could not publish console stream to the voice room.');
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        stopPreview();
        onClose();
      }}
    >
      <div className="modal-dialog is-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Gamepad2 size={18} /> {ui("ui.Stream from Switch or Harbor")}
          </h3>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            aria-label={ui("ui.Close")}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {error && <div className="sv-alert is-error">{error}</div>}

          {!previewSession ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13, opacity: 0.85 }}>
                  {ui("ui.Make sure your Switch or Harbor is on the same Wi-Fi network with streaming turned on.")}
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={scanning || connecting}
                  onClick={() => void runScan()}
                >
                  <RefreshCw size={14} className={scanning ? 'spin' : ''} />
                  {scanning ? ui("ui.Scanning…") : ui("ui.Scan Wi-Fi")}
                </button>
              </div>

              {consoles.length > 0 && !manualOpen ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {consoles.map((c) => (
                    <button
                      key={c.deviceId}
                      type="button"
                      className={`voice-source-card ${selectedId === c.deviceId ? 'is-selected' : ''}`}
                      style={{
                        display: 'flex',
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 12px',
                        textAlign: 'left',
                      }}
                      disabled={c.busy}
                      onClick={() => handleSelectConsole(c)}
                    >
                      <div>
                        <strong style={{ display: 'block', fontSize: 14 }}>
                          {c.deviceName} · {c.source === 'switch' ? ui("ui.Nintendo Switch") : ui("ui.Harbor")}
                        </strong>
                        <span style={{ fontSize: 12, opacity: 0.75 }}>
                          {c.titleName ? `${c.titleName} · ` : ''}
                          {c.host}:{c.tcpPort} · 720p {c.fps} {ui("ui.fps")}
                        </span>
                      </div>
                      <span style={{ fontSize: 12, opacity: 0.85 }}>
                        {c.busy ? ui("ui.In use") : ui("ui.Ready")}
                      </span>
                    </button>
                  ))}
                </div>
              ) : !manualOpen ? (
                <div className="empty-state" style={{ padding: '18px 12px' }}>
                  <Wifi size={20} style={{ marginBottom: 6, opacity: 0.7 }} />
                  <strong>{scanning ? ui("ui.Looking for consoles on Wi-Fi…") : ui("ui.No consoles found automatically")}</strong>
                  <p style={{ marginTop: 4 }}>
                    {ui("ui.Turn on streaming in your Switch overlay or Harbor menu, or connect using its local IP address.")}
                  </p>
                </div>
              ) : null}

              <div>
                <button
                  type="button"
                  className="btn"
                  style={{ fontSize: 12 }}
                  onClick={() => setManualOpen((v) => !v)}
                >
                  {manualOpen ? ui("ui.Back to discovered list") : ui("ui.Enter IP address manually")}
                </button>
              </div>

              {manualOpen && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <label style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                    {ui("ui.Local IP address")}
                    <input
                      type="text"
                      className="input"
                      placeholder="192.168.1.50"
                      value={manualHost}
                      onChange={(e) => setManualHost(e.target.value)}
                    />
                  </label>
                  <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                    {ui("ui.Port")}
                    <input
                      type="text"
                      className="input"
                      value={manualPort}
                      onChange={(e) => setManualPort(e.target.value)}
                    />
                  </label>
                </div>
              )}

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Lock size={13} /> {ui("ui.6-digit pairing PIN")}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="input"
                  placeholder="123456"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleConnectPreview();
                  }}
                />
              </label>

              <p style={{ fontSize: 12, opacity: 0.7, margin: 0 }}>
                {ui("ui.Streams at 720p 30 fps directly to up to")} {CONSOLE_MAX_VIEWERS} {ui("ui.friends in this room. On Nintendo Switch, live streaming works while playing games that support the Capture button.")}
              </p>
            </>
          ) : (
            <>
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '16 / 9',
                  background: '#0b0d12',
                  borderRadius: 10,
                  overflow: 'hidden',
                }}
              >
                <video
                  ref={previewVideoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
                <span
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: 10,
                    padding: '3px 8px',
                    borderRadius: 6,
                    fontSize: 12,
                    background: 'rgba(0,0,0,0.68)',
                    color: '#fff',
                  }}
                >
                  {ui("ui.Private preview ·")} {previewSession.welcome.deviceName} · 720p{stats ? ` · ${stats.fps} fps` : ''}
                </span>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                <Volume2 size={16} />
                <span>{ui("ui.Game audio for viewers")}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(volume * 100)}
                  onChange={(e) => {
                    const next = Number(e.target.value) / 100;
                    setVolume(next);
                    onVolumeChange(next);
                  }}
                  style={{ flex: 1 }}
                />
                <span style={{ width: 38, textAlign: 'right' }}>{Math.round(volume * 100)}%</span>
              </label>
            </>
          )}
        </div>

        <div className="modal-foot">
          {!previewSession ? (
            <>
              <button type="button" className="btn" onClick={onClose}>
                {ui("ui.Cancel")}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={connecting || pin.length !== 6 || (!manualOpen && !selectedConsole) || (manualOpen && !manualHost.trim())}
                onClick={() => void handleConnectPreview()}
              >
                <Radio size={14} /> {connecting ? ui("ui.Connecting…") : ui("ui.Preview stream")}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn" onClick={stopPreview}>
                {ui("ui.Back")}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void handleGoLive()}>
                <Gamepad2 size={14} /> {ui("ui.Go live to room")}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
