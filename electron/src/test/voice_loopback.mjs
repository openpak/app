// Run from electron/ with node src/test/voice_loopback.mjs. No account,
// microphone, camera, display capture permission or remote server is needed.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const source = await build({
  entryPoints: ['src/state/voiceMedia.ts'],
  format: 'iife',
  globalName: 'voice',
  write: false,
  bundle: true,
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: source.outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const caller = new RTCPeerConnection();
    const guest = new RTCPeerConnection();
    const pending = [];
    let ready = false;
    for (const [from, to] of [[caller, guest], [guest, caller]]) {
      from.onicecandidate = ({ candidate }) => {
        if (!candidate) return;
        if (ready) void to.addIceCandidate(candidate);
        else pending.push([to, candidate]);
      };
    }

    function camera() {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      let tick = 0;
      setInterval(() => {
        ctx.fillStyle = ++tick % 2 ? 'red' : 'blue';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }, 100);
      return canvas.captureStream(10).getVideoTracks()[0];
    }

    const empty = { camera: null, screen: null };
    await voice.prepareVideo(caller, empty, true);
    await caller.setLocalDescription(await caller.createOffer());
    await guest.setRemoteDescription(caller.localDescription);
    await voice.prepareVideo(guest, empty, false);
    await guest.setLocalDescription(await guest.createAnswer());
    await caller.setRemoteDescription(guest.localDescription);
    ready = true;
    for (const [to, candidate] of pending) await to.addIceCandidate(candidate);

    await voice.publishTrack(caller, 'camera', camera());
    await voice.publishTrack(caller, 'screen', camera());
    await voice.publishTrack(guest, 'screen', camera());
    async function decoded(pc) {
      return [...(await pc.getStats()).values()]
        .filter((report) => report.type === 'inbound-rtp' && report.framesDecoded > 0).length;
    }

    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && (await decoded(caller) !== 1 || await decoded(guest) !== 2)) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const counts = await Promise.all([decoded(caller), decoded(guest)]);
    await voice.publishTrack(caller, 'camera', null);
    const active = caller.getSenders().map((sender) => Boolean(sender.track));
    caller.close();
    guest.close();
    return { counts, active };
  });
  assert.deepEqual(result.counts, [1, 2]);
  assert.deepEqual(result.active, [false, true]);
  console.log('Bidirectional video passed. Stopping camera preserved screen sharing.');
} finally {
  await browser.close();
}
