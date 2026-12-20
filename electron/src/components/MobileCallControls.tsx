import './mobileCallControls.css';
import { Headphones, Mic, MicOff, MonitorOff, PhoneOff, VideoOff } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useVoice } from '../state/VoiceContext';

export function MobileCallControls() {
  const voice = useVoice();
  const { setRoute } = useApp();
  if (!voice.room) return null;
  return (
    <div className="mobile-call-controls" role="group" aria-label="Active call">
      <button type="button" className="btn btn-ghost" onClick={() => setRoute({ kind: 'voice' })}>
        <Headphones size={16} />
        <span>{voice.status === 'connecting' ? 'Reconnecting…' : voice.room.title || 'Return to call'}</span>
      </button>
      {voice.cameraOn && <button type="button" className="icon-btn" aria-label="Stop camera" onClick={voice.stopCamera}><VideoOff size={17} /></button>}
      {voice.screenOn && <button type="button" className="icon-btn" aria-label="Stop sharing" onClick={voice.stopScreenShare}><MonitorOff size={17} /></button>}
      <button type="button" className="icon-btn" aria-label={voice.muted ? 'Unmute microphone' : 'Mute microphone'} onClick={voice.toggleMute}>
        {voice.muted ? <MicOff size={17} /> : <Mic size={17} />}
      </button>
      <button type="button" className="icon-btn is-danger" aria-label="End call" onClick={voice.leaveRoom}><PhoneOff size={17} /></button>
    </div>
  );
}
