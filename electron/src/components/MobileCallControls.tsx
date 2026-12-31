import { useInterfaceText } from '../i18n/interfaceText';
import './mobileCallControls.css';
import { Headphones, Mic, MicOff, MonitorOff, PhoneOff, VideoOff } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useVoice } from '../state/VoiceContext';

export function MobileCallControls() {
  const ui = useInterfaceText();
  const voice = useVoice();
  const { setRoute } = useApp();
  if (!voice.room) return null;
  return (
    <div className="mobile-call-controls" role="group" aria-label={ui("ui.Active call")}>
      <button type="button" className="btn btn-ghost" onClick={() => setRoute({ kind: 'voice' })}>
        <Headphones size={16} />
        <span>{voice.status === 'connecting' ? ui("ui.Reconnecting…") : voice.room.title || ui("ui.Return to call")}</span>
      </button>
      {voice.cameraOn && <button type="button" className="icon-btn" aria-label={ui("ui.Stop camera")} onClick={voice.stopCamera}><VideoOff size={17} /></button>}
      {voice.screenOn && <button type="button" className="icon-btn" aria-label={ui("ui.Stop sharing")} onClick={voice.stopScreenShare}><MonitorOff size={17} /></button>}
      <button type="button" className="icon-btn" aria-label={voice.muted ? ui("ui.Unmute microphone") : ui("ui.Mute microphone")} onClick={voice.toggleMute}>
        {voice.muted ? <MicOff size={17} /> : <Mic size={17} />}
      </button>
      <button type="button" className="icon-btn is-danger" aria-label={ui("ui.End call")} onClick={voice.leaveRoom}><PhoneOff size={17} /></button>
    </div>
  );
}
