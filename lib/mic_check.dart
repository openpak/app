part of 'voice_devices.dart';

abstract interface class MicCheck {
  Future<void> start();
  Future<double?> level();
  Future<void> stop();
}

// The two endpoints exist only inside this process. No signaling service,
// STUN/TURN server, remote address input or recording is involved.
class LocalMicCheck implements MicCheck {
  LocalMicCheck(this.devices);
  final VoiceDevices devices;
  MediaStream? stream;
  RTCPeerConnection? source, sink;
  bool stopped = false;
  Future<void>? starting, stopping;
  void check() {
    if (stopped) throw StateError('Test stopped');
  }

  @override
  Future<void> start() => starting ??= _start();

  Future<void> _start() async {
    check();
    final selected = devices.selected(true);
    if (selected != null && !(await devices.list()).contains(selected)) {
      throw StateError('Microphone unavailable');
    }
    check();
    final local = stream = await navigator.mediaDevices.getUserMedia({
      'audio': {
        'echoCancellation': true,
        'noiseSuppression': true,
        'autoGainControl': true,
      },
      'video': false,
    });
    check();
    if (selected != null) await devices.select(selected, live: true);
    check();
    final config = <String, dynamic>{
      'iceServers': [],
      'sdpSemantics': 'unified-plan',
    };
    final a = source = await createPeerConnection(config);
    check();
    final b = sink = await createPeerConnection(config);
    check();
    b.onTrack = (e) {
      e.track.enabled = false;
    };
    await a.addTrack(local.getAudioTracks().first, local);
    check();
    final offer = await a.createOffer();
    await b.setRemoteDescription(offer);
    final answer = await b.createAnswer();
    check();
    // Both endpoints have a remote description before receiving candidates.
    final pending = <RTCIceCandidate>[];
    bool ready = false;
    a.onIceCandidate = (c) {
      if (!stopped && c.candidate != null) {
        b.addCandidate(c).catchError((Object _) {});
      }
    };
    b.onIceCandidate = (c) {
      if (stopped || c.candidate == null) return;
      if (ready) {
        a.addCandidate(c).catchError((Object _) {});
      } else {
        pending.add(c);
      }
    };
    await a.setLocalDescription(offer);
    await b.setLocalDescription(answer);
    await a.setRemoteDescription(answer);
    check();
    ready = true;
    for (final c in pending) {
      await a.addCandidate(c);
    }
  }

  @override
  Future<double?> level() async {
    final pc = source;
    if (stopped || pc == null) return null;
    final reports = await pc.getStats().timeout(const Duration(seconds: 2));
    if (stopped) return null;
    for (final r in reports) {
      if (r.type == 'media-source' && r.values['kind'] == 'audio') {
        final value = r.values['audioLevel'];
        if (value is num && value.isFinite) return value.clamp(0, 1).toDouble();
      }
    }
    return null;
  }

  @override
  Future<void> stop() => stopping ??= _stop();
  Future<void> _stop() async {
    stopped = true;
    for (final track in stream?.getTracks() ?? const <MediaStreamTrack>[]) {
      track.enabled = false;
    }
    try {
      await starting;
    } catch (_) {}
    for (final track in stream?.getTracks() ?? const <MediaStreamTrack>[]) {
      try {
        await track.stop();
      } catch (_) {}
    }
    try {
      await stream?.dispose();
    } catch (_) {}
    for (final pc in [source, sink]) {
      try {
        await pc?.close();
      } catch (_) {}
      try {
        await pc?.dispose();
      } catch (_) {}
    }
  }
}
