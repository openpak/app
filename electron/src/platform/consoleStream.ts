import {
  decodeOpstPacket,
  inspectAnnexB,
  OPST_FLAG_KEYFRAME,
  OpstKind,
  type DiscoveredConsole,
  type OpstWelcome,
} from '../../electron/opst';
import { platformBridge } from './bridge';

export type { DiscoveredConsole, OpstWelcome };

export interface ConsoleStreamStats {
  videoFrames: number;
  audioFrames: number;
  fps: number;
  width: number;
  height: number;
}

const PIN_PREF_KEY = 'consoleStream.savedPins';

export async function loadSavedConsolePins(): Promise<Record<string, string>> {
  try {
    const raw = await platformBridge.getPrefs<Record<string, string>>(PIN_PREF_KEY);
    if (raw && typeof raw === 'object') return { ...raw };
  } catch {
    // ignore storage read error
  }
  return {};
}

export async function saveConsolePin(deviceId: string, pin: string): Promise<void> {
  if (!deviceId || !/^\d{6}$/.test(pin)) return;
  try {
    const existing = await loadSavedConsolePins();
    existing[deviceId] = pin;
    await platformBridge.setPrefs(PIN_PREF_KEY, existing);
  } catch {
    // ignore storage write error
  }
}

export interface ConsoleStreamCallbacks {
  onStats?: (stats: ConsoleStreamStats) => void;
  onError?: (message: string) => void;
  onEnded?: () => void;
}

/**
 * Decodes an incoming OPST v1 binary WebSocket stream (720p30 H.264 Annex-B +
 * 48 kHz stereo S16LE PCM) into a standard Web `MediaStream` suitable for
 * previewing in `<video>` and publishing over WebRTC in `VoiceContext`.
 */
export class ConsoleStreamSession {
  readonly welcome: OpstWelcome;
  readonly host: string;
  readonly port: number;
  readonly mediaStream: MediaStream;

  private readonly ws: WebSocket;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private decoder: VideoDecoder | null = null;
  private decoderCodec = '';
  private gotFirstKeyframe = false;
  private audioCtx: AudioContext | null = null;
  private pcmWorklet: AudioWorkletNode | null = null;
  private audioDest: MediaStreamAudioDestinationNode | null = null;
  private fallbackNextPlayTime = 0;
  private statsTimer: number | null = null;
  private videoFrames = 0;
  private audioFrames = 0;
  private lastStatFrames = 0;
  private closed = false;
  private readonly callbacks: ConsoleStreamCallbacks;

  private constructor(
    ws: WebSocket,
    welcome: OpstWelcome,
    host: string,
    port: number,
    canvas: HTMLCanvasElement,
    mediaStream: MediaStream,
    audioCtx: AudioContext | null,
    pcmWorklet: AudioWorkletNode | null,
    audioDest: MediaStreamAudioDestinationNode | null,
    callbacks: ConsoleStreamCallbacks,
  ) {
    this.ws = ws;
    this.welcome = welcome;
    this.host = host;
    this.port = port;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mediaStream = mediaStream;
    this.audioCtx = audioCtx;
    this.pcmWorklet = pcmWorklet;
    this.audioDest = audioDest;
    this.callbacks = callbacks;

    this.drawWaitingFrame();
    this.attachSocketHandlers();

    this.statsTimer = window.setInterval(() => {
      const fps = this.videoFrames - this.lastStatFrames;
      this.lastStatFrames = this.videoFrames;
      this.callbacks.onStats?.({
        videoFrames: this.videoFrames,
        audioFrames: this.audioFrames,
        fps,
        width: this.canvas.width,
        height: this.canvas.height,
      });
    }, 1000);
  }

  static async connect(
    req: { host: string; port?: number; pin: string },
    callbacks: ConsoleStreamCallbacks = {},
  ): Promise<ConsoleStreamSession> {
    if (typeof VideoDecoder === 'undefined') {
      throw new Error('This device does not support WebCodecs H.264 decoding.');
    }

    const res = await platformBridge.connectConsoleStream(req);
    const width = Math.min(1280, Math.max(320, res.welcome.width || 1280));
    const height = Math.min(720, Math.max(180, res.welcome.height || 720));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const captureFn = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream;
    if (typeof captureFn !== 'function') {
      await platformBridge.disconnectConsoleStream().catch(() => {});
      throw new Error('This platform does not support canvas stream capture.');
    }
    const videoStream = captureFn.call(canvas, Math.min(30, res.welcome.fps || 30));

    let audioCtx: AudioContext | null = null;
    let pcmWorklet: AudioWorkletNode | null = null;
    let audioDest: MediaStreamAudioDestinationNode | null = null;
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    try {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) {
        audioCtx = new AudioCtor({ sampleRate: res.welcome.audioRate || 48000 });
        audioDest = audioCtx.createMediaStreamDestination();
        if (audioCtx.audioWorklet) {
          try {
            await audioCtx.audioWorklet.addModule('./console-pcm-worklet.js');
            pcmWorklet = new AudioWorkletNode(audioCtx, 'console-pcm-processor', {
              numberOfInputs: 0,
              numberOfOutputs: 1,
              outputChannelCount: [2],
            });
            pcmWorklet.connect(audioDest);
          } catch {
            // Fall back to AudioBufferSourceNode scheduling below.
            pcmWorklet = null;
          }
        }
        tracks.push(...audioDest.stream.getAudioTracks());
      }
    } catch {
      // Video-only fallback if AudioContext fails to initialize.
    }

    const combined = new MediaStream(tracks);
    const ws = new WebSocket(res.wsUrl);
    ws.binaryType = 'arraybuffer';

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        ws.close();
        reject(new Error('Local stream bridge timed out.'));
      }, 4000);
      ws.onopen = () => {
        window.clearTimeout(timer);
        resolve();
      };
      ws.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Failed to open local stream bridge.'));
      };
    }).catch(async (err) => {
      combined.getTracks().forEach((t) => t.stop());
      await audioCtx?.close().catch(() => {});
      await platformBridge.disconnectConsoleStream().catch(() => {});
      throw err;
    });

    return new ConsoleStreamSession(
      ws,
      res.welcome,
      res.host,
      res.port,
      canvas,
      combined,
      audioCtx,
      pcmWorklet,
      audioDest,
      callbacks,
    );
  }

  private drawWaitingFrame(): void {
    if (!this.ctx) return;
    this.ctx.fillStyle = '#0e1015';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.fillStyle = '#9aa4b2';
    this.ctx.font = '600 28px system-ui, -apple-system, sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.fillText(
      `Waiting for video from ${this.welcome.deviceName}…`,
      this.canvas.width / 2,
      this.canvas.height / 2,
    );
  }

  private ensureDecoder(codec: string): void {
    if (this.decoder && this.decoder.state === 'configured' && this.decoderCodec === codec) {
      return;
    }
    if (this.decoder) {
      try {
        this.decoder.close();
      } catch {
        // ignore
      }
      this.decoder = null;
    }
    this.decoderCodec = codec;
    this.decoder = new VideoDecoder({
      output: (frame: VideoFrame) => {
        if (!this.closed && this.ctx) {
          this.ctx.drawImage(frame, 0, 0, this.canvas.width, this.canvas.height);
          this.videoFrames += 1;
        }
        frame.close();
      },
      error: () => {
        this.gotFirstKeyframe = false;
      },
    });
    this.decoder.configure({
      codec,
      codedWidth: this.canvas.width,
      codedHeight: this.canvas.height,
      optimizeForLatency: true,
    });
  }

  private handleVideoPacket(payload: Uint8Array, flags: number, timestampUs: bigint): void {
    if (this.closed || payload.byteLength === 0) return;
    const info = inspectAnnexB(payload);
    const isKey = info.isKeyframe || (flags & OPST_FLAG_KEYFRAME) !== 0;

    if (info.codecString) {
      this.ensureDecoder(info.codecString);
    } else if (!this.decoder) {
      this.ensureDecoder('avc1.42E01F');
    }

    if (!this.gotFirstKeyframe) {
      if (!isKey) return;
      this.gotFirstKeyframe = true;
    }

    if (!this.decoder || this.decoder.state !== 'configured') return;
    // Drop non-keyframe deltas if decoder queue backs up to keep latency sub-second.
    if (this.decoder.decodeQueueSize > 4 && !isKey) return;

    try {
      const chunk = new EncodedVideoChunk({
        type: isKey ? 'key' : 'delta',
        timestamp: Number(timestampUs % BigInt(Number.MAX_SAFE_INTEGER)),
        data: payload,
      });
      this.decoder.decode(chunk);
    } catch {
      this.gotFirstKeyframe = false;
    }
  }

  private handleAudioPacket(payload: Uint8Array): void {
    if (this.closed || !this.audioCtx || payload.byteLength < 4) return;
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }

    // Copy into an aligned Int16Array for safe transfer.
    const sampleCount = payload.byteLength >> 1;
    const aligned = new Int16Array(sampleCount);
    const view = new DataView(payload.buffer, payload.byteOffset, sampleCount * 2);
    for (let i = 0; i < sampleCount; i++) {
      aligned[i] = view.getInt16(i * 2, true);
    }
    this.audioFrames += sampleCount >> 1;

    if (this.pcmWorklet) {
      this.pcmWorklet.port.postMessage(aligned, [aligned.buffer]);
      return;
    }

    // Fallback when AudioWorklet isn't available: schedule short AudioBuffer chunks.
    if (!this.audioDest) return;
    const frames = sampleCount >> 1;
    if (frames <= 0) return;
    const audioBuf = this.audioCtx.createBuffer(2, frames, this.audioCtx.sampleRate);
    const chL = audioBuf.getChannelData(0);
    const chR = audioBuf.getChannelData(1);
    for (let i = 0; i < frames; i++) {
      chL[i] = aligned[i * 2] / 32768;
      chR[i] = aligned[i * 2 + 1] / 32768;
    }
    const src = this.audioCtx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(this.audioDest);
    const now = this.audioCtx.currentTime;
    const startAt = Math.max(now + 0.02, this.fallbackNextPlayTime);
    if (startAt - now > 0.2) {
      this.fallbackNextPlayTime = now + 0.02;
      src.start(this.fallbackNextPlayTime);
    } else {
      src.start(startAt);
      this.fallbackNextPlayTime = startAt + audioBuf.duration;
    }
  }

  private attachSocketHandlers(): void {
    this.ws.onmessage = (ev) => {
      if (this.closed || !(ev.data instanceof ArrayBuffer)) return;
      const pkt = decodeOpstPacket(new Uint8Array(ev.data));
      if (!pkt) return;
      if (pkt.kind === OpstKind.VideoH264) {
        this.handleVideoPacket(pkt.payload, pkt.flags, pkt.timestampUs);
      } else if (pkt.kind === OpstKind.AudioPcm) {
        this.handleAudioPacket(pkt.payload);
      }
    };

    this.ws.onerror = () => {
      if (!this.closed) {
        this.callbacks.onError?.('Connection to console stream interrupted.');
      }
    };

    this.ws.onclose = () => {
      if (!this.closed) {
        this.stop();
        this.callbacks.onEnded?.();
      }
    };
  }

  stop(): void {
    if (this.closed) return;
    this.closed = true;

    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    try {
      this.ws.close();
    } catch {
      // ignore
    }
    if (this.decoder) {
      try {
        this.decoder.close();
      } catch {
        // ignore
      }
      this.decoder = null;
    }
    if (this.pcmWorklet) {
      try {
        this.pcmWorklet.port.postMessage('reset');
        this.pcmWorklet.disconnect();
      } catch {
        // ignore
      }
      this.pcmWorklet = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.mediaStream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
    void platformBridge.disconnectConsoleStream().catch(() => {});
  }
}
