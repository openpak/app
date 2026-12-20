import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VoiceProvider, useVoice } from '../state/VoiceContext';
import { callQuality, microphoneSettings, prepareVideo, publishTrack } from '../state/voiceMedia';

const app = vi.hoisted(() => ({
  client: { token: 'test', voiceWsUrl: vi.fn(() => 'wss://example.test/voice') },
  account: { account_id: 'self' },
  isDemo: false,
  prefs: { audioInputId: '', pttKey: 'F7' },
}));
vi.mock('../state/AppContext', () => ({ useApp: () => app }));

class TestSocket {
  static OPEN = 1;
  static instances: TestSocket[] = [];
  readyState = 1;
  onmessage?: (ev: { data: string }) => void;
  onclose?: (ev: { code: number }) => void;
  send = vi.fn();
  close = vi.fn();
  constructor() { TestSocket.instances.push(this); }
  welcome() {
    this.onmessage?.({ data: JSON.stringify({ type: 'welcome', self: 'self', peers: [] }) });
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  TestSocket.instances = [];
  app.client.voiceWsUrl.mockClear();
});

it('requests selected microphone processing with safe defaults', () => {
  expect(microphoneSettings({ audioInputId: '' })).toEqual({ echoCancellation: true, noiseSuppression: true });
  expect(microphoneSettings({ audioInputId: 'mic', echoCancellation: false, noiseSuppression: false }))
    .toEqual({ deviceId: { exact: 'mic' }, echoCancellation: false, noiseSuppression: false });
});

it('does not show unmeasured quality or hide a poor peer behind an average', () => {
  expect(callQuality([{}])).toBeNull();
  expect(callQuality([{ rttMs: 42, lossPct: 0 }])).toBe('Good');
  expect(callQuality([{ jitterMs: 30 }])).toBe('Fair');
  expect(callQuality([{ rttMs: 42 }, { lossPct: 5 }])).toBe('Poor');
});

it('reserves and reuses independent camera and screen slots on both sides of the handshake', async () => {
  const slots = [{ receiver: { track: { kind: 'audio' } }, sender: { track: null, replaceTrack: vi.fn() } }];
  const addTransceiver = vi.fn((kind) => slots.push({ receiver: { track: { kind } }, sender: { track: null, replaceTrack: vi.fn() } }));
  const pc = { addTransceiver, getTransceivers: () => slots } as unknown as RTCPeerConnection;
  const camera = { kind: 'video' } as MediaStreamTrack;
  const screen = { kind: 'video' } as MediaStreamTrack;
  await prepareVideo(pc, { camera: null, screen: null }, true);
  await prepareVideo(pc, { camera: null, screen: { getVideoTracks: () => [screen] } as MediaStream }, false);
  await publishTrack(pc, 'camera', camera);
  await publishTrack(pc, 'screen', null);
  expect(addTransceiver).toHaveBeenCalledTimes(2);
  expect(slots[0].sender.replaceTrack).not.toHaveBeenCalled();
  expect(slots[1].sender.replaceTrack).toHaveBeenCalledWith(camera);
  expect(slots[2].sender.replaceTrack.mock.calls).toEqual([[screen], [null]]);
});

async function connectedCall() {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', TestSocket);
  const mic = { enabled: true, stop: vi.fn() };
  const getUserMedia = vi.fn().mockResolvedValue({ getAudioTracks: () => [mic], getTracks: () => [mic] });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  const hook = renderHook(useVoice, { wrapper: VoiceProvider });
  await act(() => hook.result.current.joinRoom('ABC123', { answer: true }));
  await act(async () => TestSocket.instances[0].welcome());
  return { ...hook, mic, getUserMedia };
}

it('reconnects an established call without answering twice, reopening video or losing mute', async () => {
  const { result, mic, getUserMedia } = await connectedCall();
  expect(mic.enabled).toBe(false);
  fireEvent.keyDown(window, { key: 'F7' });
  expect(mic.enabled).toBe(true);
  fireEvent.keyUp(window, { key: 'F7' });
  expect(mic.enabled).toBe(false);
  act(() => result.current.toggleMute());
  act(() => TestSocket.instances[0].onclose?.({ code: 1006 }));
  expect(result.current.status).toBe('connecting');
  fireEvent(window, new Event('online'));
  expect(app.client.voiceWsUrl.mock.calls).toEqual([['ABC123', true], ['ABC123', false]]);
  await act(async () => TestSocket.instances[1].welcome());
  expect(result.current.status).toBe('connected');
  expect(result.current.muted).toBe(true);
  expect(getUserMedia).toHaveBeenCalledOnce();
  act(() => TestSocket.instances[1].onclose?.({ code: 1006 }));
  act(() => result.current.leaveRoom());
  act(() => vi.advanceTimersByTime(60000));
  expect(TestSocket.instances).toHaveLength(2);
  expect(mic.stop).toHaveBeenCalledOnce();
});

it('does not retry a server refusal or leak a late camera permission result', async () => {
  const { result, getUserMedia } = await connectedCall();
  const camera = { stop: vi.fn() };
  let release!: () => void;
  getUserMedia.mockReturnValueOnce(new Promise((resolve) => {
    release = () => resolve({ getVideoTracks: () => [camera], getTracks: () => [camera] });
  }));
  const pending = result.current.startCamera();
  act(() => TestSocket.instances[0].onclose?.({ code: 1008 }));
  await act(async () => { release(); await pending; });
  act(() => vi.advanceTimersByTime(60000));
  expect(camera.stop).toHaveBeenCalledOnce();
  expect(result.current.cameraOn).toBe(false);
  expect(TestSocket.instances).toHaveLength(1);
});
