import crypto from 'node:crypto';
import dgram from 'node:dgram';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import {
  encodeOpstPacket,
  isAllowedLanHost,
  normalizePin,
  OPST_DEFAULT_TCP_PORT,
  OPST_DISCOVER_PROBE,
  OPST_DISCOVERY_PORT,
  OPST_HEADER_SIZE,
  OpstKind,
  OpstStreamParser,
  parseDiscoveryBeacon,
  parseWelcomePayload,
  type ConsoleConnectRequest,
  type ConsoleConnectResult,
  type DiscoveredConsole,
  type OpstWelcome,
} from './opst';

export type { ConsoleConnectRequest, ConsoleConnectResult };

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function buildWsFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function broadcastAddresses(): string[] {
  const addrs = new Set<string>(['255.255.255.255']);
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    for (const info of entries ?? []) {
      if (info.family !== 'IPv4' || info.internal || !info.netmask) continue;
      const ip = info.address.split('.').map(Number);
      const mask = info.netmask.split('.').map(Number);
      if (ip.length !== 4 || mask.length !== 4) continue;
      const bcast = ip.map((octet, idx) => (octet | (~mask[idx] & 0xff)) & 0xff).join('.');
      addrs.add(bcast);
    }
  }
  return [...addrs];
}

function mapErrorCode(raw: string): string {
  const code = raw.trim().toLowerCase();
  if (code === 'invalid_pin') return 'Incorrect 6-digit PIN. Check the PIN shown on your console.';
  if (code === 'busy') return 'This console is already streaming to another app.';
  return code ? `Console rejected connection: ${code}` : 'Console rejected connection.';
}

export class ConsoleStreamBridge {
  private tcpSocket: net.Socket | null = null;
  private httpServer: http.Server | null = null;
  private wsSocket: net.Socket | null = null;
  private wsToken = '';
  private pendingFrames: Buffer[] = [];
  private active = false;

  async discover(timeoutMs = 1500): Promise<DiscoveredConsole[]> {
    const clamped = Math.max(400, Math.min(4000, timeoutMs));
    return new Promise((resolve) => {
      const found = new Map<string, DiscoveredConsole>();
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      let done = false;

      const finish = () => {
        if (done) return;
        done = true;
        try {
          sock.close();
        } catch {
          // ignore
        }
        resolve([...found.values()]);
      };

      sock.on('error', () => finish());
      sock.on('message', (msg, rinfo) => {
        const parsed = parseDiscoveryBeacon(msg.toString('utf8'), rinfo.address);
        if (parsed) {
          found.set(parsed.deviceId, parsed);
        }
      });

      sock.bind(0, () => {
        try {
          sock.setBroadcast(true);
        } catch {
          // ignore
        }
        const probe = Buffer.from(OPST_DISCOVER_PROBE, 'utf8');
        const targets = broadcastAddresses();
        const sendProbes = () => {
          for (const target of targets) {
            try {
              sock.send(probe, OPST_DISCOVERY_PORT, target);
            } catch {
              // ignore unreachable interface
            }
          }
        };
        sendProbes();
        setTimeout(sendProbes, Math.min(400, Math.floor(clamped / 3)));
        setTimeout(finish, clamped);
      });
    });
  }

  async connect(req: ConsoleConnectRequest): Promise<ConsoleConnectResult> {
    this.disconnect();

    const host = req.host.trim();
    const port = Number.isInteger(req.port) ? Number(req.port) : OPST_DEFAULT_TCP_PORT;
    if (!isAllowedLanHost(host)) {
      throw new Error('Only local network addresses (LAN/Wi-Fi) are supported.');
    }
    if (port < 1024 || port > 65535) {
      throw new Error('Invalid port number.');
    }
    const pin = normalizePin(req.pin);
    if (!pin) {
      throw new Error('Enter the 6-digit PIN shown on your Switch or Harbor.');
    }

    const token = crypto.randomBytes(24).toString('hex');
    this.wsToken = token;
    this.pendingFrames = [];
    this.active = true;

    const wsPort = await this.startLoopbackWsServer(token);

    try {
      const welcome = await this.connectOpstTcp(host, port, pin);
      return {
        wsUrl: `ws://127.0.0.1:${wsPort}/stream?token=${token}`,
        welcome,
        host,
        port,
      };
    } catch (err) {
      this.disconnect();
      throw err;
    }
  }

  disconnect(): void {
    this.active = false;
    this.pendingFrames = [];
    this.wsToken = '';

    if (this.tcpSocket) {
      try {
        this.tcpSocket.destroy();
      } catch {
        // ignore
      }
      this.tcpSocket = null;
    }
    if (this.wsSocket) {
      try {
        this.wsSocket.write(buildWsFrame(0x8, Buffer.alloc(0)));
        this.wsSocket.end();
      } catch {
        // ignore
      }
      this.wsSocket = null;
    }
    if (this.httpServer) {
      try {
        this.httpServer.close();
      } catch {
        // ignore
      }
      this.httpServer = null;
    }
  }

  dispose(): void {
    this.disconnect();
  }

  private startLoopbackWsServer(token: string): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = http.createServer((_req, res) => {
        res.writeHead(426);
        res.end('Upgrade Required');
      });

      server.on('upgrade', (req, socket: net.Socket, _head) => {
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');
        const supplied = parsed.searchParams.get('token') || '';
        const key = req.headers['sec-websocket-key'];
        if (
          parsed.pathname !== '/stream' ||
          typeof key !== 'string' ||
          supplied.length !== token.length ||
          !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(token))
        ) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }

        const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
        socket.write(
          'HTTP/1.1 101 Switching Protocols\r\n' +
            'Upgrade: websocket\r\n' +
            'Connection: Upgrade\r\n' +
            `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
        );
        socket.setNoDelay(true);

        if (this.wsSocket && this.wsSocket !== socket) {
          try {
            this.wsSocket.destroy();
          } catch {
            // ignore
          }
        }
        this.wsSocket = socket;

        // Flush any buffered startup keyframes/audio frames.
        for (const frame of this.pendingFrames) {
          this.sendWsBinary(frame);
        }
        this.pendingFrames = [];

        // Ask the console for a fresh keyframe once the renderer WebSocket attaches.
        if (this.tcpSocket && !this.tcpSocket.destroyed) {
          try {
            const reqKf = encodeOpstPacket(OpstKind.RequestKeyframe, 0, 0n);
            this.tcpSocket.write(Buffer.from(reqKf));
          } catch {
            // ignore
          }
        }

        socket.on('data', (chunk) => {
          // Handle close/ping frames from client minimally.
          if (chunk.length >= 2) {
            const opcode = chunk[0] & 0x0f;
            if (opcode === 0x8) {
              socket.end();
            } else if (opcode === 0x9) {
              try {
                socket.write(buildWsFrame(0xa, Buffer.alloc(0)));
              } catch {
                // ignore
              }
            }
          }
        });

        socket.on('close', () => {
          if (this.wsSocket === socket) this.wsSocket = null;
        });
        socket.on('error', () => {
          if (this.wsSocket === socket) this.wsSocket = null;
        });
      });

      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Failed to bind local stream bridge.'));
          return;
        }
        this.httpServer = server;
        resolve(addr.port);
      });
    });
  }

  private sendWsBinary(rawOpstFrame: Buffer): void {
    const sock = this.wsSocket;
    if (!sock || sock.destroyed) {
      // Buffer up to 30 frames briefly while renderer attaches to loopback WS.
      if (this.pendingFrames.length < 30) {
        this.pendingFrames.push(rawOpstFrame);
      }
      return;
    }
    // Drop non-keyframe video frames if renderer is backpressured.
    if (sock.writableLength > 1024 * 1024) {
      const kind = rawOpstFrame[4];
      const flags = rawOpstFrame[5];
      if (kind === OpstKind.VideoH264 && (flags & 0x01) === 0) {
        return;
      }
    }
    try {
      sock.write(buildWsFrame(0x2, rawOpstFrame));
    } catch {
      // ignore write race on teardown
    }
  }

  private connectOpstTcp(host: string, port: number, pin: string): Promise<OpstWelcome> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host, port });
      this.tcpSocket = socket;
      socket.setNoDelay(true);

      const parser = new OpstStreamParser();
      let settled = false;
      let handshakeDone = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          socket.destroy();
          reject(new Error('Timed out connecting to console. Make sure streaming is enabled and both devices are on the same Wi-Fi.'));
        }
      }, 6000);

      const fail = (err: Error) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(err);
        } else if (this.wsSocket && !this.wsSocket.destroyed) {
          try {
            this.wsSocket.write(buildWsFrame(0x8, Buffer.alloc(0)));
            this.wsSocket.end();
          } catch {
            // ignore
          }
        }
      };

      socket.on('data', (chunk: Buffer) => {
        if (!this.active) return;
        let packets;
        try {
          packets = parser.push(chunk);
        } catch (err) {
          fail(err instanceof Error ? err : new Error('Malformed stream packet.'));
          socket.destroy();
          return;
        }

        for (const pkt of packets) {
          if (!handshakeDone) {
            if (pkt.kind === OpstKind.Challenge) {
              if (pkt.payload.byteLength !== 16) {
                fail(new Error('Invalid challenge from console.'));
                socket.destroy();
                return;
              }
              const digest = crypto.createHmac('sha256', pin).update(pkt.payload).digest();
              const auth = encodeOpstPacket(OpstKind.Auth, 0, 0n, digest);
              socket.write(Buffer.from(auth));
            } else if (pkt.kind === OpstKind.Welcome) {
              try {
                const welcome = parseWelcomePayload(pkt.payload);
                handshakeDone = true;
                clearTimeout(timer);
                if (!settled) {
                  settled = true;
                  resolve(welcome);
                }
              } catch {
                fail(new Error('Invalid welcome metadata from console.'));
                socket.destroy();
                return;
              }
            } else if (pkt.kind === OpstKind.Error) {
              const reason = Buffer.from(pkt.payload).toString('utf8');
              fail(new Error(mapErrorCode(reason)));
              socket.destroy();
              return;
            }
          } else if (pkt.kind === OpstKind.VideoH264 || pkt.kind === OpstKind.AudioPcm) {
            const raw = encodeOpstPacket(pkt.kind, pkt.flags, pkt.timestampUs, pkt.payload);
            this.sendWsBinary(Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength));
          } else if (pkt.kind === OpstKind.Error) {
            const reason = Buffer.from(pkt.payload).toString('utf8');
            fail(new Error(mapErrorCode(reason)));
            socket.destroy();
            return;
          }
        }
      });

      socket.on('error', (err) => {
        fail(new Error(`Could not reach console at ${host}:${port} (${err.message}).`));
      });

      socket.on('close', () => {
        if (!settled) {
          fail(new Error('Console closed the connection during pairing.'));
        } else if (this.wsSocket && !this.wsSocket.destroyed) {
          try {
            this.wsSocket.write(buildWsFrame(0x8, Buffer.alloc(0)));
            this.wsSocket.end();
          } catch {
            // ignore
          }
        }
      });
    });
  }
}

export { OPST_HEADER_SIZE };
