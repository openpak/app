import 'dart:async';
import 'dart:io';
import 'package:flutter/widgets.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:community/shared/call_video.dart';

Future<void> waitFor(bool Function() check, String message) async {
  for (var i = 0; i < 120; i++) {
    if (check()) return;
    await Future.delayed(const Duration(milliseconds: 100));
  }
  throw StateError(message);
}

Future<void> main() async {
  if (Platform.environment['VOICE_LOOPBACK'] != 'isolated' ||
      Directory('/dev/snd').existsSync()) {
    exit(2);
  }
  WidgetsFlutterBinding.ensureInitialized();
  try {
    final source = await createPeerConnection({
      'iceServers': [],
      'sdpSemantics': 'unified-plan',
    });
    MediaStream? feed;
    source.onTrack = (event) {
      feed = event.streams.first;
    };
    final offer = await File('offer.sdp').readAsString();
    await source.setRemoteDescription(RTCSessionDescription(offer, 'offer'));
    await source.setLocalDescription(await source.createAnswer());
    await Future.delayed(const Duration(seconds: 1));
    final answer = await source.getLocalDescription();
    await File('answer.sdp').writeAsString(answer!.sdp!);
    await waitFor(() => feed != null, 'synthetic source');
    final srcRenderer = RTCVideoRenderer();
    await srcRenderer.initialize();
    bool synthetic = false;
    srcRenderer.onFirstFrameRendered = () {
      synthetic = true;
    };
    await showCameraStream(srcRenderer, feed!);
    await waitFor(() => synthetic, 'input frames');
    stdout.writeln('SOURCE RENDERED');
    late CallVideo a, b;
    a = CallVideo(
      peers: () => ['b'],
      ice: () => [],
      changed: () {},
      capture: () async => feed!,
      signal: (id, data) {
        stdout.writeln('to b ${data['op']}');
        scheduleMicrotask(() => b.receive('a', data));
      },
    );
    b = CallVideo(
      peers: () => ['a'],
      ice: () => [],
      changed: () {},
      signal: (id, data) {
        stdout.writeln('to a ${data['op']}');
        scheduleMicrotask(() => a.receive('b', data));
      },
    );
    if (Platform.environment['SHARE_PREVIEW'] == 'yes') {
      if (!await a.preview(() async => feed!)) throw StateError('preview');
      a.announce('b');
      await Future<void>.delayed(const Duration(milliseconds: 200));
      if (b.available('a') || a.publishing || a.viewers != 0) {
        throw StateError('preview leaked');
      }
      if (!a.publishPreview(feed!)) throw StateError('publish');
    } else if (!await a.start()) {
      throw StateError('start');
    }
    await waitFor(() => b.available('a'), 'broadcast');
    if (a.viewers != 0 || b.remote('a') != null) throw StateError('autoplay');
    b.watch('a');
    await waitFor(() => b.remote('a') != null, 'remote video');
    final renderer = RTCVideoRenderer();
    await renderer.initialize();
    bool rendered = false;
    renderer.onFirstFrameRendered = () {
      rendered = true;
    };
    await showCameraStream(renderer, b.remote('a')!);
    await waitFor(() => rendered, 'received frames');
    await Future.delayed(const Duration(milliseconds: 300));
    stdout.writeln(
      'VIDEO RENDERED ${renderer.videoWidth}x${renderer.videoHeight}',
    );
    if (renderer.videoWidth != 640 || renderer.videoHeight != 480) {
      throw StateError('wrong size');
    }
    await renderer.dispose();
    // Expanding and returning recreate the renderer on the same subscription.
    for (final mode in ['expanded', 'inline']) {
      final next = RTCVideoRenderer();
      await next.initialize();
      bool frame = false;
      next.onFirstFrameRendered = () => frame = true;
      await showCameraStream(next, b.remote('a')!);
      await waitFor(() => frame, mode);
      if (a.viewers != 1) throw StateError('duplicate subscription');
      await next.dispose();
    }
    await srcRenderer.dispose();
    a.stop();
    await waitFor(
      () => !b.watching('a') && !b.available('a') && b.remote('a') == null,
      'stop',
    );
    stdout.writeln('STOPPED');
    await Future.delayed(const Duration(seconds: 1));
    a.dispose();
    b.dispose();
    await source.close();
    exit(0);
  } catch (e, st) {
    stdout.writeln('$e $st');
    exit(1);
  }
}
