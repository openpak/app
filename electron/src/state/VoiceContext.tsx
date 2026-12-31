import { useInterfaceText } from '../i18n/interfaceText';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  CONSOLE_MAX_BITRATE_BPS,
  CONSOLE_MAX_FRAMERATE,
  CONSOLE_MAX_VIEWERS,
  microphoneSettings,
  prepareVideo,
  publishTrack,
  replaceAudioSenderTrack,
  type VideoSlot,
  type VideoSources,
} from './voiceMedia';
import { useApp } from './AppContext';
import type { VoicePeer, VoiceRoom } from '../api/types';
import { platformBridge } from '../platform/bridge';

export interface PeerStats {
  rttMs?: number;
  jitterMs?: number;
  lossPct?: number;
}

export interface ActiveConsoleStream {
  source: 'switch' | 'harbor';
  deviceName: string;
  titleName?: string;
  host: string;
  port: number;
  width: number;
  height: number;
  fps: number;
}

export interface VoiceContextValue {
  room: VoiceRoom | null;
  status: 'idle' | 'connecting' | 'connected' | 'error';
  error: string | null;
  peers: VoicePeer[];
  selfId: string | null;
  muted: boolean;
  deafened: boolean;
  speaking: boolean;
  cameraOn: boolean;
  screenOn: boolean;
  consoleStreamInfo: ActiveConsoleStream | null;
  consoleAudioVolume: number;
  localCameraStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  remoteVideoStreams: Record<string, MediaStream>;
  peerVolumes: Record<string, number>;
  peerLocalMuted: Record<string, boolean>;
  peerStats: Record<string, PeerStats>;
  pttActive: boolean;
  pttToggle: boolean;
  joinRoom: (code: string, opts?: { answer?: boolean; title?: string }) => Promise<void>;
  leaveRoom: () => void;
  toggleMute: () => void;
  toggleDeafen: () => void;
  setPeerVolume: (peerId: string, volume: number) => void;
  togglePeerLocalMute: (peerId: string) => void;
  startCamera: (deviceId?: string) => Promise<void>;
  stopCamera: () => void;
  startScreenShare: (sourceId?: string) => Promise<void>;
  stopScreenShare: () => void;
  startConsoleStream: (stream: MediaStream, info: ActiveConsoleStream, onStop?: () => void) => Promise<void>;
  stopConsoleStream: () => void;
  setConsoleAudioVolume: (volume: number) => void;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

export function VoiceProvider({ children }: { children: ReactNode }) {
  const ui = useInterfaceText();
  const { client, account, isDemo, prefs, unreadTotal, dmUnreadTotal, presenceMode } = useApp();

  const [room, setRoom] = useState<VoiceRoom | null>(null);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [peers, setPeers] = useState<VoicePeer[]>([]);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [consoleStreamInfo, setConsoleStreamInfo] = useState<ActiveConsoleStream | null>(null);
  const [consoleAudioVolume, setConsoleAudioVolumeState] = useState(0.75);
  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteVideoStreams, setRemoteVideoStreams] = useState<Record<string, MediaStream>>({});
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});
  const [peerLocalMuted, setPeerLocalMuted] = useState<Record<string, boolean>>({});
  const [peerStats, setPeerStats] = useState<Record<string, PeerStats>>({});
  const [pttActive, setPttActive] = useState(false);

  const [pttToggle, setPttToggle] = useState(false);
  const videoSources = useRef<VideoSources>({ camera: null, screen: null });
  const captureEpoch = useRef({ camera: 0, screen: 0 });
  const cancelRecovery = useRef<(() => void) | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const joinEpochRef = useRef(0);
  const localAudioRef = useRef<MediaStream | null>(null);
  const mixedAudioRef = useRef<{
    ctx: AudioContext;
    micGain: GainNode | null;
    gameGain: GainNode;
    stream: MediaStream;
  } | null>(null);
  const consoleStopCbRef = useRef<(() => void) | null>(null);
  const consoleStreamInfoRef = useRef<ActiveConsoleStream | null>(null);
  const consoleVolumeRef = useRef(0.75);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const iceServersRef = useRef<RTCIceServer[]>([]);
  const playbackRef = useRef({ peerLocalMuted, peerVolumes });
  playbackRef.current = { peerLocalMuted, peerVolumes };
  const mutedRef = useRef(false);
  const deafenedRef = useRef(false);
  const pttActiveRef = useRef(false);
  const pttKeyRef = useRef(prefs.pttKey);
  pttKeyRef.current = prefs.pttKey;
  mutedRef.current = muted;
  deafenedRef.current = deafened;
  pttActiveRef.current = pttActive;

  const applyMicTrackState = useCallback(() => {
    const stream = localAudioRef.current;

    const pttEnabled = Boolean(pttKeyRef.current);
    const shouldTransmit = !mutedRef.current && !deafenedRef.current && (!pttEnabled || pttActiveRef.current);
    if (mixedAudioRef.current) {
      // Keep mic track enabled while mixed so game audio stays live when muted.
      for (const track of stream?.getAudioTracks() ?? []) {
        track.enabled = true;
      }
      if (mixedAudioRef.current.micGain) {
        mixedAudioRef.current.micGain.gain.value = shouldTransmit ? 1 : 0;
      }
    } else {
      for (const track of stream?.getAudioTracks() ?? []) {
        track.enabled = shouldTransmit;
      }
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'state',
          muted: !stream || !shouldTransmit,
          speaking: shouldTransmit && speaking,
        }),
      );
    }
  }, [speaking]);

  const teardownConsoleAudioMixer = useCallback(() => {
    const mixer = mixedAudioRef.current;
    if (!mixer) return;
    mixedAudioRef.current = null;
    const rawMicTrack = localAudioRef.current?.getAudioTracks()[0] ?? null;
    for (const pc of pcsRef.current.values()) {
      void replaceAudioSenderTrack(pc, rawMicTrack).catch(() => {});
    }
    mixer.stream.getTracks().forEach((t) => t.stop());
    void mixer.ctx.close().catch(() => {});
    applyMicTrackState();
  }, [applyMicTrackState]);

  const stopCapture = useCallback((slot: VideoSlot) => {
    captureEpoch.current[slot]++;
    const stream = videoSources.current[slot];
    videoSources.current[slot] = null;
    stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    if (stream) {
      for (const pc of pcsRef.current.values()) void publishTrack(pc, slot, null).catch(() => {});
    }
    if (slot === 'camera') {
      setLocalCameraStream(null);
      setCameraOn(false);
    } else {
      if (consoleStopCbRef.current) {
        const cb = consoleStopCbRef.current;
        consoleStopCbRef.current = null;
        try {
          cb();
        } catch {
          // ignore cleanup error
        }
      }
      consoleStreamInfoRef.current = null;
      setConsoleStreamInfo(null);
      teardownConsoleAudioMixer();
      setLocalScreenStream(null);
      setScreenOn(false);
    }
  }, [teardownConsoleAudioMixer]);
  const stopCamera = useCallback(() => stopCapture('camera'), [stopCapture]);
  const stopScreenShare = useCallback(() => stopCapture('screen'), [stopCapture]);
  const stopConsoleStream = useCallback(() => stopCapture('screen'), [stopCapture]);

  const setConsoleAudioVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    consoleVolumeRef.current = clamped;
    setConsoleAudioVolumeState(clamped);
    if (mixedAudioRef.current) {
      mixedAudioRef.current.gameGain.gain.value = clamped;
    }
  }, []);

  const disconnectPeers = useCallback(() => {
    for (const pc of pcsRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    pcsRef.current.clear();
    for (const el of audioElsRef.current.values()) {
      el.pause();
      el.srcObject = null;
    }
    audioElsRef.current.clear();
    setRemoteVideoStreams({});
    setPeers([]);
    setPeerStats({});
    setSpeaking(false);
    stopCamera();
    stopScreenShare();
  }, [stopCamera, stopScreenShare]);

  const teardownMediaAndPeers = useCallback(() => {
    cancelRecovery.current?.();
    cancelRecovery.current = null;
    disconnectPeers();
    localAudioRef.current?.getTracks().forEach((t) => t.stop());
    localAudioRef.current = null;
    setRoom(null);
    setSelfId(null);
    setPttActive(false);
  }, [disconnectPeers]);

  const leaveRoom = useCallback(() => {
    joinEpochRef.current += 1;
    if (wsRef.current) {
      const old = wsRef.current;
      wsRef.current = null;
      old.onopen = null;
      old.onmessage = null;
      old.onerror = null;
      old.onclose = null;
      try {
        old.close(1000, 'leave');
      } catch {
        // ignore
      }
    }
    teardownMediaAndPeers();
    setStatus('idle');
    setError(null);
  }, [teardownMediaAndPeers]);

  // Tear down voice on sign-out
  useEffect(() => {
    if (!account) leaveRoom();
  }, [account, leaveRoom]);

  useEffect(() => () => leaveRoom(), [leaveRoom]);

  // Mute mic & stop video when closing to tray
  useEffect(() => {
    return platformBridge.onWindowHiddenToTray(() => {
      setMuted(true);
      mutedRef.current = true;
      stopCamera();
      stopScreenShare();
      applyMicTrackState();
    });
  }, [applyMicTrackState, stopCamera, stopScreenShare]);

  // Tray actions for voice controls
  useEffect(() => {
    return platformBridge.onTrayAction((action) => {
      if (action === 'voice-mute') {
        setMuted((m) => !m);
      } else if (action === 'voice-deafen') {
        setDeafened((d) => !d);
      } else if (action === 'voice-leave') {
        leaveRoom();
      }
    });
  }, [leaveRoom]);

  // Sync tray icon & state
  useEffect(() => {
    void platformBridge.syncTray({
      unreadCount: unreadTotal,
      dmUnread: dmUnreadTotal,
      dnd: presenceMode === 'dnd',
      inVoice: Boolean(room),
      voiceMuted: muted,
      voiceDeafened: deafened,
      voiceLabel: room?.title || room?.code,
      authenticated: Boolean(account),
    });
  }, [account, deafened, dmUnreadTotal, muted, presenceMode, room, unreadTotal]);

  // Apply mute/deafen/PTT changes to audio elements & tracks
  useEffect(() => {
    applyMicTrackState();
    for (const [peerId, el] of audioElsRef.current.entries()) {
      const localMuted = Boolean(peerLocalMuted[peerId]);
      el.muted = deafened || localMuted;
      const vol = peerVolumes[peerId] ?? 1;
      el.volume = Math.max(0, Math.min(1, vol));
    }
  }, [applyMicTrackState, deafened, muted, peerLocalMuted, peerVolumes, pttActive, prefs.pttKey]);

  // Push-to-Talk key listener (foreground keyboard + Electron global shortcut)
  useEffect(() => {
    setPttToggle(false);
    setPttActive(false);
    if (!prefs.pttKey || status !== 'connected') {
      void platformBridge.setPttKey('');
      return;
    }
    let registered = false;
    let active = true;
    void platformBridge.setPttKey(prefs.pttKey).then((ok) => {
      if (!active) return;
      registered = ok;
      if (ok) setPttActive(false);
      setPttToggle(ok);
    }).catch(() => {});
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== prefs.pttKey) return;
      e.preventDefault();
      if (!registered && !e.repeat) setPttActive(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!registered && e.key === prefs.pttKey) setPttActive(false);
    };
    const onBlur = () => setPttActive(false);
    const unsubGlobal = platformBridge.onPttState(setPttActive);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      active = false;
      unsubGlobal();
      void platformBridge.setPttKey('');
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [prefs.pttKey, status]);

  // Desktop voice hotkeys: Ctrl/Cmd+Shift+M (mute), Ctrl/Cmd+Shift+D (deafen)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!room) return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setMuted((m) => !m);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setDeafened((d) => !d);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [room]);

  // Periodic WebRTC audio stats (local only, every 2s)
  useEffect(() => {
    if (status !== 'connected') return;
    if (isDemo) {
      setPeerStats({
        'acc-marta': { rttMs: 24, jitterMs: 3.1, lossPct: 0 },
        'acc-kenji': { rttMs: 31, jitterMs: 4.2, lossPct: 0.2 },
      });
      return;
    }
    let active = true;
    const timer = window.setInterval(async () => {
      const next: Record<string, PeerStats> = {};
      for (const [peerId, pc] of pcsRef.current.entries()) {
        try {
          const stats = await pc.getStats();
          let rttMs: number | undefined;
          let jitterMs: number | undefined;
          let lossPct: number | undefined;
          stats.forEach((report: any) => {
            if (report.type === 'candidate-pair' && report.state === 'succeeded' && typeof report.currentRoundTripTime === 'number') {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
            if (report.type === 'inbound-rtp' && report.kind === 'audio') {
              if (typeof report.jitter === 'number') jitterMs = Math.round(report.jitter * 10000) / 10;
              const recv = Number(report.packetsReceived || 0);
              const lost = Number(report.packetsLost || 0);
              if (recv + lost > 0) lossPct = Math.round((lost / (recv + lost)) * 1000) / 10;
            }
          });
          next[peerId] = { rttMs, jitterMs, lossPct };
        } catch {
          // ignore
        }
      }
      if (active) setPeerStats(next);
    }, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [isDemo, status]);

  const createPeerConnection = useCallback(
    (peerId: string, offering: boolean) => {
      const existing = pcsRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      pcsRef.current.set(peerId, pc);

      const outboundAudio = mixedAudioRef.current?.stream ?? localAudioRef.current;
      if (outboundAudio) {
        for (const track of outboundAudio.getAudioTracks()) {
          pc.addTrack(track, outboundAudio);
        }
      }

      if (offering && !outboundAudio) pc.addTransceiver('audio', { direction: 'recvonly' });
      const current = () => pcsRef.current.get(peerId) === pc;
      pc.onicecandidate = (ev) => {
        if (!current()) return;
        if (ev.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'signal', to: peerId, data: { candidate: ev.candidate } }),
          );
        }
      };

      // If the signaling socket survives a network handoff, let the original
      // offerer repair the media path without forcing the room to rejoin.
      let restartAttempted = false;
      pc.oniceconnectionstatechange = async () => {
        if (!offering || !current()) return;
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          restartAttempted = false;
          return;
        }
        if (pc.iceConnectionState !== 'failed' || pc.signalingState !== 'stable' || restartAttempted) return;
        restartAttempted = true;
        try {
          const offer = await pc.createOffer({ iceRestart: true });
          if (!current()) return;
          await pc.setLocalDescription(offer);
          if (current() && wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'signal', to: peerId, data: { sdp: pc.localDescription } }));
          }
        } catch {
          if (current()) setError(ui("ui.Could not reconnect audio. Leave and rejoin to retry."));
        }
      };

      pc.ontrack = (ev) => {
        if (!current()) return;
        const stream = new MediaStream([ev.track]);
        if (ev.track.kind === 'video') {
          const key = peerId + ':' + ev.track.id;
          const show = () => {
            if (current()) setRemoteVideoStreams((prev) => ({ ...prev, [key]: stream }));
          };
          const hide = () => {
            if (!current()) return;
            setRemoteVideoStreams((prev) => {
              const copy = { ...prev };
              delete copy[key];
              return copy;
            });
          };
          ev.track.onmute = hide;
          ev.track.onended = hide;
          ev.track.onunmute = show;
          if (!ev.track.muted) show();
          return;
        }
        let el = audioElsRef.current.get(peerId);
        if (!el) {
          el = new Audio();
          el.autoplay = true;
          if (prefs.audioOutputId && 'setSinkId' in el) {
            (el as any).setSinkId(prefs.audioOutputId).catch(() => {});
          }
          audioElsRef.current.set(peerId, el);
        }
        el.srcObject = stream;
        el.muted = deafenedRef.current || Boolean(playbackRef.current.peerLocalMuted[peerId]);
        el.volume = Math.max(0, Math.min(1, playbackRef.current.peerVolumes[peerId] ?? 1));
        void el.play().catch(() => {});
      };

      return pc;
    },
    [prefs.audioOutputId],
  );

  const joinRoom = useCallback(
    async (code: string, opts: { answer?: boolean; title?: string } = {}) => {
      leaveRoom();
      const epoch = ++joinEpochRef.current;
      setStatus('connecting');
      setError(null);

      if (isDemo) {
        setRoom({ code, kind: 'public', title: opts.title || `Voice · ${code}`, max_members: 8, count: 3 });
        setSelfId(account?.account_id || 'acc-tobagin');
        setPeers([
          { id: 'acc-marta', name: '@marta', muted: false, speaking: true },
          { id: 'acc-kenji', name: '@kenji', muted: true, speaking: false },
        ]);
        setStatus('connected');
        return;
      }

      if (!client.token) {
        setStatus('error');
        setError(ui("ui.Sign in required to join voice."));
        return;
      }

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError(ui("ui.No microphone available. Joined listen-only."));
        } else {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: microphoneSettings(prefs),
            video: false,
          });
          if (epoch !== joinEpochRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          localAudioRef.current = stream;
          applyMicTrackState();
        }
      } catch {
        if (epoch !== joinEpochRef.current) return;
        setError(ui("ui.Microphone permission unavailable — joined listen-only."));
      }

      if (epoch !== joinEpochRef.current) return;

      const token = client.token;
      let welcomed = false;
      let attempts = 0;
      let terminal = false;
      let retry: number | undefined;
      let handshake: number | undefined;
      const valid = () => epoch === joinEpochRef.current && client.token === token;
      const retryNow = () => {
        if (!valid() || retry === undefined) return;
        window.clearTimeout(retry);
        retry = undefined;
        connect();
      };
      cancelRecovery.current = () => {
        window.clearTimeout(retry);
        window.clearTimeout(handshake);
        window.removeEventListener('online', retryNow);
      };
      window.addEventListener('online', retryNow);

      function connect() {
        let ws: WebSocket;
        try {
          ws = new WebSocket(client.voiceWsUrl(code, !welcomed && opts.answer), [
            'openpak-voice',
            `bearer.${token}`,
          ]);
        } catch {
          teardownMediaAndPeers();
          setError(ui("ui.Could not open voice connection."));
          setStatus('error');
          return;
        }
        wsRef.current = ws;
        handshake = window.setTimeout(() => {
          if (wsRef.current === ws) ws.close(4000, 'Join timeout');
        }, 15000);
        const handleFrame = async (ev: MessageEvent) => {
          if (wsRef.current !== ws) return;
          let msg: any;
          try {
            msg = JSON.parse(String(ev.data));
          } catch {
            return;
          }
          if (msg.type === 'welcome') {
            if (welcomed) setError(localAudioRef.current ? null : 'Joined listen-only.');
            welcomed = true;
            attempts = 0;
            window.clearTimeout(handshake);
            applyMicTrackState();
            setSelfId(msg.self);
            setRoom(msg.room ?? { code, kind: 'public', title: opts.title || code, max_members: 8 });
            iceServersRef.current = Array.isArray(msg.ice_servers) ? msg.ice_servers : [];
            const peerList: VoicePeer[] = Array.isArray(msg.peers) ? msg.peers : [];
            setPeers(peerList);
            setStatus('connected');
            // Newcomer sends offers to all existing peers
            for (const p of peerList) {
              if (p.id === msg.self) continue;
              if (wsRef.current !== ws) return;
              const pc = createPeerConnection(p.id, true);
              const cappedSources: VideoSources =
                consoleStreamInfoRef.current && pcsRef.current.size > CONSOLE_MAX_VIEWERS
                  ? { ...videoSources.current, screen: null }
                  : videoSources.current;
              await prepareVideo(pc, cappedSources, true);
              if (consoleStreamInfoRef.current && cappedSources.screen) {
                const track = cappedSources.screen.getVideoTracks()[0] ?? null;
                await publishTrack(pc, 'screen', track, {
                  maxBitrate: CONSOLE_MAX_BITRATE_BPS,
                  maxFramerate: CONSOLE_MAX_FRAMERATE,
                });
              }
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              ws.send(JSON.stringify({ type: 'signal', to: p.id, data: { sdp: pc.localDescription } }));
            }
          } else if (msg.type === 'join' && msg.peer) {
            setPeers((prev) => [...prev.filter((p) => p.id !== msg.peer.id), msg.peer]);
          } else if (msg.type === 'leave' && msg.id) {
            setPeers((prev) => prev.filter((p) => p.id !== msg.id));
            setRemoteVideoStreams((prev) => Object.fromEntries(
              Object.entries(prev).filter(([key]) => !key.startsWith(msg.id + ':')),
            ));
            pcsRef.current.get(msg.id)?.close();
            pcsRef.current.delete(msg.id);
            const el = audioElsRef.current.get(msg.id);
            if (el) {
              el.pause();
              el.srcObject = null;
              audioElsRef.current.delete(msg.id);
            }
          } else if (msg.type === 'state' && msg.id) {
            setPeers((prev) =>
              prev.map((p) => (p.id === msg.id ? { ...p, muted: Boolean(msg.muted), speaking: Boolean(msg.speaking) } : p)),
            );
          } else if (msg.type === 'signal' && msg.from && msg.data) {
            const pc = createPeerConnection(msg.from, false);
            if (msg.data.sdp) {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.data.sdp));
              if (msg.data.sdp.type === 'offer') {
                const cappedSources: VideoSources =
                  consoleStreamInfoRef.current && pcsRef.current.size > CONSOLE_MAX_VIEWERS
                    ? { ...videoSources.current, screen: null }
                    : videoSources.current;
                await prepareVideo(pc, cappedSources, false);
                if (consoleStreamInfoRef.current && cappedSources.screen) {
                  const track = cappedSources.screen.getVideoTracks()[0] ?? null;
                  await publishTrack(pc, 'screen', track, {
                    maxBitrate: CONSOLE_MAX_BITRATE_BPS,
                    maxFramerate: CONSOLE_MAX_FRAMERATE,
                  });
                }
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                ws.send(JSON.stringify({ type: 'signal', to: msg.from, data: { sdp: pc.localDescription } }));
              }
            } else if (msg.data.candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(msg.data.candidate)).catch(() => {});
            }
          } else if (msg.type === 'error' || msg.type === 'declined') {
            terminal = true;
            if (msg.type === 'declined') {
              setError(ui("ui.Call declined."));
              return;
            }
            setError(msg.message || msg.code || 'Voice connection error');
            setStatus('error');
          }
        };

        // Incoming ICE must wait until the corresponding offer has been applied.
        let frames = Promise.resolve();
        ws.onmessage = (ev) => {
          frames = frames.then(() => handleFrame(ev)).catch(() => {
            if (wsRef.current === ws) setError(ui("ui.Could not establish a media connection."));
          });
        };
        ws.onclose = (event) => {
          if (wsRef.current !== ws) return;
          wsRef.current = null;
          window.clearTimeout(handshake);
          const transient = [1001, 1006, 1011, 1012, 1013, 4000].includes(event.code);
          if (valid() && welcomed && !terminal && transient && attempts < 3) {
            disconnectPeers();
            setStatus('connecting');
            setError(ui("ui.Connection lost. Rejoining with camera and screen sharing off."));
            retry = window.setTimeout(retryNow, 1000 * 2 ** attempts++);
            return;
          }
          teardownMediaAndPeers();
          if (!terminal && event.code !== 1000) setError(ui("ui.Voice disconnected. Join again to retry."));
          setStatus(event.code === 1000 ? 'idle' : 'error');
        };
      }
      connect();
    },
    [account?.account_id, applyMicTrackState, client, createPeerConnection, disconnectPeers, isDemo, leaveRoom, prefs, teardownMediaAndPeers],
  );

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      if (!next && deafenedRef.current) setDeafened(false);
      return next;
    });
  }, []);

  const toggleDeafen = useCallback(() => {
    setDeafened((d) => {
      const next = !d;
      if (next) setMuted(true);
      return next;
    });
  }, []);

  const setPeerVolume = useCallback((peerId: string, volume: number) => {
    setPeerVolumes((prev) => ({ ...prev, [peerId]: volume }));
  }, []);

  const togglePeerLocalMute = useCallback((peerId: string) => {
    setPeerLocalMuted((prev) => ({ ...prev, [peerId]: !prev[peerId] }));
  }, []);

  const publishCapture = useCallback(async (
    slot: VideoSlot,
    epoch: number,
    stream: MediaStream,
    opts?: { maxBitrate?: number; maxFramerate?: number; maxPeers?: number },
  ) => {
    const track = stream.getVideoTracks()[0];
    if (captureEpoch.current[slot] !== epoch || !track) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    videoSources.current[slot] = stream;
    track.onended = () => stopCapture(slot);
    try {
      const peerList = [...pcsRef.current.values()];
      const targets = opts?.maxPeers ? peerList.slice(0, opts.maxPeers) : peerList;
      await Promise.all(
        targets.map((pc) =>
          publishTrack(
            pc,
            slot,
            track,
            opts?.maxBitrate || opts?.maxFramerate
              ? { maxBitrate: opts.maxBitrate, maxFramerate: opts.maxFramerate }
              : undefined,
          ),
        ),
      );
    } catch (error) {
      if (captureEpoch.current[slot] === epoch) stopCapture(slot);
      throw error;
    }
    if (captureEpoch.current[slot] !== epoch) return;
    if (slot === 'camera') {
      setLocalCameraStream(stream);
      setCameraOn(true);
    } else {
      setLocalScreenStream(stream);
      setScreenOn(true);
    }
  }, [stopCapture]);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      if (status !== 'connected') return;
      stopCamera();
      const epoch = captureEpoch.current.camera;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          width: { ideal: 640 },
          height: { ideal: 360 },
          frameRate: { ideal: 24, max: 24 },
        },
        audio: false,
      });
      await publishCapture('camera', epoch, stream);
    },
    [stopCamera, publishCapture, status],
  );

  const startScreenShare = useCallback(
    async (sourceId?: string) => {
      if (status !== 'connected') return;
      stopScreenShare();
      const epoch = captureEpoch.current.screen;
      let stream: MediaStream;
      if (sourceId && platformBridge.isElectron()) {
        stream = await (navigator.mediaDevices as any).getUserMedia({
          audio: false,
          video: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: sourceId,
              maxFrameRate: 15,
            },
          },
        });
      } else {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 15, max: 30 } },
          audio: false,
        });
      }
      await publishCapture('screen', epoch, stream);
    },
    [stopScreenShare, publishCapture, status],
  );

  const startConsoleStream = useCallback(
    async (stream: MediaStream, info: ActiveConsoleStream, onStop?: () => void) => {
      if (status !== 'connected') return;
      stopCapture('screen');
      const epoch = captureEpoch.current.screen;
      consoleStopCbRef.current = onStop ?? null;
      consoleStreamInfoRef.current = info;

      // Mix console game audio with microphone so muting mic keeps game audio live.
      const gameAudioTracks = stream.getAudioTracks();
      if (gameAudioTracks.length > 0 && typeof AudioContext !== 'undefined') {
        try {
          const ctx = new AudioContext({ sampleRate: 48000 });
          const dest = ctx.createMediaStreamDestination();
          const gameGain = ctx.createGain();
          gameGain.gain.value = consoleVolumeRef.current;
          const gameSrc = ctx.createMediaStreamSource(new MediaStream([gameAudioTracks[0]]));
          gameSrc.connect(gameGain).connect(dest);

          let micGain: GainNode | null = null;
          if (localAudioRef.current && localAudioRef.current.getAudioTracks().length > 0) {
            micGain = ctx.createGain();
            const micSrc = ctx.createMediaStreamSource(localAudioRef.current);
            micSrc.connect(micGain).connect(dest);
          }

          mixedAudioRef.current = { ctx, micGain, gameGain, stream: dest.stream };
          applyMicTrackState();
          const mixedTrack = dest.stream.getAudioTracks()[0] ?? null;
          if (mixedTrack) {
            await Promise.all([...pcsRef.current.values()].map((pc) => replaceAudioSenderTrack(pc, mixedTrack)));
          }
        } catch {
          // Proceed video-only if audio mixing fails on this device.
        }
      }

      await publishCapture('screen', epoch, stream, {
        maxBitrate: CONSOLE_MAX_BITRATE_BPS,
        maxFramerate: CONSOLE_MAX_FRAMERATE,
        maxPeers: CONSOLE_MAX_VIEWERS,
      });
      if (captureEpoch.current.screen === epoch) {
        setConsoleStreamInfo(info);
      }
    },
    [applyMicTrackState, publishCapture, status, stopCapture],
  );

  return (
    <VoiceContext.Provider
      value={{
        room,
        status,
        error,
        peers,
        selfId,
        muted,
        deafened,
        speaking,
        cameraOn,
        screenOn,
        consoleStreamInfo,
        consoleAudioVolume,
        localCameraStream,
        localScreenStream,
        remoteVideoStreams,
        peerVolumes,
        peerLocalMuted,
        peerStats,
        pttActive,
        pttToggle,
        joinRoom,
        leaveRoom,
        toggleMute,
        toggleDeafen,
        setPeerVolume,
        togglePeerLocalMute,
        startCamera,
        stopCamera,
        startScreenShare,
        stopScreenShare,
        startConsoleStream,
        stopConsoleStream,
        setConsoleAudioVolume,
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}

export function useVoice(): VoiceContextValue {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error('useVoice must be used inside VoiceProvider');
  return ctx;
}
