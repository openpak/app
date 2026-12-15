import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:openpak/voice_devices.dart';
import 'package:openpak/voice_host.dart';
import 'package:openpak/voice.dart';
import 'package:openpak/api.dart';

class _Check implements MicCheck {
  int starts = 0, stops = 0;
  bool denied = false;
  @override
  Future<void> start() async {
    starts++;
    if (denied) throw StateError('permission');
  }

  @override
  Future<double?> level() async => 0.12;
  @override
  Future<void> stop() async {
    stops++;
  }
}

class _Call extends VoiceSession {
  _Call(this.mic)
    : super(OpenPakApi(baseUrl: 'https://test.invalid'), 'ABCDEF');
  final _Check mic;
  int stopsAtStart = 0;
  @override
  Future<void> start() async {
    stopsAtStart = mic.stops;
  }
}

void main() {
  testWidgets(
    'Only pressing test opens the mic; stop, deadline, background, denied and call join release it',
    (tester) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final mic = _Check();
      final calls = VoiceController();
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => showDialog<void>(
                  context: context,
                  builder: (_) => VoiceDevicePicker(
                    devices: calls.devices,
                    live: () => calls.session != null,
                    testOnly: true,
                    createCheck: (_) => mic,
                  ),
                ),
                child: const Text('Choose'),
              ),
            ),
          ),
        ),
      );
      Future<void> tap(String text) async {
        await tester.tap(find.text(text));
        await tester.pumpAndSettle();
      }

      await tap('Choose');
      expect(mic.starts, 0);
      await tap('Test microphone');
      expect(find.text('Input detected'), findsOneWidget);
      await tap('Stop test');
      expect(mic.stops, 1);
      await tap('Test microphone');
      await tester.pump(const Duration(seconds: 15));
      await tester.pumpAndSettle();
      expect(mic.stops, 2);
      await tap('Test microphone');
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      await tester.pumpAndSettle();
      expect(mic.stops, 3);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      mic.denied = true;
      await tap('Test microphone');
      expect(find.textContaining('Could not test'), findsOneWidget);
      expect(mic.stops, 4);
      mic.denied = false;
      await tap('Test microphone');
      await tap('Done');
      expect(mic.stops, 5);
      await tap('Choose');
      await tap('Test microphone');
      final session = _Call(mic);
      await calls.join(session);
      expect(session.stopsAtStart, 6);
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(find.text('Test microphone'), findsNothing);
      expect(mic.starts, 6);
      await tap('Done');
      await calls.leave();
      calls.dispose();
    },
  );
}
