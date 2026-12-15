import 'dart:async';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

/// A missing track ID becomes the literal "0" on some desktop renderers.
Future<void> showCameraStream(RTCVideoRenderer renderer, MediaStream stream) =>
    renderer.setSrcObject(
      stream: stream,
      trackId: stream.getVideoTracks().first.id,
    );

typedef VideoSignal = void Function(String peer, Map<String, dynamic> data);

/// Video uses separate, viewer-requested links. No changes to the voice SDP
/// or microphone when a camera opens, stops, or fails to negotiate.
class CallVideo {
  CallVideo({
    required this.peers,
    required this.ice,
    required this.signal,
    required this.changed,
    this.capture = _camera,
  });

  final Iterable<String> Function() peers;
  final List<Map<String, dynamic>> Function() ice;
  final VideoSignal signal;
  final VoidCallback changed;
  final Future<MediaStream> Function() capture;

  static Future<MediaStream> _camera() => openCamera(null);

  static Future<MediaStream> openCamera(String? id) =>
      navigator.mediaDevices.getUserMedia(cameraConstraints(id));

  static Map<String, dynamic> cameraConstraints(String? id) => {
    'audio': false,
    'video': {
      if (id == null)
        'facingMode': 'user'
      else ...{
        'deviceId': id,
        'optional': [
          {'sourceId': id},
        ],
      },
      'width': {'ideal': 640},
      'height': {'ideal': 360},
      'frameRate': {'ideal': 15, 'max': 24},
    },
  };

  bool frontFacing = true;
  bool flipping = false;

  Future<bool> flip({
    Future<bool> Function(MediaStreamTrack) switchLens = Helper.switchCamera,
  }) async {
    final stream = local;
    if (stream == null || !publishing || flipping) return false;
    final epoch = _epoch;
    flipping = true;
    changed();
    try {
      // Both native platforms return the new facing direction, not success.
      final front = await switchLens(
        stream.getVideoTracks().first,
      ).timeout(const Duration(seconds: 8));
      if (_epoch != epoch) return false;
      frontFacing = front;
      return true;
    } catch (_) {
      if (_epoch == epoch) stop();
      return false;
    } finally {
      if (_epoch == epoch) {
        flipping = false;
        changed();
      }
    }
  }

  final _available = <String, String>{};
  final _sending = <String, _VideoLink>{};
  final _receiving = <String, _VideoLink>{};
  final _random = Random.secure();
  String _token() => List.generate(
    4,
    (_) => _random.nextInt(1 << 24).toRadixString(16).padLeft(6, '0'),
  ).join();
  String? _broadcast;
  MediaStream? local;
  bool _closed = false;
  bool starting = false;
  int _epoch = 0;
  bool get active => starting || local != null;
  bool available(String id) => _available.containsKey(id);
  bool watching(String id) => _receiving.containsKey(id);
  MediaStream? remote(String id) => _receiving[id]?.stream;
  int get viewers => _sending.length;
  final failed = <String>{};

  bool get publishing => _broadcast != null;

  Future<bool> start() => _start(capture, previewOnly: false);

  /// No signaling or incoming viewer requests while the preview is private.
  Future<bool> preview(Future<MediaStream> Function() source) =>
      _start(source, previewOnly: true);

  bool publishPreview(MediaStream stream) {
    if (_closed || publishing || !identical(local, stream)) return false;
    _broadcast = _token();
    for (final id in peers()) {
      announce(id);
    }
    changed();
    return true;
  }

  Future<bool> _start(
    Future<MediaStream> Function() open, {
    required bool previewOnly,
  }) async {
    if (_closed || active) return false;
    final epoch = ++_epoch;
    starting = true;
    changed();
    try {
      final stream = await open();
      if (_closed ||
          epoch != _epoch ||
          stream.getVideoTracks().isEmpty ||
          stream.getAudioTracks().isNotEmpty) {
        await _release(stream);
        return false;
      }
      local = stream;
      stream.getVideoTracks().first.onEnded = () {
        if (identical(local, stream)) stop();
      };
      return previewOnly || publishPreview(stream);
    } catch (_) {
      if (epoch == _epoch && local != null) stop();
      return false;
    } finally {
      if (!_closed && epoch == _epoch) {
        starting = false;
        changed();
      }
    }
  }

  void announce(String id) {
    if (_broadcast != null && !_closed) {
      signal(id, {'op': 'live', 'source': _broadcast});
    }
  }

  Future<void> _release(MediaStream stream) async {
    for (final t in stream.getTracks()) {
      try {
        t.onEnded = null;
        t.enabled = false;
      } catch (_) {}
      try {
        await t.stop();
      } catch (_) {}
    }
    try {
      await stream.dispose();
    } catch (_) {}
  }

  void stop() {
    ++_epoch;
    flipping = false;
    frontFacing = true;
    starting = false;
    final stream = local;
    final source = _broadcast;
    _broadcast = null;
    local = null;
    if (stream != null) unawaited(_release(stream));
    for (final link in _sending.values) {
      link.close();
    }
    _sending.clear();
    if (source != null && !_closed) {
      for (final id in peers()) {
        signal(id, {'op': 'off', 'source': source});
      }
    }
    if (!_closed) changed();
  }

  void watch(String id) {
    final source = _available[id];
    if (_closed || source == null || watching(id) || !peers().contains(id)) {
      return;
    }
    failed.remove(id);
    final link = _link(id, _token(), false);
    signal(id, {'op': 'watch', 'source': source, 'key': link.key});
    changed();
  }

  void unwatch(String id) {
    final link = _receiving.remove(id);
    if (link == null) return;
    link.close();
    if (!_closed) {
      signal(id, {'op': 'cancel', 'key': link.key});
      changed();
    }
  }

  void suspend() {
    if (active) stop();
    for (final id in _receiving.keys.toList()) {
      unwatch(id);
    }
  }

  void forget(String id) {
    _available.remove(id);
    failed.remove(id);
    _receiving.remove(id)?.close();
    _sending.remove(id)?.close();
  }

  void dispose() {
    if (_closed) return;
    _closed = true;
    stop();
    for (final link in _receiving.values) {
      link.close();
    }
    _receiving.clear();
    _available.clear();
    failed.clear();
  }

  _VideoLink _link(String id, String key, bool sending) {
    final links = sending ? _sending : _receiving;
    late final _VideoLink link;
    link = _VideoLink(
      key: key,
      ice: ice(),
      sending: sending,
      send: (data) =>
          signal(id, {'op': 'rtc', 'key': key, 'toViewer': sending, ...data}),
      changed: changed,
      fail: () {
        if (!identical(links[id], link)) return;
        links.remove(id);
        link.close();
        if (!sending) failed.add(id);
        signal(id, {'op': sending ? 'ended' : 'cancel', 'key': key});
        changed();
      },
    );
    links[id] = link;
    return link;
  }

  void receive(String id, Map data) {
    if (_closed || !peers().contains(id)) return;
    final source = data['source'];
    final key = data['key'];
    if (data['op'] == 'live' || data['op'] == 'off') {
      if (source is! String || source.length != 24) return;
      if (data['op'] == 'off' && _available[id] != source) return;
      if (data['op'] == 'live' && _available[id] == source) return;
      failed.remove(id);
      _receiving.remove(id)?.close();
      if (data['op'] == 'live') {
        _available[id] = source;
      } else {
        _available.remove(id);
      }
      changed();
      return;
    }
    if (key is! String || key.length != 24) return;
    switch (data['op']) {
      case 'watch':
        final stream = local;
        if (stream == null ||
            !publishing ||
            _broadcast != source ||
            _sending.containsKey(id)) {
          return;
        }
        _link(id, key, true).offer(stream);
        changed();
      case 'cancel':
        if (_sending[id]?.key != key) return;
        _sending.remove(id)?.close();
        changed();
      case 'ended':
        if (_receiving[id]?.key != key) return;
        _receiving.remove(id)?.close();
        failed.add(id);
        changed();
      case 'rtc':
        final link = data['toViewer'] == true ? _receiving[id] : _sending[id];
        if (link?.key == key) link!.receive(data);
    }
  }
}

class _VideoLink {
  _VideoLink({
    required this.key,
    required this.sending,
    required this.ice,
    required this.send,
    required this.fail,
    required this.changed,
  }) {
    _deadline = Timer(const Duration(seconds: 20), fail);
  }
  final String key;
  final bool sending;
  final List<Map<String, dynamic>> ice;
  final void Function(Map<String, dynamic>) send;
  final VoidCallback fail, changed;
  late final Timer _deadline;
  RTCPeerConnection? _pc;
  MediaStream? stream;
  bool _closed = false, _ready = false;
  Future<void> _queue = Future.value();
  final _pending = <RTCIceCandidate>[];

  Future<RTCPeerConnection> _open() async {
    final pc = await createPeerConnection({
      'iceServers': ice,
      'sdpSemantics': 'unified-plan',
    });
    if (_closed) {
      await pc.dispose();
      throw StateError('Video stopped');
    }
    _pc = pc;
    pc.onIceCandidate = (c) {
      if (!_closed && c.candidate != null) send({'candidate': c.toMap()});
    };
    pc.onTrack = (e) {
      if (_closed) return;
      if (sending || e.track.kind != 'video' || e.streams.isEmpty) {
        e.track.enabled = false;
        fail();
        return;
      }
      stream = e.streams.first;
      e.track.onEnded = () {
        if (!_closed) fail();
      };
      changed();
    };
    pc.onConnectionState = (state) {
      if (_closed) return;
      if (state == RTCPeerConnectionState.RTCPeerConnectionStateConnected) {
        _deadline.cancel();
      }
      if (state == RTCPeerConnectionState.RTCPeerConnectionStateFailed) fail();
    };
    return pc;
  }

  void _run(Future<void> Function() action) {
    _queue = _queue
        .then((_) async {
          if (!_closed) await action();
        })
        .catchError((Object _) {
          if (!_closed) fail();
        });
  }

  void offer(MediaStream local) => _run(() async {
    final pc = await _open();
    if (_closed) return;
    await pc.addTrack(local.getVideoTracks().first, local);
    final offer = await pc.createOffer({
      'offerToReceiveAudio': false,
      'offerToReceiveVideo': false,
    });
    await pc.setLocalDescription(offer);
    if (!_closed) send({'sdp': offer.toMap()});
  });

  void receive(Map message) => _run(() async {
    final sdp = message['sdp'];
    if (sdp is Map) {
      if (_ready || sdp['type'] != (sending ? 'answer' : 'offer')) return;
      final description = sdp['sdp'] as String;
      if (RegExp(r'^m=(?!video )', multiLine: true).hasMatch(description)) {
        throw const FormatException();
      }
      final pc = _pc ?? await _open();
      await pc.setRemoteDescription(
        RTCSessionDescription(description, sdp['type']),
      );
      _ready = true;
      for (final c in _pending) {
        await pc.addCandidate(c);
      }
      _pending.clear();
      if (!sending && !_closed) {
        final answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (!_closed) send({'sdp': answer.toMap()});
      }
    } else if (message['candidate'] is Map) {
      final c = message['candidate'];
      final candidate = RTCIceCandidate(
        c['candidate'],
        c['sdpMid'],
        c['sdpMLineIndex'],
      );
      if (_ready) {
        await _pc!.addCandidate(candidate);
      } else if (_pending.length < 128) {
        _pending.add(candidate);
      }
    }
  });

  void close() {
    if (_closed) return;
    _closed = true;
    _deadline.cancel();
    stream = null;
    final pc = _pc;
    _pc = null;
    if (pc != null) unawaited(_dispose(pc));
  }

  Future<void> _dispose(RTCPeerConnection pc) async {
    try {
      await pc.close();
    } catch (_) {}
    try {
      await pc.dispose();
    } catch (_) {}
  }
}
