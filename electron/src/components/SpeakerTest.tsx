import { useInterfaceText } from '../i18n/interfaceText';
import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';

export function SpeakerTest({ output }: { output: string }) {
  const ui = useInterfaceText();
  const context = useRef<AudioContext | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    setMessage('');
    return () => {
      void context.current?.close().catch(() => {});
      context.current = null;
    };
  }, [output]);

  async function playTone() {
    if (context.current) return;
    let ctx: AudioContext | undefined;
    try {
      ctx = new AudioContext();
      context.current = ctx;
      await ctx.resume();
      if (output && 'setSinkId' in ctx && typeof ctx.setSinkId === 'function') {
        await ctx.setSinkId(output);
      } else if (output) {
        setMessage(ui("ui.Speaker testing is available only on the system output here."));
        await ctx.close();
        if (context.current === ctx) context.current = null;
        return;
      }
      if (context.current !== ctx) return;
      const tone = ctx.createOscillator();
      const gain = ctx.createGain();
      tone.connect(gain).connect(ctx.destination);
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.03);
      gain.gain.linearRampToValueAtTime(0, now + 0.7);
      tone.frequency.setValueAtTime(440, now);
      tone.frequency.setValueAtTime(660, now + 0.3);
      tone.onended = () => {
        if (context.current !== ctx) return;
        void ctx?.close().catch(() => {});
        context.current = null;
        setMessage(ui("ui.Did you hear two notes?"));
      };
      tone.start(now);
      tone.stop(now + 0.7);
      setMessage(ui("ui.Playing test tone…"));
    } catch {
      if (context.current && context.current !== ctx) return;
      void ctx?.close().catch(() => {});
      context.current = null;
      setMessage(ui("ui.Unable to play the test tone. Check your output device."));
    }
  }

  return (
    <div className="sv-row">
      <button type="button" className="btn btn-sm" onClick={() => void playTone()}><Volume2 size={12} /> {ui("ui.Test speaker")}</button>
      <span className="sv-muted" role="status">{message}</span>
    </div>
  );
}
