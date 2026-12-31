import { useInterfaceText } from '../i18n/interfaceText';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Gamepad2,
  HeadphoneOff,
  Headphones,
  KeyRound,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { SpeakerTest } from '../components/SpeakerTest';
import { callQuality, microphoneSettings } from '../state/voiceMedia';
import { useVoice } from '../state/VoiceContext';
import type { CallHistoryEntry, LayoutPreferences, VoiceRoom } from '../api/types';
import { platformBridge, type ScreenSourceInfo } from '../platform/bridge';
import { UserAvatar } from '../components/BrandIcons';
import { ConsoleStreamModal } from '../components/ConsoleStreamModal';
import './staff_voice.css';

interface VideoFeedItem {
  id: string;
  label: string;
  stream: MediaStream;
  isLocal: boolean;
  kind: 'camera' | 'screen' | 'remote';
}

function StreamVideo({
  stream,
  muted,
  className,
  style,
}: {
  stream: MediaStream;
  muted?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => {});
    return () => {
      if (el.srcObject === stream) el.srcObject = null;
    };
  }, [stream]);

  return <video ref={ref} autoPlay playsInline muted={muted} className={className} style={style} />;
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}

export function VoiceView() {
  const ui = useInterfaceText();
  const { client, account, isDemo, prefs, updatePrefs } = useApp();
  const voice = useVoice();

  // Directory state
  const [gameRoom, setGameRoom] = useState<VoiceRoom | null>(null);
  const [publicRooms, setPublicRooms] = useState<VoiceRoom[]>([]);
  const [callHistory, setCallHistory] = useState<CallHistoryEntry[]>([]);
  const [missedOnly, setMissedOnly] = useState(false);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [dirError, setDirError] = useState<string | null>(null);
  const [callbackConfirm, setCallbackConfirm] = useState<CallHistoryEntry | null>(null);

  // Audio device & local 15s mic check state
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [micTestActive, setMicTestActive] = useState(false);
  const [micTestSeconds, setMicTestSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [micTestError, setMicTestError] = useState<string | null>(null);

  const micEpoch = useRef(0);
  const previewEpoch = useRef(0);
  const previewRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);
  const micTimerRef = useRef<number | null>(null);

  // Active call UI state
  const [copiedCode, setCopiedCode] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);

  // Camera preview confirmation modal state
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Screen share source picker modal state (Electron)
  const [screenModalOpen, setScreenModalOpen] = useState(false);
  const [consoleModalOpen, setConsoleModalOpen] = useState(false);
  const [screenSources, setScreenSources] = useState<ScreenSourceInfo[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [loadingSources, setLoadingSources] = useState(false);

  // Expanded video viewer state
  const [expandedFeedId, setExpandedFeedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panOriginRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const inCall = Boolean(voice.room);

  const loadDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(devices.filter((d) => d.kind === 'audioinput'));
      setAudioOutputs(devices.filter((d) => d.kind === 'audiooutput'));
      setVideoInputs(devices.filter((d) => d.kind === 'videoinput'));
    } catch {
      // Permissions may not be granted yet
    }
  }, []);

  const loadDirectory = useCallback(async () => {
    try {
      const [gameRes, pubRes, histRes] = await Promise.allSettled([
        client.getCurrentGameVoice(),
        client.getPublicVoiceRooms(),
        client.getCallHistory(),
      ]);
      if (gameRes.status === 'fulfilled') {
        setGameRoom(gameRes.value?.room ?? null);
      }
      if (pubRes.status === 'fulfilled') {
        setPublicRooms(pubRes.value?.rooms ?? []);
      }
      if (histRes.status === 'fulfilled') {
        setCallHistory(histRes.value?.calls ?? []);
      }
    } catch {
      // keep existing directory state on transient error
    }
  }, [client]);

  useEffect(() => {
    void loadDevices();
    if (!navigator.mediaDevices?.addEventListener) return;
    const onChange = () => void loadDevices();
    navigator.mediaDevices.addEventListener('devicechange', onChange);
    return () => navigator.mediaDevices.removeEventListener('devicechange', onChange);
  }, [loadDevices]);

  // Refresh public voice rooms every 20s while in directory view
  useEffect(() => {
    if (inCall) return;
    void loadDirectory();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void client
          .getPublicVoiceRooms()
          .then((res) => setPublicRooms(res.rooms ?? []))
          .catch(() => {});
      }
    }, 20000);
    return () => window.clearInterval(timer);
  }, [client, inCall, loadDirectory]);

  // Stop local 15s mic test cleanly
  const stopMicTest = useCallback(() => {
    micEpoch.current++;
    if (micRafRef.current !== null) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (micTimerRef.current !== null) {
      window.clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    setMicTestActive(false);
    setMicTestSeconds(0);
    setMicLevel(0);
  }, []);

  useEffect(() => () => stopMicTest(), [stopMicTest]);

  // Stop mic check automatically if entering a call
  useEffect(() => {
    if (inCall) stopMicTest();
  }, [inCall, stopMicTest]);

  const startMicTest = useCallback(async () => {
    stopMicTest();
    const epoch = micEpoch.current;
    setMicTestError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicTestError('Microphone capture is not available in this environment.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: microphoneSettings(prefs),
        video: false,
      });
      if (micEpoch.current !== epoch) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      micStreamRef.current = stream;
      void loadDevices();

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      micCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      setMicTestActive(true);
      setMicTestSeconds(15);

      const sample = () => {
        if (!micStreamRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        setMicLevel(Math.min(100, Math.round(rms * 280)));
        micRafRef.current = requestAnimationFrame(sample);
      };
      micRafRef.current = requestAnimationFrame(sample);

      let remaining = 15;
      micTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          stopMicTest();
        } else {
          setMicTestSeconds(remaining);
        }
      }, 1000);
    } catch {
      if (micEpoch.current !== epoch) return;
      setMicTestError('Microphone permission denied or device unavailable.');
      stopMicTest();
    }
  }, [loadDevices, prefs, stopMicTest]);

  // Directory actions
  const handleCreateRoom = async (listed: boolean) => {
    setBusyAction(listed ? 'public' : 'private');
    setDirError(null);
    try {
      const res = await client.createVoiceRoom(listed);
      await voice.joinRoom(res.room.code, {
        title: res.room.title || (listed ? 'Public Voice Room' : 'Private Code Room'),
      });
    } catch (err: any) {
      setDirError(err?.message || 'Could not create voice room.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = roomCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 6) {
      setDirError('Enter a 6-character room code.');
      return;
    }
    setBusyAction('code');
    setDirError(null);
    try {
      let title: string | undefined;
      if (!isDemo) {
        const lookup = await client.lookupVoiceRoom(code);
        title = lookup?.room?.title;
      }
      setRoomCodeInput('');
      await voice.joinRoom(code, { title });
    } catch (err: any) {
      setDirError(err?.message || 'Voice room code not found.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearHistory = async () => {
    setBusyAction('clear-history');
    setDirError(null);
    try {
      await client.clearCallHistory();
      setCallHistory([]);
    } catch (err: any) {
      setDirError(err?.message || 'Could not clear call history.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmCallback = async () => {
    if (!callbackConfirm) return;
    const entry = callbackConfirm;
    setCallbackConfirm(null);
    setBusyAction('callback');
    setDirError(null);
    try {
      if (isDemo) {
        await voice.joinRoom(`CB${entry.target.slice(-4).toUpperCase()}`, { title: entry.name });
      } else {
        const res = await client.startConversationCall({
          ...(entry.group ? { group: entry.target } : { peer: entry.target }),
          start: true,
        });
        await voice.joinRoom(res.room.code, { title: res.room.title || entry.name });
      }
    } catch (err: any) {
      setDirError(err?.message || 'Could not start callback.');
    } finally {
      setBusyAction(null);
    }
  };

  // Camera preview modal lifecycle
  const stopCameraPreview = useCallback(() => {
    previewEpoch.current++;
    previewRef.current?.getTracks().forEach((t) => t.stop());
    previewRef.current = null;
    setPreviewStream(null);
  }, []);

  const openCameraPreview = useCallback(
    async (deviceId?: string) => {
      stopCameraPreview();
      const epoch = previewEpoch.current;
      setPreviewError(null);
      setCameraModalOpen(true);
      if (!navigator.mediaDevices?.getUserMedia) {
        setPreviewError('Camera capture is not available in this environment.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            width: { ideal: 640 },
            height: { ideal: 360 },
            frameRate: { ideal: 24, max: 24 },
          },
          audio: false,
        });
        if (previewEpoch.current !== epoch) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        previewRef.current = stream;
        setPreviewStream(stream);
        void loadDevices();
      } catch {
        if (previewEpoch.current !== epoch) return;
        setPreviewError('Could not access camera. Check device permissions.');
      }
    },
    [loadDevices, stopCameraPreview],
  );

  useEffect(() => () => stopCameraPreview(), [stopCameraPreview]);

  useEffect(() => {
    if (voice.status === 'connected') return;
    stopCameraPreview();
    setCameraModalOpen(false);
    setScreenModalOpen(false);
  }, [voice.status, stopCameraPreview]);

  const handleCameraToggle = () => {
    setStageError(null);
    if (voice.cameraOn) {
      voice.stopCamera();
    } else {
      void openCameraPreview(selectedCameraId || undefined);
    }
  };

  const handleConfirmCameraPublish = async () => {
    stopCameraPreview();
    setCameraModalOpen(false);
    setStageError(null);
    try {
      await voice.startCamera(selectedCameraId || undefined);
    } catch (err: any) {
      setStageError(err?.message || 'Could not publish camera.');
    }
  };

  // Screen share toggle (Electron native picker vs web getDisplayMedia)
  const handleScreenToggle = async () => {
    setStageError(null);
    if (voice.screenOn) {
      voice.stopScreenShare();
      return;
    }
    if (platformBridge.isElectron()) {
      setScreenModalOpen(true);
      setLoadingSources(true);
      setSelectedSourceId('');
      try {
        const sources = await platformBridge.getScreenSources();
        setScreenSources(sources);
        if (sources.length > 0) setSelectedSourceId(sources[0].id);
      } catch (err: any) {
        setStageError(err?.message || 'Could not load screen sources.');
        setScreenModalOpen(false);
      } finally {
        setLoadingSources(false);
      }
    } else {
      try {
        await voice.startScreenShare();
      } catch (err: any) {
        if (err?.name !== 'NotAllowedError') {
          setStageError(err?.message || 'Could not start screen share.');
        }
      }
    }
  };

  const handleConfirmScreenShare = async () => {
    if (!selectedSourceId) return;
    const sourceId = selectedSourceId;
    setScreenModalOpen(false);
    setStageError(null);
    try {
      await voice.startScreenShare(sourceId);
    } catch (err: any) {
      setStageError(err?.message || 'Could not start screen share.');
    }
  };

  // Active video feeds list (local camera, local screen, remote video streams)
  const videoFeeds = useMemo<VideoFeedItem[]>(() => {
    const list: VideoFeedItem[] = [];
    if (voice.localScreenStream) {
      const consoleLabel = voice.consoleStreamInfo
        ? `${voice.consoleStreamInfo.deviceName} · 720p${voice.consoleStreamInfo.fps}`
        : 'Screen';
      list.push({
        id: 'local-screen',
        label: `${account?.handle ? `@${account.handle}` : 'You'} · ${consoleLabel}`,
        stream: voice.localScreenStream,
        isLocal: true,
        kind: 'screen',
      });
    }
    if (voice.localCameraStream) {
      list.push({
        id: 'local-camera',
        label: `${account?.handle ? `@${account.handle}` : 'You'} · Camera`,
        stream: voice.localCameraStream,
        isLocal: true,
        kind: 'camera',
      });
    }
    for (const [key, stream] of Object.entries(voice.remoteVideoStreams)) {
      const peerId = key.slice(0, key.lastIndexOf(':'));
      const peer = voice.peers.find((p) => p.id === peerId);
      list.push({
        id: `remote-${key}`,
        label: peer?.name || peerId,
        stream,
        isLocal: false,
        kind: 'remote',
      });
    }
    return list;
  }, [account?.handle, voice.localCameraStream, voice.localScreenStream, voice.peers, voice.remoteVideoStreams]);

  const expandedFeed = useMemo(
    () => videoFeeds.find((f) => f.id === expandedFeedId) ?? null,
    [expandedFeedId, videoFeeds],
  );

  // Close expanded viewer if active feed disappears
  useEffect(() => {
    if (expandedFeedId && !expandedFeed) {
      setExpandedFeedId(null);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }, [expandedFeed, expandedFeedId]);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const adjustZoom = useCallback((delta: number) => {
    setZoom((prev) => {
      const next = Math.max(1, Math.min(4, Math.round((prev + delta) * 100) / 100));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  // Ctrl/Cmd+0 reset + Escape close for Expanded Video Viewer
  useEffect(() => {
    if (!expandedFeed) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        resetZoom();
      } else if (e.key === 'Escape') {
        setExpandedFeedId(null);
        resetZoom();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expandedFeed, resetZoom]);

  const handleCopyCode = async () => {
    if (!voice.room?.code) return;
    try {
      await navigator.clipboard.writeText(voice.room.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const filteredHistory = useMemo(
    () => (missedOnly ? callHistory.filter((c) => c.outcome === 'missed' || c.outcome === 'unanswered') : callHistory),
    [callHistory, missedOnly],
  );

  const remotePeers = useMemo(
    () => voice.peers.filter((p) => p.id !== voice.selfId),
    [voice.peers, voice.selfId],
  );

  const renderCallControls = (compact = false) => (
    <div className="voice-controls-dock">
      <button
        type="button"
        className={`voice-ctrl-btn ${voice.muted ? 'is-muted' : ''}`}
        onClick={voice.toggleMute}
        title={ui("ui.Toggle microphone (Ctrl/Cmd+Shift+M)")}
      >
        {voice.muted ? <MicOff size={16} /> : <Mic size={16} />}
        <span>{voice.muted ? ui("ui.Unmute") : ui("ui.Mute")}</span>
      </button>

      <button
        type="button"
        className={`voice-ctrl-btn ${voice.deafened ? 'is-muted' : ''}`}
        onClick={voice.toggleDeafen}
        title={ui("ui.Toggle deafen (Ctrl/Cmd+Shift+D)")}
      >
        {voice.deafened ? <HeadphoneOff size={16} /> : <Headphones size={16} />}
        <span>{voice.deafened ? ui("ui.Undeafen") : ui("ui.Deafen")}</span>
      </button>

      <button
        type="button"
        className={`voice-ctrl-btn ${voice.cameraOn ? 'is-active' : ''}`}
        disabled={voice.status !== 'connected'}
        onClick={handleCameraToggle}
      >
        {voice.cameraOn ? <Video size={16} /> : <VideoOff size={16} />}
        <span>{voice.cameraOn ? ui("ui.Stop camera") : ui("ui.Camera")}</span>
      </button>

      <button
        type="button"
        className={`voice-ctrl-btn ${voice.screenOn && !voice.consoleStreamInfo ? 'is-active' : ''}`}
        disabled={voice.status !== 'connected' || (!platformBridge.isElectron() && !navigator.mediaDevices?.getDisplayMedia)}
        title={!platformBridge.isElectron() && !navigator.mediaDevices?.getDisplayMedia ? ui("ui.Screen sharing is unavailable on this device") : undefined}
        onClick={() => void handleScreenToggle()}
      >
        {voice.screenOn && !voice.consoleStreamInfo ? <MonitorOff size={16} /> : <Monitor size={16} />}
        <span>{voice.screenOn && !voice.consoleStreamInfo ? ui("ui.Stop share") : ui("ui.Share screen")}</span>
      </button>

      {platformBridge.canStreamConsole() && (
        <button
          type="button"
          className={`voice-ctrl-btn ${voice.consoleStreamInfo ? 'is-active' : ''}`}
          disabled={voice.status !== 'connected'}
          title={ui("ui.Stream your Nintendo Switch or Harbor from the same Wi-Fi network")}
          onClick={() => {
            if (voice.consoleStreamInfo) {
              voice.stopConsoleStream();
            } else {
              setStageError(null);
              setConsoleModalOpen(true);
            }
          }}
        >
          <Gamepad2 size={16} />
          <span>{voice.consoleStreamInfo ? ui("ui.Stop console") : ui("ui.Stream console")}</span>
        </button>
      )}

      {!compact && (
        <span className={`voice-ptt-pill ${prefs.pttKey && voice.pttActive ? 'is-live' : ''}`}>
          <KeyRound size={13} />
          {prefs.pttKey
            ? voice.pttActive
              ? `PTT live (${prefs.pttKey})`
              : voice.pttToggle ? `Press ${prefs.pttKey} to talk or stop` : `Hold ${prefs.pttKey} to talk`
            : ui("ui.Open mic")}
        </span>
      )}

      <button
        type="button"
        className="voice-ctrl-btn is-leave"
        onClick={() => {
          setExpandedFeedId(null);
          voice.leaveRoom();
        }}
      >
        <PhoneOff size={16} />
        <span>{ui("ui.Leave")}</span>
      </button>
    </div>
  );

  // ── Active Call Stage ─────────────────────────────────────────────────────

  if (inCall && voice.room) {
    const selfLabel = account?.handle ? `@${account.handle}` : account?.display_name || 'You';
    const quality = callQuality(remotePeers.map((p) => voice.peerStats[p.id]).filter(Boolean));
    const statusBadgeClass =
      voice.status === 'connected' ? 'badge-teal' : voice.status === 'error' ? 'badge-danger' : 'badge-warn';
    const statusLabel =
      voice.status === 'connected' ? 'Connected' : voice.status === 'connecting' ? 'Connecting…' : 'Connection error';

    return (
      <div className="voice-stage">
        <div className="voice-stage-header">
          <div className="voice-stage-title">
            <h2>{voice.room.title || `Voice · ${voice.room.code}`}</h2>
            <button
              type="button"
              className="voice-code-pill sv-mono"
              onClick={() => void handleCopyCode()}
              title={ui("ui.Copy 6-character room code")}
            >
              {voice.room.code}
              {copiedCode ? <Check size={12} /> : <Copy size={12} />}
            </button>
            <span className={`badge ${statusBadgeClass}`}>{statusLabel}</span>
            {quality && (
              <span className={`badge ${quality === 'Good' ? 'badge-teal' : quality === 'Fair' ? 'badge-warn' : 'badge-danger'}`}>
                {quality} {ui("ui.audio link")}
              </span>
            )}
          </div>

          <div className="sv-row">
            <button
              type="button"
              className={`btn btn-sm ${showStats ? 'btn-primary' : ''}`}
              onClick={() => setShowStats((s) => !s)}
              title={ui("ui.Show call quality details")}
            >
              <Activity size={13} />
              <span>{ui("ui.Quality stats")}</span>
            </button>
            <button type="button" className="btn btn-sm btn-danger" onClick={voice.leaveRoom}>
              <PhoneOff size={13} />
              <span>{ui("ui.Leave")}</span>
            </button>
          </div>
        </div>

        {showStats && (
          <div className="voice-stats-drawer">
            <span className="sv-muted">{ui("ui.Call quality:")}</span>
            {remotePeers.length === 0 ? (
              <span className="sv-faint">{ui("ui.Waiting for other peers to join.")}</span>
            ) : (
              remotePeers.map((peer) => {
                const st = voice.peerStats[peer.id];
                return (
                  <span key={peer.id} className="voice-stat-chip">
                    <strong>{peer.name}</strong>
                    <span className="sv-muted">{ui("ui.RTT")} {st?.rttMs !== undefined ? `${st.rttMs} ms` : '—'}</span>
                    <span className="sv-muted">{ui("ui.Jitter")} {st?.jitterMs !== undefined ? `${st.jitterMs} ms` : '—'}</span>
                    <span className="sv-muted">{ui("ui.Loss")} {st?.lossPct !== undefined ? `${st.lossPct}%` : '—'}</span>
                  </span>
                );
              })
            )}
          </div>
        )}

        <div className="voice-stage-body">
          {(voice.error || stageError) && (
            <div className="sv-banner is-error">
              <span>{stageError || voice.error}</span>
              {stageError && (
                <button type="button" className="icon-btn" onClick={() => setStageError(null)} aria-label={ui("ui.Dismiss")}>
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          {videoFeeds.length > 0 && (
            <section>
              <div className="sv-section-head">
                <h3 className="sv-section-title">
                  <Video size={13} /> Video &amp; screen streams ({videoFeeds.length})
                </h3>
                <span className="sv-faint" style={{ fontSize: 11.5 }}>
                  Click any stream to expand &amp; zoom
                </span>
              </div>
              <div className="voice-video-grid">
                {videoFeeds.map((feed) => (
                  <div
                    key={feed.id}
                    className="voice-video-tile"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setExpandedFeedId(feed.id);
                      resetZoom();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpandedFeedId(feed.id);
                        resetZoom();
                      }
                    }}
                  >
                    <StreamVideo
                      stream={feed.stream}
                      muted
                      style={feed.kind === 'camera' ? { transform: 'scaleX(-1)' } : undefined}
                    />
                    <div className="voice-video-tile-overlay">
                      <span>{feed.label}</span>
                      <span className="voice-video-expand-hint">
                        <Maximize2 size={11} /> {ui("ui.Expand")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="sv-section-head">
              <h3 className="sv-section-title">
                <Users size={13} /> {ui("ui.Participants (")}{remotePeers.length + 1} / {voice.room.max_members || 8})
              </h3>
            </div>
            <div className="voice-peers-grid">
              {/* Self card */}
              <div className={`voice-peer-card ${voice.speaking && !voice.muted ? 'is-speaking' : ''}`}>
                <div className="voice-peer-top">
                  <div className="voice-peer-avatar-ring">
                    <UserAvatar label={selfLabel} url={account?.avatar_url} size={38} />
                  </div>
                  <div className="voice-peer-info">
                    <div className="voice-peer-name">{selfLabel} {ui("ui.(You)")}</div>
                    <div className="voice-peer-status">
                      {voice.deafened ? (
                        <span className="badge badge-danger">
                          <HeadphoneOff size={10} /> {ui("ui.Deafened")}
                        </span>
                      ) : voice.muted ? (
                        <span className="badge badge-danger">
                          <MicOff size={10} /> {ui("ui.Muted")}
                        </span>
                      ) : (
                        <span className="badge badge-teal">
                          <Mic size={10} /> {prefs.pttKey ? (voice.pttActive ? ui("ui.Talking") : `PTT (${prefs.pttKey})`) : ui("ui.Live")}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Remote peers */}
              {remotePeers.map((peer) => {
                const localMuted = Boolean(voice.peerLocalMuted[peer.id]);
                const volPct = Math.round((voice.peerVolumes[peer.id] ?? 1) * 100);
                return (
                  <div
                    key={peer.id}
                    className={`voice-peer-card ${peer.speaking && !peer.muted ? 'is-speaking' : ''}`}
                  >
                    <div className="voice-peer-top">
                      <div className="voice-peer-avatar-ring">
                        <UserAvatar label={peer.name} size={38} />
                      </div>
                      <div className="voice-peer-info">
                        <div className="voice-peer-name">{peer.name}</div>
                        <div className="voice-peer-status">
                          {peer.muted ? (
                            <span className="badge badge-danger">
                              <MicOff size={10} /> {ui("ui.Muted")}
                            </span>
                          ) : peer.speaking ? (
                            <span className="badge badge-teal">{ui("ui.Speaking")}</span>
                          ) : (
                            <span>{ui("ui.Connected")}</span>
                          )}
                          {localMuted && <span className="badge badge-warn">{ui("ui.Muted locally")}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="voice-peer-volume">
                      <button
                        type="button"
                        className={`icon-btn ${localMuted ? 'is-danger' : ''}`}
                        onClick={() => voice.togglePeerLocalMute(peer.id)}
                        title={localMuted ? ui("ui.Unmute peer locally") : ui("ui.Mute peer locally")}
                      >
                        {localMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                      </button>
                      <input
                        type="range"
                        className="voice-volume-slider"
                        min={0}
                        max={200}
                        step={5}
                        value={localMuted ? 0 : volPct}
                        aria-label={`Volume for ${peer.name}`}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          if (localMuted && next > 0) voice.togglePeerLocalMute(peer.id);
                          voice.setPeerVolume(peer.id, next / 100);
                        }}
                      />
                      <span className="voice-volume-pct">{localMuted ? '0%' : `${volPct}%`}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {renderCallControls(false)}

        {/* Camera Private Preview Confirmation Modal */}
        {cameraModalOpen && (
          <div className="modal-backdrop" onClick={() => { stopCameraPreview(); setCameraModalOpen(false); }}>
            <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <h3>{ui("ui.Camera preview")}</h3>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    stopCameraPreview();
                    setCameraModalOpen(false);
                  }}
                  aria-label={ui("ui.Close")}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body sv-stack">
                <p className="sv-muted" style={{ margin: 0, fontSize: 12.5 }}>
                  {ui("ui.This preview is private to you. Nothing is published to peers until you confirm below.")}
                </p>
                <div className="voice-preview-box">
                  {previewStream ? (
                    <StreamVideo stream={previewStream} muted />
                  ) : (
                    <span>{previewError || ui("ui.Starting camera preview…")}</span>
                  )}
                </div>
                {videoInputs.length > 1 && (
                  <div className="voice-field">
                    <label htmlFor="voice-camera-select">{ui("ui.Camera device")}</label>
                    <select
                      id="voice-camera-select"
                      className="select"
                      value={selectedCameraId}
                      onChange={(e) => {
                        setSelectedCameraId(e.target.value);
                        void openCameraPreview(e.target.value || undefined);
                      }}
                    >
                      <option value="">{ui("ui.Default camera")}</option>
                      {videoInputs.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Camera ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="modal-foot">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    stopCameraPreview();
                    setCameraModalOpen(false);
                  }}
                >
                  {ui("ui.Cancel")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!previewStream}
                  onClick={() => void handleConfirmCameraPublish()}
                >
                  <Video size={14} /> {ui("ui.Start camera")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Electron Native Screen Share Source Picker Modal */}
        {screenModalOpen && (
          <div className="modal-backdrop" onClick={() => setScreenModalOpen(false)}>
            <div className="modal-dialog is-wide" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <h3>{ui("ui.Choose screen or window to share")}</h3>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setScreenModalOpen(false)}
                  aria-label={ui("ui.Close")}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="modal-body">
                {loadingSources ? (
                  <div className="empty-state">
                    <p>{ui("ui.Loading available screens and windows…")}</p>
                  </div>
                ) : screenSources.length === 0 ? (
                  <div className="empty-state">
                    <strong>{ui("ui.No capture sources found")}</strong>
                    <p>{ui("ui.Ensure screen recording permission is enabled in your OS settings.")}</p>
                  </div>
                ) : (
                  <div className="voice-sources-grid">
                    {screenSources.map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        className={`voice-source-card ${selectedSourceId === src.id ? 'is-selected' : ''}`}
                        onClick={() => setSelectedSourceId(src.id)}
                      >
                        {src.thumbnailDataUrl ? (
                          <img src={src.thumbnailDataUrl} alt={src.name} className="voice-source-thumb" />
                        ) : (
                          <div className="voice-source-thumb" />
                        )}
                        <span className="voice-source-name" title={src.name}>
                          {src.name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="modal-foot">
                <button type="button" className="btn" onClick={() => setScreenModalOpen(false)}>
                  {ui("ui.Cancel")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!selectedSourceId}
                  onClick={() => void handleConfirmScreenShare()}
                >
                  <Monitor size={14} /> {ui("ui.Start sharing")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Console Live Stream Modal (Switch / Harbor over LAN) */}
        {consoleModalOpen && (
          <ConsoleStreamModal
            onClose={() => setConsoleModalOpen(false)}
            onPublish={voice.startConsoleStream}
            initialVolume={voice.consoleAudioVolume}
            onVolumeChange={voice.setConsoleAudioVolume}
          />
        )}

        {/* Expanded Video Viewer Overlay */}
        {expandedFeed && (
          <div className="voice-expanded-overlay" role="dialog" aria-label={ui("ui.Expanded video viewer")}>
            <div className="voice-expanded-top">
              <div className="sv-row">
                <strong>{expandedFeed.label}</strong>
                {videoFeeds.length > 1 && (
                  <div className="sv-row">
                    {videoFeeds.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`chip ${f.id === expandedFeed.id ? 'is-active' : ''}`}
                        onClick={() => {
                          setExpandedFeedId(f.id);
                          resetZoom();
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="sv-row">
                <div className="voice-zoom-controls">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => adjustZoom(-0.25)}
                    disabled={zoom <= 1}
                    title={ui("ui.Zoom out")}
                  >
                    <ZoomOut size={14} />
                  </button>
                  <span>{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => adjustZoom(0.25)}
                    disabled={zoom >= 4}
                    title={ui("ui.Zoom in")}
                  >
                    <ZoomIn size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={resetZoom}
                    disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
                    title={ui("ui.Reset zoom (Ctrl/Cmd+0)")}
                  >
                    <RotateCcw size={13} />
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setExpandedFeedId(null);
                    resetZoom();
                  }}
                >
                  <X size={14} /> {ui("ui.Close viewer")}
                </button>
              </div>
            </div>

            <div
              className={`voice-expanded-canvas ${zoom > 1 ? (isPanning ? 'is-panning' : 'is-pannable') : ''}`}
              onWheel={(e) => {
                e.preventDefault();
                adjustZoom(e.deltaY < 0 ? 0.25 : -0.25);
              }}
              onPointerDown={(e) => {
                if (zoom <= 1) return;
                setIsPanning(true);
                panOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!isPanning) return;
                setPan({
                  x: panOriginRef.current.panX + (e.clientX - panOriginRef.current.x),
                  y: panOriginRef.current.panY + (e.clientY - panOriginRef.current.y),
                });
              }}
              onPointerUp={() => setIsPanning(false)}
              onPointerCancel={() => setIsPanning(false)}
            >
              <StreamVideo
                stream={expandedFeed.stream}
                muted
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})${expandedFeed.kind === 'camera' ? ' scaleX(-1)' : ''}`,
                }}
              />
            </div>

            {renderCallControls(true)}
          </div>
        )}
      </div>
    );
  }

  // ── Voice Directory View (Not in a call) ──────────────────────────────────

  return (
    <div className="view-page">
      <div className="view-scroll">
        <div className="voice-dir">
          {voice.status === 'connecting' && (
            <div className="sv-banner" role="status">{ui("ui.Connecting to voice…")}
              <button type="button" className="btn btn-sm" onClick={voice.leaveRoom}>{ui("ui.Cancel")}</button>
            </div>
          )}
          {voice.error && (
            <div className="sv-banner is-error" role="alert">
              {voice.error}
              <button type="button" className="btn btn-sm" onClick={voice.leaveRoom}>{ui("ui.Dismiss")}</button>
            </div>
          )}
          {dirError && (
            <div className="sv-banner is-error">
              <span>{dirError}</span>
              <button type="button" className="icon-btn" onClick={() => setDirError(null)} aria-label={ui("ui.Dismiss")}>
                <X size={14} />
              </button>
            </div>
          )}

          {/* Current auto-matched console/game voice room (never auto-joins) */}
          <section className={`voice-game-card ${gameRoom ? '' : 'is-empty'}`}>
            <div className="voice-game-meta">
              <div className="voice-game-icon">
                <Gamepad2 size={20} />
              </div>
              <div className="voice-game-text">
                {gameRoom ? (
                  <>
                    <h3>{gameRoom.title || `Game Voice · ${gameRoom.code}`}</h3>
                    <p>
                      {ui("ui.Matched to your current console session ·")}{' '}
                      <strong>
                        {gameRoom.count ?? gameRoom.members ?? 0} / {gameRoom.capacity ?? gameRoom.max_members ?? 8}
                      </strong>{' '}
                      {ui("ui.in voice · Code")} <span className="sv-mono">{gameRoom.code}</span>
                    </p>
                  </>
                ) : (
                  <>
                    <h3>{ui("ui.No active console game voice room")}</h3>
                    <p>
                      {ui("ui.When your linked console joins a supported online gathering, its voice room appears here so you can choose to join.")}
                    </p>
                  </>
                )}
              </div>
            </div>
            {gameRoom && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void voice.joinRoom(gameRoom.code, { title: gameRoom.title })}
              >
                <PhoneCall size={14} /> {ui("ui.Join voice")}
              </button>
            )}
          </section>

          {/* Start a room & Join by 6-char room code */}
          <section className="voice-actions-bar">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busyAction !== null}
              onClick={() => void handleCreateRoom(true)}
            >
              <Plus size={14} /> {ui("ui.Start public room")}
            </button>
            <button
              type="button"
              className="btn"
              disabled={busyAction !== null}
              onClick={() => void handleCreateRoom(false)}
            >
              <KeyRound size={14} /> {ui("ui.Create private code room")}
            </button>
            <form className="voice-code-form" onSubmit={(e) => void handleJoinByCode(e)}>
              <input
                type="text"
                className="input voice-code-input"
                placeholder={ui("ui.6-char code")}
                maxLength={6}
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                aria-label={ui("ui.Join by 6-character room code")}
              />
              <button
                type="submit"
                className="btn"
                disabled={busyAction !== null || roomCodeInput.trim().length !== 6}
              >
                {ui("ui.Join")}
              </button>
            </form>
          </section>

          {/* Occupied public voice rooms (refreshed every 20s) */}
          <section>
            <div className="sv-section-head">
              <h3 className="sv-section-title">
                <Users size={13} /> {ui("ui.Public voice rooms (")}{publicRooms.length})
              </h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => void loadDirectory()}
                title={ui("ui.Refresh public rooms")}
                aria-label={ui("ui.Refresh public rooms")}
              >
                <RefreshCw size={14} />
              </button>
            </div>
            {publicRooms.length === 0 ? (
              <div className="surface-card sv-muted" style={{ fontSize: 12.5 }}>
                {ui("ui.No occupied public voice rooms right now. Start a public room above to invite others.")}
              </div>
            ) : (
              <div className="voice-rooms-grid">
                {publicRooms.map((rm) => {
                  const count = rm.count ?? rm.members ?? 0;
                  const cap = rm.capacity ?? rm.max_members ?? 8;
                  const pct = Math.min(100, Math.round((count / Math.max(1, cap)) * 100));
                  return (
                    <div key={rm.code} className="voice-room-card">
                      <div className="voice-room-card-top">
                        <div>
                          <div className="voice-room-title">{rm.title || `Room ${rm.code}`}</div>
                          <span className="sv-faint sv-mono" style={{ fontSize: 11.5 }}>
                            {rm.code}
                          </span>
                        </div>
                        <span className="badge badge-teal">
                          {count} / {cap}
                        </span>
                      </div>
                      <div className="voice-seat-bar">
                        <div className="voice-seat-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="sv-row">
                        <span className="sv-faint" style={{ fontSize: 11.5 }}>
                          {cap - count > 0 ? `${cap - count} open seats` : ui("ui.Room full")}
                        </span>
                        <span className="sv-spacer" />
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={count >= cap}
                          onClick={() => void voice.joinRoom(rm.code, { title: rm.title })}
                        >
                          {ui("ui.Join")}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Two columns: Recent calls + Audio setup quick bar */}
          <div className="voice-dir-columns">
            {/* Recent calls */}
            <section className="surface-card">
              <div className="sv-section-head">
                <h3 className="sv-section-title">
                  <PhoneCall size={13} /> {ui("ui.Recent calls")}
                </h3>
                <div className="sv-row">
                  <button
                    type="button"
                    className={`chip ${missedOnly ? 'is-active' : ''}`}
                    onClick={() => setMissedOnly((m) => !m)}
                  >
                    <PhoneMissed size={12} /> {ui("ui.Missed")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={callHistory.length === 0 || busyAction === 'clear-history'}
                    onClick={() => void handleClearHistory()}
                  >
                    <Trash2 size={12} /> {ui("ui.Clear")}
                  </button>
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <p className="sv-muted" style={{ margin: '8px 0 4px', fontSize: 12.5 }}>
                  {missedOnly ? ui("ui.No missed calls.") : ui("ui.No recent calls yet.")}
                </p>
              ) : (
                <div className="voice-history-list">
                  {filteredHistory.map((entry, i) => {
                    const isMissed = entry.outcome === 'missed' || entry.outcome === 'unanswered' || entry.outcome === 'declined';
                    return (
                      <div key={`${entry.target}-${entry.started}-${i}`} className="voice-history-row">
                        <div className="sv-row" style={{ minWidth: 0, flex: 1 }}>
                          <span className={isMissed ? 'sv-muted' : 'sv-faint'}>
                            {entry.outcome === 'missed' ? (
                              <PhoneMissed size={15} color="var(--danger)" />
                            ) : entry.outcome === 'outgoing' ? (
                              <PhoneOutgoing size={15} />
                            ) : (
                              <PhoneIncoming size={15} />
                            )}
                          </span>
                          <div className="voice-history-meta">
                            <span className="voice-history-name">{entry.name}</span>
                            <span className="voice-history-sub">
                              <span>{entry.outcome}</span>
                              {entry.seconds > 0 && <span>· {formatDuration(entry.seconds)}</span>}
                              <span>· {formatRelativeTime(entry.started)}</span>
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setCallbackConfirm(entry)}
                        >
                          <PhoneCall size={12} /> {ui("ui.Callback")}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Audio setup quick bar */}
            <section className="surface-card voice-audio-panel">
              <div className="sv-section-head" style={{ marginBottom: 4 }}>
                <h3 className="sv-section-title">
                  <Mic size={13} /> {ui("ui.Audio setup")}
                </h3>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void loadDevices()}
                  title={ui("ui.Refresh audio devices")}
                >
                  <RefreshCw size={12} />
                </button>
              </div>

              <div className="voice-field">
                <label htmlFor="voice-mic-select">{ui("ui.Microphone")}</label>
                <select
                  id="voice-mic-select"
                  className="select"
                  value={prefs.audioInputId}
                  onChange={(e) => updatePrefs({ audioInputId: e.target.value })}
                >
                  <option value="">{ui("ui.System default microphone")}</option>
                  {audioInputs.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Microphone ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="voice-field">
                <label htmlFor="voice-spk-select">{ui("ui.Speaker / output")}</label>
                <select
                  id="voice-spk-select"
                  className="select"
                  value={prefs.audioOutputId}
                  onChange={(e) => updatePrefs({ audioOutputId: e.target.value })}
                >
                  <option value="">{ui("ui.System default output")}</option>
                  {audioOutputs.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Speaker ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="voice-field">
                <label htmlFor="voice-ptt-select">{ui("ui.Push-to-Talk key")}</label>
                <select
                  id="voice-ptt-select"
                  className="select"
                  value={prefs.pttKey}
                  onChange={(e) => updatePrefs({ pttKey: e.target.value as LayoutPreferences['pttKey'] })}
                >
                  <option value="">{ui("ui.Open mic (no Push-to-Talk)")}</option>
                  <option value="F6">F6</option>
                  <option value="F7">F7</option>
                  <option value="F8">F8</option>
                  <option value="F9">F9</option>
                </select>
              </div>

              <SpeakerTest output={prefs.audioOutputId} />
              <div className="voice-processing">
                <label>
                  <input type="checkbox" checked={prefs.echoCancellation ?? true}
                    onChange={(e) => { stopMicTest(); updatePrefs({ echoCancellation: e.target.checked }); }} />
                  {ui("ui.Echo cancellation")}
                </label>
                <label>
                  <input type="checkbox" checked={prefs.noiseSuppression ?? true}
                    onChange={(e) => { stopMicTest(); updatePrefs({ noiseSuppression: e.target.checked }); }} />
                  {ui("ui.Noise suppression")}
                </label>
                <span className="sv-muted">{ui("ui.Applies to the next mic check or call on supported devices.")}</span>
              </div>

              {/* Local 15-second Microphone Check (no signaling) */}
              <div className="voice-mic-check">
                <div className="sv-row">
                  <span style={{ fontSize: 12, fontWeight: 550 }}>{ui("ui.15-second Microphone Check")}</span>
                  <span className="sv-spacer" />
                  {micTestActive ? (
                    <button type="button" className="btn btn-sm btn-danger" onClick={stopMicTest}>
                      {ui("ui.Stop (")}{micTestSeconds}s)
                    </button>
                  ) : (
                    <button type="button" className="btn btn-sm" onClick={() => void startMicTest()}>
                      <Mic size={12} /> {ui("ui.Test mic")}
                    </button>
                  )}
                </div>
                <div className="voice-meter-track" role="meter" aria-label={ui("ui.Microphone level")} aria-valuenow={micLevel} aria-valuemin={0} aria-valuemax={100}>
                  <div className="voice-meter-fill" style={{ width: `${micLevel}%` }} />
                </div>
                <span className="sv-faint" style={{ fontSize: 11 }}>
                  {micTestError
                    ? micTestError
                    : micTestActive
                      ? ui("ui.Local level meter only — no audio is sent over the network.")
                      : ui("ui.Checks local microphone input for 15 seconds without joining a room.")}
                </span>
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Callback Confirmation Modal */}
      {callbackConfirm && (
        <div className="modal-backdrop" onClick={() => setCallbackConfirm(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{ui("ui.Confirm callback")}</h3>
              <button type="button" className="icon-btn" onClick={() => setCallbackConfirm(null)} aria-label={ui("ui.Close")}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ margin: 0, fontSize: 13 }}>
                {ui("ui.Start a voice call with")} <strong>{callbackConfirm.name}</strong>
                {callbackConfirm.group ? ' (group call)' : ''}{ui("ui.? Your microphone will connect once you join.")}
              </p>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setCallbackConfirm(null)}>
                {ui("ui.Cancel")}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void handleConfirmCallback()}>
                <PhoneCall size={14} /> {ui("ui.Start call")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
