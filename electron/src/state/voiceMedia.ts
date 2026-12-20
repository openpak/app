import type { LayoutPreferences } from '../api/types';
import type { PeerStats } from './VoiceContext';

export function microphoneSettings(prefs: Pick<LayoutPreferences, 'audioInputId' | 'echoCancellation' | 'noiseSuppression'>): MediaTrackConstraints {
  return {
    ...(prefs.audioInputId ? { deviceId: { exact: prefs.audioInputId } } : {}),
    echoCancellation: prefs.echoCancellation ?? true,
    noiseSuppression: prefs.noiseSuppression ?? true,
  };
}

export function callQuality(stats: PeerStats[]) {
  const measured = stats.filter((s) => s.rttMs !== undefined || s.lossPct !== undefined || s.jitterMs !== undefined);
  if (!measured.length) return null;
  const worseThan = (rtt: number, jitter: number, loss: number) => measured.some((s) =>
    (s.rttMs ?? 0) >= rtt || (s.jitterMs ?? 0) >= jitter || (s.lossPct ?? 0) >= loss,
  );
  if (worseThan(350, 60, 5)) return 'Poor';
  if (worseThan(180, 30, 2)) return 'Fair';
  return 'Good';
}

export type VideoSlot = 'camera' | 'screen';
export type VideoSources = Record<VideoSlot, MediaStream | null>;
const slots: VideoSlot[] = ['camera', 'screen'];

// Only the newcomer offers. Reserve both slots during that handshake so either
// side can start, stop and switch capture without competing offers.
export async function prepareVideo(pc: RTCPeerConnection, sources: VideoSources, offering: boolean) {
  if (offering) {
    for (const _ of slots) pc.addTransceiver('video', { direction: 'sendrecv' });
  }
  const video = pc.getTransceivers().filter((t) => t.receiver.track.kind === 'video');
  await Promise.all(slots.map(async (slot, index) => {
    const transceiver = video[index];
    if (!transceiver) return; // Audio-only client.
    transceiver.direction = 'sendrecv';
    const track = sources[slot]?.getVideoTracks()[0] ?? null;
    if (transceiver.sender.track !== track) await transceiver.sender.replaceTrack(track);
  }));
}

export async function publishTrack(pc: RTCPeerConnection, slot: VideoSlot, track: MediaStreamTrack | null) {
  const transceiver = pc.getTransceivers().filter((t) => t.receiver.track.kind === 'video')[slots.indexOf(slot)];
  if (transceiver) await transceiver.sender.replaceTrack(track);
}
