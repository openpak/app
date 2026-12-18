import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useApp } from './AppContext';
import type { VoicePeer, VoiceRoom } from '../api/types';
import { platformBridge } from '../platform/bridge';

export interface PeerStats {
  rttMs?: number;
  jitterMs?: number;
  lossPct?: number;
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
  localCameraStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  remoteVideoStreams: Record<string, MediaStream>;
  peerVolumes: Record<string, number>;
  peerLocalMuted: Record<string, boolean>;
  peerStats: Record<string, PeerStats>;
  pttActive: boolean;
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
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

export function VoiceProvider({ children }: { children: ReactNode }) {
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
  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteVideoStreams, setRemoteVideoStreams] = useState<Record<string, MediaStream>>({});
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});
  const [peerLocalMuted, setPeerLocalMuted] = useState<Record<string, boolean>>({});
  const [peerStats, setPeerStats] = useState<Record<string, PeerStats>>({});
  const [pttActive, setPttActive] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const joinEpochRef = useRef(0);
  const localAudioRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const iceServersRef = useRef<RTCIceServer[]>([]);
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
    if (!stream) return;
    const pttEnabled = Boolean(pttKeyRef.current);
    const shouldTransmit = !mutedRef.current && !deafenedRef.current && (!pttEnabled || pttActiveRef.current);
    for (const track of stream.getAudioTracks()) {
      track.enabled = shouldTransmit;
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'state',
          muted: !shouldTransmit,
          speaking: shouldTransmit && speaking,
        }),
      );
    }
  }, [speaking]);

  const stopCamera = useCallback(() => {
    setLocalCameraStream((prev) => {
      prev?.getTracks().forEach((t) => t.stop());
      return null;
    });
    setCameraOn(false);
  }, []);

  const stopScreenShare = useCallback(() => {
    setLocalScreenStream((prev) => {
      prev?.getTracks().forEach((t) => t.stop());
      return null;
    });
    setScreenOn(false);
  }, []);

  const teardownMediaAndPeers = useCallback(() => {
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
    localAudioRef.current?.getTracks().forEach((t) => t.stop());
    localAudioRef.current = null;
    stopCamera();
    stopScreenShare();
    setRemoteVideoStreams({});
    setPeers([]);
    setPeerStats({});
    setRoom(null);
    setSelfId(null);
    setSpeaking(false);
  }, [stopCamera, stopScreenShare]);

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
    if (!prefs.pttKey) {
      setPttActive(false);
      void platformBridge.setPttKey('');
      return;
    }
    void platformBridge.setPttKey(prefs.pttKey);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === prefs.pttKey && !e.repeat) setPttActive(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === prefs.pttKey) setPttActive(false);
    };
    const onBlur = () => setPttActive(false);
    const unsubGlobal = platformBridge.onPttState(setPttActive);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      unsubGlobal();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [prefs.pttKey]);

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
      setPeerStats(next);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [isDemo, status]);

  const createPeerConnection = useCallback(
    (peerId: string) => {
      const existing = pcsRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      pcsRef.current.set(peerId, pc);

      if (localAudioRef.current) {
        for (const track of localAudioRef.current.getAudioTracks()) {
          pc.addTrack(track, localAudioRef.current);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'signal', to: peerId, data: { candidate: ev.candidate } }),
          );
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] ?? new MediaStream([ev.track]);
        if (ev.track.kind === 'video') {
          setRemoteVideoStreams((prev) => ({ ...prev, [peerId]: stream }));
          ev.track.onended = () => {
            setRemoteVideoStreams((prev) => {
              const copy = { ...prev };
              delete copy[peerId];
              return copy;
            });
          };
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
        el.muted = deafenedRef.current;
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
        setError('Sign in required to join voice.');
        return;
      }

      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: prefs.audioInputId ? { deviceId: { exact: prefs.audioInputId } } : true,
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
        setError('Microphone permission unavailable — joined listen-only.');
      }

      if (epoch !== joinEpochRef.current) return;

      const ws = new WebSocket(client.voiceWsUrl(code, opts.answer), [
        'openpak-voice',
        `bearer.${client.token}`,
      ]);
      wsRef.current = ws;

      ws.onmessage = async (ev) => {
        let msg: any;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (msg.type === 'welcome') {
          setSelfId(msg.self);
          setRoom(msg.room ?? { code, kind: 'public', title: opts.title || code, max_members: 8 });
          iceServersRef.current = Array.isArray(msg.ice_servers) ? msg.ice_servers : [];
          const peerList: VoicePeer[] = Array.isArray(msg.peers) ? msg.peers : [];
          setPeers(peerList);
          setStatus('connected');
          // Newcomer sends offers to all existing peers
          for (const p of peerList) {
            if (p.id === msg.self) continue;
            const pc = createPeerConnection(p.id);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            ws.send(JSON.stringify({ type: 'signal', to: p.id, data: { sdp: pc.localDescription } }));
          }
        } else if (msg.type === 'join' && msg.peer) {
          setPeers((prev) => [...prev.filter((p) => p.id !== msg.peer.id), msg.peer]);
        } else if (msg.type === 'leave' && msg.id) {
          setPeers((prev) => prev.filter((p) => p.id !== msg.id));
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
          const pc = createPeerConnection(msg.from);
          if (msg.data.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.data.sdp));
            if (msg.data.sdp.type === 'offer') {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              ws.send(JSON.stringify({ type: 'signal', to: msg.from, data: { sdp: pc.localDescription } }));
            }
          } else if (msg.data.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.data.candidate)).catch(() => {});
          }
        } else if (msg.type === 'error') {
          setError(msg.message || msg.code || 'Voice connection error');
          setStatus('error');
        }
      };

      ws.onerror = () => {
        setError('Could not connect to voice server.');
        setStatus('error');
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          teardownMediaAndPeers();
          setStatus((s) => (s === 'error' ? s : 'idle'));
        }
      };
    },
    [account?.account_id, applyMicTrackState, client, createPeerConnection, isDemo, leaveRoom, prefs.audioInputId, teardownMediaAndPeers],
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

  const startCamera = useCallback(
    async (deviceId?: string) => {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          width: { ideal: 640 },
          height: { ideal: 360 },
          frameRate: { ideal: 24, max: 24 },
        },
        audio: false,
      });
      setLocalCameraStream(stream);
      setCameraOn(true);
      const track = stream.getVideoTracks()[0];
      if (track) {
        for (const pc of pcsRef.current.values()) {
          pc.addTrack(track, stream);
        }
      }
    },
    [stopCamera],
  );

  const startScreenShare = useCallback(
    async (sourceId?: string) => {
      stopScreenShare();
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
      setLocalScreenStream(stream);
      setScreenOn(true);
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => stopScreenShare();
        for (const pc of pcsRef.current.values()) {
          pc.addTrack(track, stream);
        }
      }
    },
    [stopScreenShare],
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
        localCameraStream,
        localScreenStream,
        remoteVideoStreams,
        peerVolumes,
        peerLocalMuted,
        peerStats,
        pttActive,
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
