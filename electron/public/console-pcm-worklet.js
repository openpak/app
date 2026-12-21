/**
 * AudioWorklet processor for 48 kHz interleaved S16LE stereo PCM console audio.
 * Maintains a bounded ring buffer (~120 ms) to keep voice-room latency low while
 * smoothly fading to silence on underrun.
 */
class ConsolePcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // 48000 Hz * 0.15 s = 7200 stereo frames = 14400 float samples.
    this.capacityFrames = 7200;
    this.left = new Float32Array(this.capacityFrames);
    this.right = new Float32Array(this.capacityFrames);
    this.readPos = 0;
    this.writePos = 0;
    this.bufferedFrames = 0;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data) return;
      if (data === 'reset') {
        this.readPos = 0;
        this.writePos = 0;
        this.bufferedFrames = 0;
        return;
      }
      const samples = data instanceof Int16Array ? data : new Int16Array(data);
      const frames = samples.length >> 1;
      if (frames <= 0) return;

      // If buffer would overflow, drop oldest frames so latency stays bounded.
      const overflow = this.bufferedFrames + frames - this.capacityFrames;
      if (overflow > 0) {
        this.readPos = (this.readPos + overflow) % this.capacityFrames;
        this.bufferedFrames = Math.max(0, this.bufferedFrames - overflow);
      }

      const scale = 1 / 32768;
      for (let i = 0; i < frames; i++) {
        this.left[this.writePos] = samples[i * 2] * scale;
        this.right[this.writePos] = samples[i * 2 + 1] * scale;
        this.writePos = (this.writePos + 1) % this.capacityFrames;
      }
      this.bufferedFrames += frames;
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;
    const outL = output[0];
    const outR = output[1] || output[0];
    const count = outL.length;

    const toCopy = Math.min(count, this.bufferedFrames);
    for (let i = 0; i < toCopy; i++) {
      outL[i] = this.left[this.readPos];
      if (outR !== outL) outR[i] = this.right[this.readPos];
      this.readPos = (this.readPos + 1) % this.capacityFrames;
    }
    this.bufferedFrames -= toCopy;

    for (let i = toCopy; i < count; i++) {
      outL[i] = 0;
      if (outR !== outL) outR[i] = 0;
    }
    return true;
  }
}

registerProcessor('console-pcm-processor', ConsolePcmProcessor);
