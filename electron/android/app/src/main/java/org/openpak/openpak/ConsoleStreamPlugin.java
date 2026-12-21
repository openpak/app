package org.openpak.openpak;

import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONObject;

@CapacitorPlugin(name = "ConsoleStream")
public class ConsoleStreamPlugin extends Plugin {
    private static final int OPST_MAGIC = 0x5453504F;
    private static final int OPST_HEADER_SIZE = 20;
    private static final int OPST_DISCOVERY_PORT = 24720;
    private static final int OPST_DEFAULT_TCP_PORT = 24721;
    private static final int OPST_MAX_PAYLOAD = 262144;
    private static final int KIND_VIDEO = 1;
    private static final int KIND_AUDIO = 2;
    private static final int KIND_CHALLENGE = 4;
    private static final int KIND_AUTH = 5;
    private static final int KIND_WELCOME = 6;
    private static final int KIND_ERROR = 7;
    private static final int KIND_REQUEST_KEYFRAME = 8;
    private static final String WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final AtomicBoolean active = new AtomicBoolean(false);
    private volatile Socket tcpSocket;
    private volatile ServerSocket wsServer;
    private volatile Socket wsClient;
    private final Object wsWriteLock = new Object();
    private final List<byte[]> pendingFrames = new ArrayList<>();

    private static boolean isAllowedLanHost(String host) {
        if (host == null) return false;
        String h = host.trim().toLowerCase();
        if (h.isEmpty() || h.length() > 253) return false;
        if (h.equals("localhost") || h.equals("127.0.0.1") || h.equals("::1")) return true;
        if (h.endsWith(".local")) return true;
        String[] parts = h.split("\\.");
        if (parts.length != 4) return false;
        try {
            int a = Integer.parseInt(parts[0]);
            int b = Integer.parseInt(parts[1]);
            int c = Integer.parseInt(parts[2]);
            int d = Integer.parseInt(parts[3]);
            if (a < 0 || a > 255 || b < 0 || b > 255 || c < 0 || c > 255 || d < 0 || d > 255) return false;
            return a == 10 || a == 127 || (a == 192 && b == 168)
                || (a == 172 && b >= 16 && b <= 31) || (a == 169 && b == 254);
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private static byte[] encodeOpstPacket(int kind, int flags, long timestampUs, byte[] payload) {
        int len = payload == null ? 0 : payload.length;
        ByteBuffer buf = ByteBuffer.allocate(OPST_HEADER_SIZE + len).order(ByteOrder.LITTLE_ENDIAN);
        buf.putInt(OPST_MAGIC);
        buf.put((byte) kind);
        buf.put((byte) flags);
        buf.putShort((short) 0);
        buf.putInt(len);
        buf.putLong(timestampUs);
        if (len > 0) buf.put(payload);
        return buf.array();
    }

    private static byte[] buildWsFrame(int opcode, byte[] payload) {
        int len = payload.length;
        int hdrLen = len < 126 ? 2 : (len < 65536 ? 4 : 10);
        byte[] out = new byte[hdrLen + len];
        out[0] = (byte) (0x80 | (opcode & 0x0f));
        if (len < 126) {
            out[1] = (byte) len;
        } else if (len < 65536) {
            out[1] = 126;
            out[2] = (byte) ((len >> 8) & 0xff);
            out[3] = (byte) (len & 0xff);
        } else {
            out[1] = 127;
            long l = len;
            for (int i = 0; i < 8; i++) {
                out[2 + i] = (byte) ((l >> (56 - i * 8)) & 0xff);
            }
        }
        System.arraycopy(payload, 0, out, hdrLen, len);
        return out;
    }

    private static byte[] hmacSha256(String pin, byte[] nonce) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(pin.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return mac.doFinal(nonce);
    }

    private static String randomTokenHex() {
        byte[] b = new byte[24];
        new SecureRandom().nextBytes(b);
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte v : b) sb.append(String.format("%02x", v & 0xff));
        return sb.toString();
    }

    @PluginMethod
    public void discover(PluginCall call) {
        int rawTimeout = call.getInt("timeoutMs", 1500);
        int timeoutMs = Math.max(400, Math.min(4000, rawTimeout));
        executor.execute(() -> {
            Map<String, JSObject> found = new LinkedHashMap<>();
            try (DatagramSocket sock = new DatagramSocket()) {
                sock.setBroadcast(true);
                sock.setSoTimeout(250);
                byte[] probe = "OPST_DISCOVER\n".getBytes(StandardCharsets.UTF_8);
                DatagramPacket pkt = new DatagramPacket(
                    probe, probe.length, InetAddress.getByName("255.255.255.255"), OPST_DISCOVERY_PORT);
                sock.send(pkt);

                long deadline = System.currentTimeMillis() + timeoutMs;
                byte[] buf = new byte[2048];
                while (System.currentTimeMillis() < deadline) {
                    DatagramPacket resp = new DatagramPacket(buf, buf.length);
                    try {
                        sock.receive(resp);
                        String host = resp.getAddress().getHostAddress();
                        if (!isAllowedLanHost(host)) continue;
                        String body = new String(resp.getData(), 0, resp.getLength(), StandardCharsets.UTF_8);
                        JSONObject json = new JSONObject(body);
                        if (!"OPST".equals(json.optString("magic")) || json.optInt("version", 0) != 1) continue;
                        String source = json.optString("source", "");
                        if (!"switch".equals(source) && !"harbor".equals(source)) continue;
                        int tcpPort = json.optInt("tcp_port", OPST_DEFAULT_TCP_PORT);
                        String deviceId = json.optString("device_id", host + ":" + tcpPort);
                        JSObject item = new JSObject();
                        item.put("source", source);
                        item.put("deviceId", deviceId);
                        item.put("deviceName", json.optString("device_name", "switch".equals(source) ? "Nintendo Switch" : "Harbor"));
                        item.put("titleName", json.optString("title_name", ""));
                        item.put("host", host);
                        item.put("tcpPort", tcpPort);
                        item.put("width", json.optInt("width", 1280));
                        item.put("height", json.optInt("height", 720));
                        item.put("fps", json.optInt("fps", 30));
                        item.put("audioRate", json.optInt("audio_rate", 48000));
                        item.put("audioChannels", json.optInt("audio_channels", 2));
                        item.put("busy", json.optBoolean("busy", false));
                        found.put(deviceId, item);
                    } catch (SocketTimeoutException ignored) {
                        // continue until deadline
                    } catch (Exception ignored) {
                        // ignore malformed beacon
                    }
                }
            } catch (Exception ignored) {
                // return whatever was found
            }
            JSArray arr = new JSArray();
            for (JSObject item : found.values()) arr.put(item);
            JSObject out = new JSObject();
            out.put("consoles", arr);
            call.resolve(out);
        });
    }

    @PluginMethod
    public void connect(PluginCall call) {
        String host = call.getString("host", "").trim();
        int port = call.getInt("port", OPST_DEFAULT_TCP_PORT);
        String rawPin = call.getString("pin", "").replaceAll("\\s+", "");

        if (!isAllowedLanHost(host)) {
            call.reject("Only local network addresses (LAN/Wi-Fi) are supported.");
            return;
        }
        if (port < 1024 || port > 65535) {
            call.reject("Invalid port number.");
            return;
        }
        if (!rawPin.matches("\\d{6}")) {
            call.reject("Enter the 6-digit PIN shown on your Switch or Harbor.");
            return;
        }

        executor.execute(() -> {
            closeActive();
            active.set(true);
            String token = randomTokenHex();
            try {
                ServerSocket server = new ServerSocket(0, 2, InetAddress.getByName("127.0.0.1"));
                wsServer = server;
                int wsPort = server.getLocalPort();

                Socket sock = new Socket();
                sock.connect(new InetSocketAddress(host, port), 5000);
                sock.setTcpNoDelay(true);
                sock.setSoTimeout(6000);
                tcpSocket = sock;

                DataInputStream in = new DataInputStream(new BufferedInputStream(sock.getInputStream(), 65536));
                OutputStream out = sock.getOutputStream();

                // Read CHALLENGE
                byte[] header = new byte[OPST_HEADER_SIZE];
                in.readFully(header);
                ByteBuffer hb = ByteBuffer.wrap(header).order(ByteOrder.LITTLE_ENDIAN);
                if (hb.getInt() != OPST_MAGIC) throw new IOException("Invalid stream header.");
                int kind = hb.get() & 0xff;
                hb.get();
                hb.getShort();
                int len = hb.getInt();
                hb.getLong();
                if (kind == KIND_ERROR && len <= OPST_MAX_PAYLOAD) {
                    byte[] errBytes = new byte[len];
                    in.readFully(errBytes);
                    throw new IOException(mapError(new String(errBytes, StandardCharsets.UTF_8)));
                }
                if (kind != KIND_CHALLENGE || len != 16) throw new IOException("Invalid pairing challenge.");
                byte[] nonce = new byte[16];
                in.readFully(nonce);

                byte[] digest = hmacSha256(rawPin, nonce);
                out.write(encodeOpstPacket(KIND_AUTH, 0, 0L, digest));
                out.flush();

                // Read WELCOME or ERROR
                in.readFully(header);
                hb = ByteBuffer.wrap(header).order(ByteOrder.LITTLE_ENDIAN);
                if (hb.getInt() != OPST_MAGIC) throw new IOException("Invalid response header.");
                kind = hb.get() & 0xff;
                hb.get();
                hb.getShort();
                len = hb.getInt();
                hb.getLong();
                if (len < 0 || len > OPST_MAX_PAYLOAD) throw new IOException("Invalid payload length.");
                byte[] body = new byte[len];
                if (len > 0) in.readFully(body);
                if (kind == KIND_ERROR) {
                    throw new IOException(mapError(new String(body, StandardCharsets.UTF_8)));
                }
                if (kind != KIND_WELCOME) throw new IOException("Unexpected response during pairing.");

                JSONObject w = new JSONObject(new String(body, StandardCharsets.UTF_8));
                JSObject welcome = new JSObject();
                String src = "switch".equals(w.optString("source")) ? "switch" : "harbor";
                welcome.put("source", src);
                welcome.put("deviceName", w.optString("device_name", "switch".equals(src) ? "Nintendo Switch" : "Harbor"));
                if (w.has("title_name")) welcome.put("titleName", w.optString("title_name", ""));
                welcome.put("width", w.optInt("width", 1280));
                welcome.put("height", w.optInt("height", 720));
                welcome.put("fps", w.optInt("fps", 30));
                welcome.put("audioRate", w.optInt("audio_rate", 48000));
                welcome.put("audioChannels", w.optInt("audio_channels", 2));

                sock.setSoTimeout(0);
                executor.execute(() -> acceptLoopbackWs(server, token, out));
                executor.execute(() -> pumpTcpToWs(in));

                JSObject res = new JSObject();
                res.put("wsUrl", "ws://127.0.0.1:" + wsPort + "/stream?token=" + token);
                res.put("welcome", welcome);
                res.put("host", host);
                res.put("port", port);
                call.resolve(res);
            } catch (Exception e) {
                closeActive();
                call.reject(e.getMessage() != null ? e.getMessage() : "Could not connect to console.");
            }
        });
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        closeActive();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        closeActive();
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private static String mapError(String raw) {
        String code = raw == null ? "" : raw.trim().toLowerCase();
        if ("invalid_pin".equals(code)) return "Incorrect 6-digit PIN. Check the PIN shown on your console.";
        if ("busy".equals(code)) return "This console is already streaming to another app.";
        return code.isEmpty() ? "Console rejected connection." : "Console rejected connection: " + code;
    }

    private void acceptLoopbackWs(ServerSocket server, String token, OutputStream tcpOut) {
        while (active.get() && !server.isClosed()) {
            try {
                Socket client = server.accept();
                client.setTcpNoDelay(true);
                BufferedReader reader = new BufferedReader(new InputStreamReader(client.getInputStream(), StandardCharsets.US_ASCII));
                String requestLine = reader.readLine();
                String wsKey = null;
                String line;
                while ((line = reader.readLine()) != null && !line.isEmpty()) {
                    if (line.toLowerCase().startsWith("sec-websocket-key:")) {
                        wsKey = line.substring(line.indexOf(':') + 1).trim();
                    }
                }
                if (requestLine == null || !requestLine.contains("/stream?token=" + token) || wsKey == null) {
                    client.getOutputStream().write("HTTP/1.1 403 Forbidden\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
                    client.close();
                    continue;
                }
                MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
                String accept = Base64.encodeToString(
                    sha1.digest((wsKey + WS_GUID).getBytes(StandardCharsets.US_ASCII)), Base64.NO_WRAP);
                String resp = "HTTP/1.1 101 Switching Protocols\r\n"
                    + "Upgrade: websocket\r\n"
                    + "Connection: Upgrade\r\n"
                    + "Sec-WebSocket-Accept: " + accept + "\r\n\r\n";
                OutputStream wsOut = client.getOutputStream();
                wsOut.write(resp.getBytes(StandardCharsets.US_ASCII));
                wsOut.flush();

                synchronized (wsWriteLock) {
                    if (wsClient != null && wsClient != client) {
                        try { wsClient.close(); } catch (IOException ignored) {}
                    }
                    wsClient = client;
                    for (byte[] frame : pendingFrames) {
                        wsOut.write(buildWsFrame(0x2, frame));
                    }
                    pendingFrames.clear();
                    wsOut.flush();
                }

                try {
                    tcpOut.write(encodeOpstPacket(KIND_REQUEST_KEYFRAME, 0, 0L, null));
                    tcpOut.flush();
                } catch (IOException ignored) {}
            } catch (Exception ignored) {
                break;
            }
        }
    }

    private void pumpTcpToWs(DataInputStream in) {
        byte[] header = new byte[OPST_HEADER_SIZE];
        try {
            while (active.get()) {
                in.readFully(header);
                ByteBuffer hb = ByteBuffer.wrap(header).order(ByteOrder.LITTLE_ENDIAN);
                if (hb.getInt() != OPST_MAGIC) break;
                int kind = hb.get() & 0xff;
                hb.get();
                hb.getShort();
                int len = hb.getInt();
                hb.getLong();
                if (len < 0 || len > OPST_MAX_PAYLOAD) break;
                byte[] full = new byte[OPST_HEADER_SIZE + len];
                System.arraycopy(header, 0, full, 0, OPST_HEADER_SIZE);
                if (len > 0) in.readFully(full, OPST_HEADER_SIZE, len);
                if (kind != KIND_VIDEO && kind != KIND_AUDIO) continue;

                synchronized (wsWriteLock) {
                    if (wsClient != null && !wsClient.isClosed()) {
                        wsClient.getOutputStream().write(buildWsFrame(0x2, full));
                    } else if (pendingFrames.size() < 30) {
                        pendingFrames.add(full);
                    }
                }
            }
        } catch (Exception ignored) {
            // stream closed
        } finally {
            closeActive();
        }
    }

    private void closeActive() {
        active.set(false);
        synchronized (wsWriteLock) {
            pendingFrames.clear();
            if (wsClient != null) {
                try { wsClient.close(); } catch (IOException ignored) {}
                wsClient = null;
            }
        }
        if (tcpSocket != null) {
            try { tcpSocket.close(); } catch (IOException ignored) {}
            tcpSocket = null;
        }
        if (wsServer != null) {
            try { wsServer.close(); } catch (IOException ignored) {}
            wsServer = null;
        }
    }
}
