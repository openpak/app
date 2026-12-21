import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import net from 'node:net';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  decodeOpstPacket,
  encodeOpstPacket,
  OPST_FLAG_HAS_SPS_PPS,
  OPST_FLAG_KEYFRAME,
  OpstStreamParser,
} = require('../../dist-electron/opst.js');
const { ConsoleStreamBridge } = require('../../dist-electron/consoleStream.js');

const KIND_VIDEO = 1;
const KIND_AUDIO = 2;
const KIND_CHALLENGE = 4;
const KIND_AUTH = 5;
const KIND_WELCOME = 6;
const KIND_ERROR = 7;
const KIND_REQUEST_KEYFRAME = 8;

function startMockConsole({ pin, busy = false, sendSampleFrames = false }) {
  return new Promise((resolve) => {
    let resolveKf;
    const receivedKeyframeReq = new Promise((r) => {
      resolveKf = r;
    });
    const srv = net.createServer((sock) => {
      const nonce = crypto.randomBytes(16);
      sock.write(Buffer.from(encodeOpstPacket(KIND_CHALLENGE, 0, 0n, nonce)));
      const parser = new OpstStreamParser();
      let authed = false;

      sock.on('data', (chunk) => {
        for (const pkt of parser.push(chunk)) {
          if (!authed && pkt.kind === KIND_AUTH) {
            const expected = crypto.createHmac('sha256', pin).update(nonce).digest();
            if (pkt.payload.byteLength !== 32 || !crypto.timingSafeEqual(pkt.payload, expected)) {
              sock.write(Buffer.from(encodeOpstPacket(KIND_ERROR, 0, 0n, Buffer.from('invalid_pin'))));
              sock.end();
              return;
            }
            if (busy) {
              sock.write(Buffer.from(encodeOpstPacket(KIND_ERROR, 0, 0n, Buffer.from('busy'))));
              sock.end();
              return;
            }
            authed = true;
            const welcome = Buffer.from(
              JSON.stringify({
                source: 'harbor',
                device_name: 'Test Harbor',
                width: 1280,
                height: 720,
                fps: 30,
                audio_rate: 48000,
                audio_channels: 2,
              }),
            );
            sock.write(Buffer.from(encodeOpstPacket(KIND_WELCOME, 0, 0n, welcome)));
            if (sendSampleFrames) {
              const video = new Uint8Array([0, 0, 0, 1, 0x67, 0x42, 0xe0, 0x1f, 0, 0, 0, 1, 0x65, 0x88]);
              sock.write(
                Buffer.from(
                  encodeOpstPacket(KIND_VIDEO, OPST_FLAG_KEYFRAME | OPST_FLAG_HAS_SPS_PPS, 1000n, video),
                ),
              );
              const pcm = new Uint8Array(16).fill(0x2a);
              sock.write(Buffer.from(encodeOpstPacket(KIND_AUDIO, 0, 1000n, pcm)));
            }
          } else if (authed && pkt.kind === KIND_REQUEST_KEYFRAME) {
            resolveKf(true);
          }
        }
      });
    });
    srv.listen(0, '127.0.0.1', () => {
      resolve({ srv, port: srv.address().port, receivedKeyframeReq });
    });
  });
}

async function run() {
  const { srv, port, receivedKeyframeReq } = await startMockConsole({
    pin: '654321',
    sendSampleFrames: true,
  });
  const bridge = new ConsoleStreamBridge();
  try {
    // 1. Wrong PIN rejected
    await assert.rejects(
      () => bridge.connect({ host: '127.0.0.1', port, pin: '000000' }),
      /Incorrect 6-digit PIN/i,
    );

    // 2. Correct PIN authenticates and relays OPST video+audio frames over loopback WS
    const res = await bridge.connect({ host: '127.0.0.1', port, pin: '654321' });
    assert.equal(res.welcome.source, 'harbor');
    assert.equal(res.welcome.width, 1280);
    assert.equal(res.welcome.height, 720);
    assert.equal(res.welcome.fps, 30);

    const url = new URL(res.wsUrl);
    const frames = await new Promise((resolve, reject) => {
      const sock = net.createConnection({ host: url.hostname, port: Number(url.port) }, () => {
        const wsKey = crypto.randomBytes(16).toString('base64');
        sock.write(
          `GET ${url.pathname}${url.search} HTTP/1.1\r\n` +
            `Host: ${url.host}\r\n` +
            'Upgrade: websocket\r\n' +
            'Connection: Upgrade\r\n' +
            `Sec-WebSocket-Key: ${wsKey}\r\n` +
            'Sec-WebSocket-Version: 13\r\n\r\n',
        );
      });
      let buf = Buffer.alloc(0);
      let upgraded = false;
      const collected = [];
      sock.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        if (!upgraded) {
          const idx = buf.indexOf('\r\n\r\n');
          if (idx === -1) return;
          const header = buf.subarray(0, idx).toString('ascii');
          if (!header.startsWith('HTTP/1.1 101')) {
            sock.destroy();
            reject(new Error(`Unexpected WS response: ${header}`));
            return;
          }
          upgraded = true;
          buf = buf.subarray(idx + 4);
        }
        while (buf.length >= 2) {
          let len = buf[1] & 0x7f;
          let off = 2;
          if (len === 126) {
            if (buf.length < 4) break;
            len = buf.readUInt16BE(2);
            off = 4;
          }
          if (buf.length < off + len) break;
          collected.push(new Uint8Array(buf.subarray(off, off + len)));
          buf = buf.subarray(off + len);
          if (collected.length >= 2) {
            sock.destroy();
            resolve(collected);
            return;
          }
        }
      });
      sock.on('error', reject);
    });

    assert.equal(await receivedKeyframeReq, true);
    const pkt0 = decodeOpstPacket(frames[0]);
    const pkt1 = decodeOpstPacket(frames[1]);
    assert.equal(pkt0.kind, KIND_VIDEO);
    assert.equal(pkt0.flags, OPST_FLAG_KEYFRAME | OPST_FLAG_HAS_SPS_PPS);
    assert.equal(pkt1.kind, KIND_AUDIO);
    assert.equal(pkt1.payload.byteLength, 16);

    // 3. Busy console rejected cleanly
    const busyMock = await startMockConsole({ pin: '111222', busy: true });
    try {
      await assert.rejects(
        () => bridge.connect({ host: '127.0.0.1', port: busyMock.port, pin: '111222' }),
        /already streaming/i,
      );
    } finally {
      await new Promise((r) => busyMock.srv.close(r));
    }

    console.log('PASS: console_bridge_e2e (PIN auth, loopback WS frame relay, keyframe request, busy reject)');
  } finally {
    bridge.dispose();
    await new Promise((r) => srv.close(r));
  }
}

await run();
