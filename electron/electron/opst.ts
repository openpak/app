export const OPST_MAGIC = 0x5453504f; // "OPST" little-endian
export const OPST_HEADER_SIZE = 20;
export const OPST_DISCOVERY_PORT = 24720;
export const OPST_DEFAULT_TCP_PORT = 24721;
export const OPST_MAX_PAYLOAD = 262144; // 256 KiB
export const OPST_DISCOVER_PROBE = 'OPST_DISCOVER\n';
export const OPST_VERSION = 1;

export const enum OpstKind {
  VideoH264 = 1,
  AudioPcm = 2,
  Keepalive = 3,
  Challenge = 4,
  Auth = 5,
  Welcome = 6,
  Error = 7,
  RequestKeyframe = 8,
}

export const OPST_FLAG_KEYFRAME = 0x01;
export const OPST_FLAG_HAS_SPS_PPS = 0x02;

export interface OpstPacket {
  kind: OpstKind;
  flags: number;
  timestampUs: bigint;
  payload: Uint8Array;
}

export interface DiscoveredConsole {
  source: 'switch' | 'harbor';
  deviceId: string;
  deviceName: string;
  titleName: string;
  host: string;
  tcpPort: number;
  width: number;
  height: number;
  fps: number;
  audioRate: number;
  audioChannels: number;
  busy: boolean;
}

export interface OpstWelcome {
  source: 'switch' | 'harbor';
  deviceName: string;
  titleName?: string;
  width: number;
  height: number;
  fps: number;
  audioRate: number;
  audioChannels: number;
}

export interface ConsoleConnectRequest {
  host: string;
  port?: number;
  pin: string;
}

export interface ConsoleConnectResult {
  wsUrl: string;
  welcome: OpstWelcome;
  host: string;
  port: number;
}

export function normalizePin(raw: string): string | null {
  const digits = raw.replace(/\s+/g, '');
  return /^\d{6}$/.test(digits) ? digits : null;
}

export function isAllowedLanHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase();
  if (!host || host.length > 253) return false;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  if (host.endsWith('.local') && /^[a-z0-9.-]+$/.test(host)) return true;

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4) return false;
  const parts = ipv4.slice(1).map((n) => Number(n));
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 169 && b === 254) return true;
  return false;
}

export function encodeOpstPacket(
  kind: OpstKind,
  flags: number,
  timestampUs: bigint,
  payload: Uint8Array = new Uint8Array(0),
): Uint8Array {
  if (payload.byteLength > OPST_MAX_PAYLOAD) {
    throw new Error(`OPST payload too large: ${payload.byteLength}`);
  }
  const out = new Uint8Array(OPST_HEADER_SIZE + payload.byteLength);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint32(0, OPST_MAGIC, true);
  view.setUint8(4, kind);
  view.setUint8(5, flags & 0xff);
  view.setUint16(6, 0, true);
  view.setUint32(8, payload.byteLength, true);
  view.setBigUint64(12, timestampUs, true);
  if (payload.byteLength > 0) {
    out.set(payload, OPST_HEADER_SIZE);
  }
  return out;
}

export function decodeOpstPacket(frame: Uint8Array): OpstPacket | null {
  if (frame.byteLength < OPST_HEADER_SIZE) return null;
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  if (view.getUint32(0, true) !== OPST_MAGIC) return null;
  const kind = view.getUint8(4) as OpstKind;
  const flags = view.getUint8(5);
  const payloadLen = view.getUint32(8, true);
  if (payloadLen > OPST_MAX_PAYLOAD || frame.byteLength !== OPST_HEADER_SIZE + payloadLen) {
    return null;
  }
  const timestampUs = view.getBigUint64(12, true);
  return {
    kind,
    flags,
    timestampUs,
    payload: frame.subarray(OPST_HEADER_SIZE, OPST_HEADER_SIZE + payloadLen),
  };
}

export class OpstStreamParser {
  private buf = new Uint8Array(0);

  reset(): void {
    this.buf = new Uint8Array(0);
  }

  push(chunk: Uint8Array): OpstPacket[] {
    if (chunk.byteLength === 0) return [];
    const merged = new Uint8Array(this.buf.byteLength + chunk.byteLength);
    merged.set(this.buf, 0);
    merged.set(chunk, this.buf.byteLength);
    this.buf = merged;

    const packets: OpstPacket[] = [];
    let offset = 0;

    while (this.buf.byteLength - offset >= OPST_HEADER_SIZE) {
      const view = new DataView(this.buf.buffer, this.buf.byteOffset + offset, OPST_HEADER_SIZE);
      const magic = view.getUint32(0, true);
      if (magic !== OPST_MAGIC) {
        throw new Error(`Invalid OPST magic: 0x${magic.toString(16)}`);
      }
      const kind = view.getUint8(4) as OpstKind;
      const flags = view.getUint8(5);
      const payloadLen = view.getUint32(8, true);
      if (payloadLen > OPST_MAX_PAYLOAD) {
        throw new Error(`OPST payload exceeds max: ${payloadLen}`);
      }
      const frameLen = OPST_HEADER_SIZE + payloadLen;
      if (this.buf.byteLength - offset < frameLen) break;

      const timestampUs = view.getBigUint64(12, true);
      const payload = this.buf.slice(offset + OPST_HEADER_SIZE, offset + frameLen);
      packets.push({ kind, flags, timestampUs, payload });
      offset += frameLen;
    }

    if (offset > 0) {
      this.buf = this.buf.slice(offset);
    }
    return packets;
  }
}

export function parseDiscoveryBeacon(raw: string, remoteHost: string): DiscoveredConsole | null {
  let obj: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    obj = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  if (obj.magic !== 'OPST' || obj.version !== OPST_VERSION) return null;
  const source = obj.source === 'switch' || obj.source === 'harbor' ? obj.source : null;
  if (!source) return null;
  if (!isAllowedLanHost(remoteHost)) return null;

  const tcpPort = Number(obj.tcp_port);
  const port = Number.isInteger(tcpPort) && tcpPort >= 1024 && tcpPort <= 65535 ? tcpPort : OPST_DEFAULT_TCP_PORT;
  const deviceName = typeof obj.device_name === 'string' && obj.device_name.trim()
    ? obj.device_name.trim().slice(0, 64)
    : (source === 'switch' ? 'Nintendo Switch' : 'Harbor');
  const deviceId = typeof obj.device_id === 'string' && obj.device_id.trim()
    ? obj.device_id.trim().slice(0, 64)
    : `${remoteHost}:${port}`;
  const titleName = typeof obj.title_name === 'string' ? obj.title_name.trim().slice(0, 96) : '';

  return {
    source,
    deviceId,
    deviceName,
    titleName,
    host: remoteHost,
    tcpPort: port,
    width: Number(obj.width) || 1280,
    height: Number(obj.height) || 720,
    fps: Number(obj.fps) || 30,
    audioRate: Number(obj.audio_rate) || 48000,
    audioChannels: Number(obj.audio_channels) || 2,
    busy: Boolean(obj.busy),
  };
}

export function parseWelcomePayload(payload: Uint8Array): OpstWelcome {
  const text = new TextDecoder().decode(payload);
  const obj = JSON.parse(text) as Record<string, unknown>;
  const source = obj.source === 'switch' ? 'switch' : 'harbor';
  return {
    source,
    deviceName: typeof obj.device_name === 'string' && obj.device_name.trim()
      ? obj.device_name.trim().slice(0, 64)
      : (source === 'switch' ? 'Nintendo Switch' : 'Harbor'),
    titleName: typeof obj.title_name === 'string' ? obj.title_name.trim().slice(0, 96) : undefined,
    width: Number(obj.width) || 1280,
    height: Number(obj.height) || 720,
    fps: Number(obj.fps) || 30,
    audioRate: Number(obj.audio_rate) || 48000,
    audioChannels: Number(obj.audio_channels) || 2,
  };
}

export interface AnnexBInfo {
  hasSps: boolean;
  hasPps: boolean;
  isKeyframe: boolean;
  codecString: string | null;
}

/**
 * Inspect an H.264 Annex-B access unit for SPS, PPS, IDR slice, and the
 * WebCodecs `avc1.PPCCLL` codec string parsed from SPS profile/constraint/level.
 */
export function inspectAnnexB(data: Uint8Array): AnnexBInfo {
  let hasSps = false;
  let hasPps = false;
  let isKeyframe = false;
  let codecString: string | null = null;

  const n = data.byteLength;
  let i = 0;
  while (i + 3 < n) {
    let startLen = 0;
    if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 1) {
      startLen = 3;
    } else if (i + 4 < n && data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0 && data[i + 3] === 1) {
      startLen = 4;
    }
    if (startLen === 0) {
      i++;
      continue;
    }
    const nalPos = i + startLen;
    if (nalPos >= n) break;
    const nalType = data[nalPos] & 0x1f;
    if (nalType === 7) {
      hasSps = true;
      if (nalPos + 3 < n) {
        const hex = (b: number) => b.toString(16).padStart(2, '0').toUpperCase();
        codecString = `avc1.${hex(data[nalPos + 1])}${hex(data[nalPos + 2])}${hex(data[nalPos + 3])}`;
      }
    } else if (nalType === 8) {
      hasPps = true;
    } else if (nalType === 5) {
      isKeyframe = true;
    }
    i = nalPos + 1;
  }

  return { hasSps, hasPps, isKeyframe, codecString };
}
