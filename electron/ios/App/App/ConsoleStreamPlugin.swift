import Capacitor
import CommonCrypto
import Foundation
import Network

@objc(ConsoleStreamPlugin)
public class ConsoleStreamPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ConsoleStreamPlugin"
    public let jsName = "ConsoleStream"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "discover", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise),
    ]

    private let opstMagic: UInt32 = 0x5453504F
    private let opstHeaderSize = 20
    private let opstDiscoveryPort: UInt16 = 24720
    private let opstDefaultTcpPort: UInt16 = 24721
    private let opstMaxPayload = 262144
    private let wsGuid = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

    private let queue = DispatchQueue(label: "org.openpak.consolestream", qos: .userInitiated)
    private var active = false
    private var tcpFd: Int32 = -1
    private var wsServerFd: Int32 = -1
    private var wsClientFd: Int32 = -1
    private var pendingFrames: [Data] = []
    private let lock = NSLock()

    private func isAllowedLanHost(_ raw: String) -> Bool {
        let host = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if host.isEmpty || host.count > 253 { return false }
        if host == "localhost" || host == "127.0.0.1" || host == "::1" || host.hasSuffix(".local") {
            return true
        }
        let parts = host.split(separator: ".").compactMap { Int($0) }
        guard parts.count == 4, parts.allSatisfy({ $0 >= 0 && $0 <= 255 }) else { return false }
        let (a, b) = (parts[0], parts[1])
        return a == 10 || a == 127 || (a == 192 && b == 168)
            || (a == 172 && b >= 16 && b <= 31) || (a == 169 && b == 254)
    }

    private func encodeOpstPacket(kind: UInt8, flags: UInt8, timestampUs: UInt64, payload: Data) -> Data {
        var data = Data(capacity: opstHeaderSize + payload.count)
        var magic = opstMagic.littleEndian
        var reserved: UInt16 = 0
        var len = UInt32(payload.count).littleEndian
        var ts = timestampUs.littleEndian
        data.append(Data(bytes: &magic, count: 4))
        data.append(kind)
        data.append(flags)
        data.append(Data(bytes: &reserved, count: 2))
        data.append(Data(bytes: &len, count: 4))
        data.append(Data(bytes: &ts, count: 8))
        data.append(payload)
        return data
    }

    private func hmacSha256(pin: String, nonce: Data) -> Data {
        let keyData = Data(pin.utf8)
        var digest = Data(count: Int(CC_SHA256_DIGEST_LENGTH))
        digest.withUnsafeMutableBytes { outPtr in
            keyData.withUnsafeBytes { keyPtr in
                nonce.withUnsafeBytes { msgPtr in
                    CCHmac(
                        CCHmacAlgorithm(kCCHmacAlgSHA256),
                        keyPtr.baseAddress, keyData.count,
                        msgPtr.baseAddress, nonce.count,
                        outPtr.baseAddress
                    )
                }
            }
        }
        return digest
    }

    private func sha1Base64(_ input: String) -> String {
        let data = Data(input.utf8)
        var digest = Data(count: Int(CC_SHA1_DIGEST_LENGTH))
        digest.withUnsafeMutableBytes { outPtr in
            data.withUnsafeBytes { inPtr in
                _ = CC_SHA1(inPtr.baseAddress, CC_LONG(data.count), outPtr.bindMemory(to: UInt8.self).baseAddress)
            }
        }
        return digest.base64EncodedString()
    }

    private func buildWsFrame(opcode: UInt8, payload: Data) -> Data {
        var frame = Data()
        frame.append(0x80 | (opcode & 0x0f))
        let len = payload.count
        if len < 126 {
            frame.append(UInt8(len))
        } else if len < 65536 {
            frame.append(126)
            var be = UInt16(len).bigEndian
            frame.append(Data(bytes: &be, count: 2))
        } else {
            frame.append(127)
            var be = UInt64(len).bigEndian
            frame.append(Data(bytes: &be, count: 8))
        }
        frame.append(payload)
        return frame
    }

    private func readExact(fd: Int32, count: Int) -> Data? {
        var out = Data(count: count)
        var got = 0
        while got < count {
            let n = out.withUnsafeMutableBytes { ptr -> Int in
                let base = ptr.baseAddress!.advanced(by: got)
                return recv(fd, base, count - got, 0)
            }
            if n <= 0 { return nil }
            got += n
        }
        return out
    }

    private func writeAll(fd: Int32, data: Data) -> Bool {
        var sent = 0
        while sent < data.count {
            let n = data.withUnsafeBytes { ptr -> Int in
                let base = ptr.baseAddress!.advanced(by: sent)
                return send(fd, base, data.count - sent, 0)
            }
            if n <= 0 { return false }
            sent += n
        }
        return true
    }

    @objc func discover(_ call: CAPPluginCall) {
        let timeoutMs = max(400, min(4000, call.getInt("timeoutMs") ?? 1500))
        queue.async {
            var found: [String: JSObject] = [:]
            let fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP)
            if fd >= 0 {
                defer { close(fd) }
                var yes: Int32 = 1
                setsockopt(fd, SOL_SOCKET, SO_BROADCAST, &yes, socklen_t(MemoryLayout<Int32>.size))
                var tv = timeval(tv_sec: 0, tv_usec: 250_000)
                setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size))

                var dest = sockaddr_in()
                dest.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
                dest.sin_family = sa_family_t(AF_INET)
                dest.sin_port = self.opstDiscoveryPort.bigEndian
                dest.sin_addr.s_addr = INADDR_BROADCAST

                let probe = Data("OPST_DISCOVER\n".utf8)
                _ = probe.withUnsafeBytes { ptr in
                    withUnsafePointer(to: &dest) { addrPtr in
                        addrPtr.withMemoryRebound(to: sockaddr.self, capacity: 1) { sa in
                            sendto(fd, ptr.baseAddress, probe.count, 0, sa, socklen_t(MemoryLayout<sockaddr_in>.size))
                        }
                    }
                }

                let deadline = Date().timeIntervalSince1970 + Double(timeoutMs) / 1000.0
                var buf = [UInt8](repeating: 0, count: 2048)
                while Date().timeIntervalSince1970 < deadline {
                    var srcAddr = sockaddr_in()
                    var addrLen = socklen_t(MemoryLayout<sockaddr_in>.size)
                    let n = withUnsafeMutablePointer(to: &srcAddr) { addrPtr in
                        addrPtr.withMemoryRebound(to: sockaddr.self, capacity: 1) { sa in
                            recvfrom(fd, &buf, buf.count, 0, sa, &addrLen)
                        }
                    }
                    if n <= 0 { continue }
                    var ipBuf = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
                    var addr = srcAddr.sin_addr
                    inet_ntop(AF_INET, &addr, &ipBuf, socklen_t(INET_ADDRSTRLEN))
                    let host = String(cString: ipBuf)
                    guard self.isAllowedLanHost(host) else { continue }
                    let raw = Data(buf[0..<n])
                    guard let obj = try? JSONSerialization.jsonObject(with: raw) as? [String: Any],
                          (obj["magic"] as? String) == "OPST",
                          (obj["version"] as? Int) == 1,
                          let source = obj["source"] as? String,
                          (source == "switch" || source == "harbor") else { continue }
                    let port = (obj["tcp_port"] as? Int) ?? Int(self.opstDefaultTcpPort)
                    let deviceId = (obj["device_id"] as? String) ?? "\(host):\(port)"
                    found[deviceId] = [
                        "source": source,
                        "deviceId": deviceId,
                        "deviceName": (obj["device_name"] as? String) ?? (source == "switch" ? "Nintendo Switch" : "Harbor"),
                        "titleName": (obj["title_name"] as? String) ?? "",
                        "host": host,
                        "tcpPort": port,
                        "width": (obj["width"] as? Int) ?? 1280,
                        "height": (obj["height"] as? Int) ?? 720,
                        "fps": (obj["fps"] as? Int) ?? 30,
                        "audioRate": (obj["audio_rate"] as? Int) ?? 48000,
                        "audioChannels": (obj["audio_channels"] as? Int) ?? 2,
                        "busy": (obj["busy"] as? Bool) ?? false,
                    ]
                }
            }
            call.resolve(["consoles": Array(found.values)])
        }
    }

    @objc func connect(_ call: CAPPluginCall) {
        let host = (call.getString("host") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let port = call.getInt("port") ?? Int(opstDefaultTcpPort)
        let pin = (call.getString("pin") ?? "").replacingOccurrences(of: "\\s+", with: "", options: .regularExpression)

        guard isAllowedLanHost(host) else {
            call.reject("Only local network addresses (LAN/Wi-Fi) are supported.")
            return
        }
        guard port >= 1024 && port <= 65535 else {
            call.reject("Invalid port number.")
            return
        }
        guard pin.count == 6, pin.allSatisfy({ $0.isNumber }) else {
            call.reject("Enter the 6-digit PIN shown on your Switch or Harbor.")
            return
        }

        queue.async {
            self.closeActive()
            let token = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()

            let srvFd = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP)
            guard srvFd >= 0 else { call.reject("Failed to create local bridge socket."); return }
            var one: Int32 = 1
            setsockopt(srvFd, SOL_SOCKET, SO_REUSEADDR, &one, socklen_t(MemoryLayout<Int32>.size))
            var bindAddr = sockaddr_in()
            bindAddr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
            bindAddr.sin_family = sa_family_t(AF_INET)
            bindAddr.sin_port = 0
            bindAddr.sin_addr.s_addr = inet_addr("127.0.0.1")
            let bound = withUnsafePointer(to: &bindAddr) { ptr in
                ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    bind(srvFd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
                }
            }
            guard bound == 0, listen(srvFd, 2) == 0 else {
                close(srvFd)
                call.reject("Failed to bind local bridge.")
                return
            }
            var boundAddr = sockaddr_in()
            var boundLen = socklen_t(MemoryLayout<sockaddr_in>.size)
            _ = withUnsafeMutablePointer(to: &boundAddr) { ptr in
                ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    getsockname(srvFd, $0, &boundLen)
                }
            }
            let wsPort = Int(UInt16(bigEndian: boundAddr.sin_port))

            let fd = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP)
            guard fd >= 0 else { close(srvFd); call.reject("Socket error."); return }
            setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, socklen_t(MemoryLayout<Int32>.size))
            var tv = timeval(tv_sec: 6, tv_usec: 0)
            setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size))

            var remote = sockaddr_in()
            remote.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
            remote.sin_family = sa_family_t(AF_INET)
            remote.sin_port = UInt16(port).bigEndian
            if inet_pton(AF_INET, host, &remote.sin_addr) != 1 {
                close(fd); close(srvFd)
                call.reject("Invalid IPv4 address.")
                return
            }
            let connected = withUnsafePointer(to: &remote) { ptr in
                ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                    Darwin.connect(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size))
                }
            }
            guard connected == 0 else {
                close(fd); close(srvFd)
                call.reject("Could not reach console at \(host):\(port).")
                return
            }

            guard let chHdr = self.readExact(fd: fd, count: self.opstHeaderSize) else {
                close(fd); close(srvFd); call.reject("Connection closed during pairing."); return
            }
            let chKind = chHdr[4]
            let chLen = chHdr.subdata(in: 8..<12).withUnsafeBytes { Int($0.load(as: UInt32.self).littleEndian) }
            guard chKind == 4, chLen == 16, let nonce = self.readExact(fd: fd, count: 16) else {
                close(fd); close(srvFd); call.reject("Invalid challenge from console."); return
            }
            let digest = self.hmacSha256(pin: pin, nonce: nonce)
            guard self.writeAll(fd: fd, data: self.encodeOpstPacket(kind: 5, flags: 0, timestampUs: 0, payload: digest)),
                  let wHdr = self.readExact(fd: fd, count: self.opstHeaderSize) else {
                close(fd); close(srvFd); call.reject("Handshake failed."); return
            }
            let wKind = wHdr[4]
            let wLen = wHdr.subdata(in: 8..<12).withUnsafeBytes { Int($0.load(as: UInt32.self).littleEndian) }
            let wBody = wLen > 0 && wLen <= self.opstMaxPayload ? (self.readExact(fd: fd, count: wLen) ?? Data()) : Data()
            if wKind == 7 {
                close(fd); close(srvFd)
                let code = String(data: wBody, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                let msg = code == "invalid_pin" ? "Incorrect 6-digit PIN." : (code == "busy" ? "Console is already streaming to another app." : "Console rejected connection.")
                call.reject(msg)
                return
            }
            guard wKind == 6, let wObj = try? JSONSerialization.jsonObject(with: wBody) as? [String: Any] else {
                close(fd); close(srvFd); call.reject("Invalid welcome payload."); return
            }

            var noTimeout = timeval(tv_sec: 0, tv_usec: 0)
            setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &noTimeout, socklen_t(MemoryLayout<timeval>.size))

            self.lock.lock()
            self.active = true
            self.tcpFd = fd
            self.wsServerFd = srvFd
            self.pendingFrames.removeAll()
            self.lock.unlock()

            DispatchQueue.global(qos: .userInitiated).async { self.acceptWsLoop(srvFd: srvFd, token: token, tcpFd: fd) }
            DispatchQueue.global(qos: .userInitiated).async { self.pumpTcpLoop(fd: fd) }

            let src = (wObj["source"] as? String) == "switch" ? "switch" : "harbor"
            call.resolve([
                "wsUrl": "ws://127.0.0.1:\(wsPort)/stream?token=\(token)",
                "host": host,
                "port": port,
                "welcome": [
                    "source": src,
                    "deviceName": (wObj["device_name"] as? String) ?? (src == "switch" ? "Nintendo Switch" : "Harbor"),
                    "width": (wObj["width"] as? Int) ?? 1280,
                    "height": (wObj["height"] as? Int) ?? 720,
                    "fps": (wObj["fps"] as? Int) ?? 30,
                    "audioRate": (wObj["audio_rate"] as? Int) ?? 48000,
                    "audioChannels": (wObj["audio_channels"] as? Int) ?? 2,
                ],
            ])
        }
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        closeActive()
        call.resolve()
    }

    private func acceptWsLoop(srvFd: Int32, token: String, tcpFd: Int32) {
        while true {
            let client = accept(srvFd, nil, nil)
            if client < 0 { break }
            var buf = [UInt8](repeating: 0, count: 4096)
            let n = recv(client, &buf, buf.count, 0)
            guard n > 0, let req = String(bytes: buf[0..<n], encoding: .utf8) else { close(client); continue }
            var key: String?
            for line in req.split(separator: "\r\n") {
                if line.lowercased().hasPrefix("sec-websocket-key:") {
                    key = line.split(separator: ":", maxSplits: 1).last?.trimmingCharacters(in: .whitespaces)
                }
            }
            guard req.contains("/stream?token=\(token)"), let wsKey = key else {
                _ = writeAll(fd: client, data: Data("HTTP/1.1 403 Forbidden\r\n\r\n".utf8))
                close(client)
                continue
            }
            let acceptKey = sha1Base64(wsKey + wsGuid)
            let resp = "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: \(acceptKey)\r\n\r\n"
            _ = writeAll(fd: client, data: Data(resp.utf8))
            lock.lock()
            if wsClientFd >= 0 { close(wsClientFd) }
            wsClientFd = client
            for f in pendingFrames { _ = writeAll(fd: client, data: buildWsFrame(opcode: 0x2, payload: f)) }
            pendingFrames.removeAll()
            lock.unlock()
            _ = writeAll(fd: tcpFd, data: encodeOpstPacket(kind: 8, flags: 0, timestampUs: 0, payload: Data()))
        }
    }

    private func pumpTcpLoop(fd: Int32) {
        while true {
            guard let hdr = readExact(fd: fd, count: opstHeaderSize) else { break }
            let magic = hdr.subdata(in: 0..<4).withUnsafeBytes { $0.load(as: UInt32.self).littleEndian }
            guard magic == opstMagic else { break }
            let kind = hdr[4]
            let len = hdr.subdata(in: 8..<12).withUnsafeBytes { Int($0.load(as: UInt32.self).littleEndian) }
            guard len <= opstMaxPayload else { break }
            let payload = len > 0 ? (readExact(fd: fd, count: len) ?? Data()) : Data()
            if payload.count != len { break }
            if kind != 1 && kind != 2 { continue }
            var full = Data(capacity: opstHeaderSize + len)
            full.append(hdr)
            full.append(payload)
            lock.lock()
            let client = wsClientFd
            if client >= 0 {
                _ = writeAll(fd: client, data: buildWsFrame(opcode: 0x2, payload: full))
            } else if pendingFrames.count < 30 {
                pendingFrames.append(full)
            }
            lock.unlock()
        }
        closeActive()
    }

    private func closeActive() {
        lock.lock()
        active = false
        pendingFrames.removeAll()
        if wsClientFd >= 0 { close(wsClientFd); wsClientFd = -1 }
        if tcpFd >= 0 { close(tcpFd); tcpFd = -1 }
        if wsServerFd >= 0 { close(wsServerFd); wsServerFd = -1 }
        lock.unlock()
    }
}
