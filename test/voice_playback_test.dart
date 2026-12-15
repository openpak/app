import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:openpak/api.dart';
import 'package:openpak/voice.dart';

class Track extends Fake implements MediaStreamTrack {
  Track(this.id, {this.kind = 'audio'});
  @override
  final String id;
  @override
  final String kind;
  @override
  bool enabled = true;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'Deafen preserves an explicit mute and tray close cancels mic restore',
    () {
      final s = VoiceSession(
        OpenPakApi(baseUrl: 'https://example.test'),
        'TEST',
      );
      s.toggleDeafen();
      expect(s.muted, isTrue);
      s.toggleDeafen();
      expect(s.muted, isFalse);
      s.toggleMute();
      s.toggleDeafen();
      s.toggleDeafen();
      expect(s.muted, isTrue);
      s.toggleMute();
      s.toggleDeafen();
      s.muteForTray();
      s.toggleDeafen();
      expect(s.muted, isTrue);
      s.dispose();
      s.toggleMute();
      expect(s.muted, isTrue);
    },
  );

  test(
    'Playback routes new and replaced receivers and keeps mute local',
    () async {
      const channel = MethodChannel('FlutterWebRTC.Method');
      final levels = <String, double>{};
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(channel, (call) async {
        if (call.method == 'setVolume') {
          levels[call.arguments['trackId']] = call.arguments['volume'];
        }
        return null;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      final mixer = VoicePlayback();
      final a = Track('a'),
          b = Track('b'),
          c = Track('c'),
          video = Track('v', kind: 'video');
      mixer.attach('first', a);
      mixer.attach('first', video);
      mixer.adjust('first', silence: true, level: 0.65);
      expect(a.enabled, isFalse);
      expect(video.enabled, isTrue);
      mixer.setDeafened(true);
      mixer.attach('second', b);
      expect(b.enabled, isFalse);
      mixer.detach('first', a);
      mixer.attach('first', c);
      mixer.setDeafened(false);
      expect(b.enabled, isTrue);
      expect(c.enabled, isFalse);
      mixer.adjust('first', silence: false);
      expect(c.enabled, isTrue);
      expect(a.enabled, isFalse);
      mixer.adjust('second', level: 0);
      expect(b.enabled, isFalse);
      mixer.adjust('second', level: 3);
      expect(b.enabled, isTrue);
      await Future<void>.delayed(Duration.zero);
      expect(levels, {'a': 0.65, 'c': 0.65, 'b': 2.0});
      mixer.forget('first');
      expect(mixer.volume('first'), 1);
      mixer.setDeafened(true);
      expect(c.enabled, isTrue);
      expect(b.enabled, isFalse);
    },
  );
}
