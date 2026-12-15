import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:openpak/voice_devices.dart';

void main() {
  final mic = MediaDeviceInfo(
    kind: 'audioinput',
    label: 'USB microphone',
    deviceId: 'usb',
  );
  final phones = MediaDeviceInfo(
    kind: 'audiooutput',
    label: 'Headphones',
    deviceId: 'usb',
  );
  final other = MediaDeviceInfo(
    kind: 'audiooutput',
    label: 'Speakerphone',
    deviceId: 'other',
  );
  test(
    'Pre-join selection checks both devices and rejects stale IDs',
    () async {
      final available = [
        mic,
        mic,
        phones,
        MediaDeviceInfo(
          kind: 'videoinput',
          label: 'Camera',
          deviceId: 'camera',
        ),
      ];
      final applied = <AudioChoice>[];
      final devices = VoiceDevices(
        enumerate: () async => available,
        route: (choice) async => applied.add(choice),
      );
      final list = await devices.list();
      expect(list, hasLength(2));
      for (final d in list) {
        await devices.select(d, live: false);
      }
      expect(applied, isEmpty);
      await devices.prepare();
      expect(applied, list);
      available.clear();
      await expectLater(devices.prepare(), throwsStateError);
      expect(applied, list);
    },
  );
  testWidgets('Switch outputs, reject failure, and refresh after unplugging', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 420);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final available = [mic, phones, other];
    final devices = VoiceDevices(
      enumerate: () async => available,
      route: (choice) async {
        if (choice.id == 'other') {
          throw StateError('failed');
        }
      },
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () => showDialog<void>(
                context: context,
                builder: (_) =>
                    VoiceDevicePicker(devices: devices, live: () => true),
              ),
              child: const Text('Choose'),
            ),
          ),
        ),
      ),
    );
    Future<void> tap(String text) async {
      await tester.ensureVisible(find.text(text));
      await tester.pumpAndSettle();
      await tester.tap(find.text(text));
      await tester.pumpAndSettle();
    }

    await tap('Choose');
    await tap('Headphones');
    await tap('Speakerphone');
    expect(devices.selected(false)?.label, 'Headphones');
    expect(find.textContaining('Could not select'), findsOneWidget);
    available.remove(phones);
    await tap('Refresh');
    expect(find.textContaining('Selected device unavailable'), findsOneWidget);
    await tap('Done');
    expect(find.text('Voice devices'), findsNothing);
  });
}
