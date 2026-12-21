import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodeOpstPacket,
  encodeOpstPacket,
  inspectAnnexB,
  isAllowedLanHost,
  normalizePin,
  OPST_FLAG_HAS_SPS_PPS,
  OPST_FLAG_KEYFRAME,
  OpstKind,
  OpstStreamParser,
  parseDiscoveryBeacon,
} from '../../electron/opst';
import { ConsoleStreamModal } from '../components/ConsoleStreamModal';
import { platformBridge } from '../platform/bridge';
import { CONSOLE_MAX_BITRATE_BPS, CONSOLE_MAX_FRAMERATE, publishTrack } from '../state/voiceMedia';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OPST v1 protocol', () => {
  it('encodes and parses packets across arbitrary TCP chunk splits', () => {
    const p1 = encodeOpstPacket(
      OpstKind.VideoH264,
      OPST_FLAG_KEYFRAME | OPST_FLAG_HAS_SPS_PPS,
      123456789n,
      new Uint8Array([0, 0, 0, 1, 0x67, 0x42, 0xe0, 0x1f]),
    );
    const p2 = encodeOpstPacket(
      OpstKind.AudioPcm,
      0,
      123476789n,
      new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
    );
    const combined = new Uint8Array(p1.length + p2.length);
    combined.set(p1, 0);
    combined.set(p2, p1.length);

    const parser = new OpstStreamParser();
    const out = [];
    for (let i = 0; i < combined.length; i += 7) {
      out.push(...parser.push(combined.subarray(i, Math.min(i + 7, combined.length))));
    }

    expect(out).toHaveLength(2);
    expect(out[0].kind).toBe(OpstKind.VideoH264);
    expect(out[0].flags).toBe(OPST_FLAG_KEYFRAME | OPST_FLAG_HAS_SPS_PPS);
    expect(out[0].timestampUs).toBe(123456789n);
    expect(Array.from(out[0].payload)).toEqual([0, 0, 0, 1, 0x67, 0x42, 0xe0, 0x1f]);
    expect(out[1].kind).toBe(OpstKind.AudioPcm);
    expect(out[1].timestampUs).toBe(123476789n);
    expect(Array.from(out[1].payload)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    const direct = decodeOpstPacket(p1);
    expect(direct?.kind).toBe(OpstKind.VideoH264);
    expect(direct?.timestampUs).toBe(123456789n);
  });

  it('extracts SPS codec profile, PPS, and IDR keyframe flags from Annex-B NALUs', () => {
    const au = new Uint8Array([
      0, 0, 0, 1, 0x67, 0x42, 0xe0, 0x1f, 0xda,
      0, 0, 1, 0x68, 0xce, 0x3c, 0x80,
      0, 0, 0, 1, 0x65, 0x88, 0x84,
    ]);
    expect(inspectAnnexB(au)).toEqual({
      hasSps: true,
      hasPps: true,
      isKeyframe: true,
      codecString: 'avc1.42E01F',
    });

    const delta = new Uint8Array([0, 0, 0, 1, 0x41, 0x9a, 0x01]);
    expect(inspectAnnexB(delta)).toEqual({
      hasSps: false,
      hasPps: false,
      isKeyframe: false,
      codecString: null,
    });
  });

  it('validates PINs, LAN-only hosts, and discovery beacons', () => {
    expect(normalizePin('123 456')).toBe('123456');
    expect(normalizePin('12345')).toBeNull();
    expect(normalizePin('abcdef')).toBeNull();

    expect(isAllowedLanHost('192.168.1.42')).toBe(true);
    expect(isAllowedLanHost('10.0.0.5')).toBe(true);
    expect(isAllowedLanHost('172.20.1.9')).toBe(true);
    expect(isAllowedLanHost('127.0.0.1')).toBe(true);
    expect(isAllowedLanHost('switch.local')).toBe(true);
    expect(isAllowedLanHost('8.8.8.8')).toBe(false);
    expect(isAllowedLanHost('openpak.org')).toBe(false);

    const beacon = parseDiscoveryBeacon(
      JSON.stringify({
        magic: 'OPST',
        version: 1,
        source: 'switch',
        device_id: 'sw-001',
        device_name: 'Living Room Switch',
        title_name: 'Splatoon 3',
        tcp_port: 24721,
        width: 1280,
        height: 720,
        fps: 30,
        audio_rate: 48000,
        audio_channels: 2,
        busy: false,
      }),
      '192.168.1.50',
    );
    expect(beacon).toMatchObject({
      source: 'switch',
      deviceId: 'sw-001',
      deviceName: 'Living Room Switch',
      titleName: 'Splatoon 3',
      host: '192.168.1.50',
      tcpPort: 24721,
      width: 1280,
      height: 720,
      fps: 30,
    });
    expect(parseDiscoveryBeacon('{"magic":"OPST","version":1,"source":"switch"}', '8.8.8.8')).toBeNull();
  });

  it('applies 2 Mbps / 30 fps WebRTC sender cap when publishing console stream', async () => {
    const setParameters = vi.fn().mockResolvedValue(undefined);
    const replaceTrack = vi.fn().mockResolvedValue(undefined);
    const slots = [
      { receiver: { track: { kind: 'video' } }, sender: { track: null, replaceTrack, getParameters: () => ({ encodings: [{}] }), setParameters } },
      { receiver: { track: { kind: 'video' } }, sender: { track: null, replaceTrack, getParameters: () => ({ encodings: [{}] }), setParameters } },
    ];
    const pc = { getTransceivers: () => slots } as unknown as RTCPeerConnection;
    const track = { kind: 'video' } as MediaStreamTrack;

    await publishTrack(pc, 'screen', track, {
      maxBitrate: CONSOLE_MAX_BITRATE_BPS,
      maxFramerate: CONSOLE_MAX_FRAMERATE,
    });

    expect(replaceTrack).toHaveBeenCalledWith(track);
    expect(setParameters).toHaveBeenCalledWith({
      encodings: [{ maxBitrate: 2_000_000, maxFramerate: 30 }],
    });
  });

  it('lists discovered Switch and Harbor consoles in ConsoleStreamModal', async () => {
    vi.spyOn(platformBridge, 'getPrefs').mockResolvedValue({});
    vi.spyOn(platformBridge, 'discoverConsoles').mockResolvedValue([
      {
        source: 'switch',
        deviceId: 'sw-1',
        deviceName: 'Living Room Switch',
        titleName: 'Mario Kart 8 Deluxe',
        host: '192.168.1.50',
        tcpPort: 24721,
        width: 1280,
        height: 720,
        fps: 30,
        audioRate: 48000,
        audioChannels: 2,
        busy: false,
      },
    ]);

    render(
      <ConsoleStreamModal
        onClose={() => {}}
        onPublish={async () => {}}
        initialVolume={0.75}
        onVolumeChange={() => {}}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Living Room Switch · Nintendo Switch/i)).toBeTruthy();
    });
    expect(screen.getByText(/Mario Kart 8 Deluxe/i)).toBeTruthy();
  });
});
