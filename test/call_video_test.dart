import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:openpak/call_video.dart';

class _Track extends Fake implements MediaStreamTrack {
  @override
  bool enabled = true;
  @override
  StreamTrackCallback? onEnded;
  bool stopped = false;
  @override
  Future<void> stop() async {
    stopped = true;
  }
}

class _Stream extends Fake implements MediaStream {
  final track = _Track();
  bool disposed = false;
  @override
  List<MediaStreamTrack> getVideoTracks() => [track];
  @override
  List<MediaStreamTrack> getAudioTracks() => [];
  @override
  List<MediaStreamTrack> getTracks() => [track];
  @override
  Future<void> dispose() async {
    disposed = true;
  }
}

void main() {
  final sent = <Map>[];
  CallVideo make(Future<MediaStream> Function() capture) => CallVideo(
    peers: () => ['viewer'],
    ice: () => [],
    changed: () {},
    capture: capture,
    signal: (id, data) => sent.add(data),
  );
  setUp(sent.clear);
  test('Desktop camera targets one device and never captures sound', () {
    final config = CallVideo.cameraConstraints('usb');
    expect(config['audio'], false);
    expect(config['video']['deviceId'], 'usb');
    expect(config['video']['optional'], [
      {'sourceId': 'usb'},
    ]);
    expect(config['video'].containsKey('facingMode'), false);
  });
  test('Rear camera stays live without renegotiation and flips back', () async {
    final stream = _Stream();
    final video = make(() async => stream);
    await video.start();
    expect(
      await video.flip(
        switchLens: (track) async {
          expect(track, same(stream.track));
          return false;
        },
      ),
      true,
    );
    expect(video.frontFacing, false);
    expect(await video.flip(switchLens: (_) async => true), true);
    expect(video.frontFacing, true);
    expect(sent.single['op'], 'live');
    expect(
      await video.flip(switchLens: (_) async => throw StateError('failed')),
      false,
    );
    expect(sent.last['op'], 'off');
    expect(stream.track.stopped, true);
  });
  test('Backgrounding cancels a flip without changing the next call', () async {
    final video = make(() async => _Stream());
    await video.start();
    final result = Completer<bool>();
    final first = video.flip(switchLens: (_) => result.future);
    expect(await video.flip(), false);
    video.suspend();
    await video.start();
    result.complete(false);
    expect(await first, false);
    expect(video.frontFacing, true);
    expect(video.publishing, true);
    video.stop();
  });
  test(
    'Preview remains private until confirmed, even for new arrivals',
    () async {
      final stream = _Stream();
      final video = make(() async => throw StateError('camera'));
      expect(await video.preview(() async => stream), isTrue);
      video.announce('viewer');
      video.receive('viewer', {'op': 'watch', 'key': 'a' * 24});
      expect(video.viewers, 0);
      expect(video.publishPreview(_Stream()), isFalse);
      expect(sent, isEmpty);
      video.stop();
      expect(stream.track.stopped, isTrue);
      expect(video.publishPreview(stream), isFalse);
      expect(sent, isEmpty);
      final next = _Stream();
      expect(await video.preview(() async => next), isTrue);
      expect(video.publishPreview(stream), isFalse);
      expect(video.publishPreview(next), isTrue);
      expect(sent.single['op'], 'live');
      video.suspend();
      expect(sent.last['op'], 'off');
      expect(next.track.stopped, isTrue);
      video.dispose();
    },
  );
  test(
    'Late permission after suspension or logout immediately releases capture',
    () async {
      for (final close in [true, false]) {
        final pending = Completer<MediaStream>();
        final s = _Stream();
        final video = make(() => pending.future);
        final start = video.start();
        expect(video.starting, isTrue);
        if (close) {
          video.dispose();
        } else {
          video.suspend();
        }
        pending.complete(s);
        expect(await start, isFalse);
        expect(s.disposed, isTrue);
        expect(s.track.stopped, isTrue);
        expect(s.track.enabled, isFalse);
        expect(video.active, isFalse);
        expect(sent, isEmpty);
        video.dispose();
      }
    },
  );
  test('Denied capture stays off and can be retried', () async {
    var attempts = 0;
    final stream = _Stream();
    final video = make(() async {
      if (attempts++ == 0) throw StateError('permission');
      return stream;
    });
    expect(await video.start(), isFalse);
    expect(video.active, isFalse);
    expect(sent, isEmpty);
    expect(await video.start(), isTrue);
    expect(video.viewers, 0);
    expect(sent.single['op'], 'live');
    video.announce('later');
    expect(sent.last['source'], sent.first['source']);
    stream.track.onEnded!();
    expect(sent.last['op'], 'off');
    expect(video.active, isFalse);
    video.dispose();
  });
  test(
    'Only current members with a current broadcast can request video',
    () async {
      final video = make(() async => _Stream());
      await video.start();
      final old = sent.last['source'];
      video.stop();
      await video.start();
      final current = sent.last['source'];
      final request = {'op': 'watch', 'source': old, 'key': 'a' * 24};
      video.receive('viewer', request);
      video.receive('other', {...request, 'source': current});
      expect(video.viewers, 0);
      video.receive('viewer', {...request, 'source': current});
      expect(video.viewers, 1);
      video.stop();
      expect(video.viewers, 0);
      expect(video.active, isFalse);
      video.dispose();
    },
  );
  test(
    'Watch requires explicit choice. Stale frames cannot end or restart a new watch',
    () {
      final video = make(() async => _Stream());
      final live = {'op': 'live', 'source': 'a' * 24};
      video.receive('viewer', live);
      expect(video.available('viewer'), isTrue);
      expect(video.watching('viewer'), isFalse);
      expect(sent, isEmpty);
      video.watch('viewer');
      final key = sent.last['key'];
      video.unwatch('viewer');
      expect(sent.last['op'], 'cancel');
      video.watch('viewer');
      video.receive('viewer', {'op': 'ended', 'key': key});
      expect(video.watching('viewer'), isTrue);
      video.receive('viewer', {'op': 'off', 'source': 'b' * 24});
      expect(video.watching('viewer'), isTrue);
      video.forget('viewer');
      expect(video.watching('viewer'), isFalse);
      expect(video.available('viewer'), isFalse);
      video.dispose();
    },
  );
}
