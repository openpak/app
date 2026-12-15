import '../tool/voice_loopback/fake_portal.dart';
import 'dart:async';
import 'dart:io';
import 'package:dbus/dbus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:community/talk_shortcut.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/voice.dart';
import 'package:community/shared/voice_host.dart';

class Call extends VoiceSession {
  Call() : super(OpenPakApi(baseUrl: 'https://example.test'), 'TEST');
  @override
  Future<void> start() async {
    connected = true;
    notifyListeners();
  }

  @override
  Future<void> leave() async {}
}

void main() {
  testWidgets(
    'Unavailable shortcut falls back to local PTT without opening mic',
    (tester) async {
      final calls = VoiceController(
        talkKey: 'F7',
        shortcutFactory: () => throw StateError('unavailable'),
      );
      final call = Call();
      await calls.join(call);
      await calls.toggleGlobalTalk();
      expect(calls.shortcutFailed, isTrue);
      expect(calls.globalTalk, isFalse);
      expect(call.muted, isTrue);
      call.holdToTalk(true);
      expect(call.muted, isFalse);
      await calls.leave();
      calls.dispose();
    },
  );

  test(
    'Portal returns assigned trigger and scopes both edges to its session',
    () async {
      final server = DBusServer();
      final address = await server.listenAddress(
        DBusAddress.unix(
          abstract:
              'openpak_test_${pid}_${DateTime.now().microsecondsSinceEpoch}',
        ),
      );
      final host = DBusClient(address);
      final portal = FakePortal();
      final session = Session(portal.session);
      await host.registerObject(portal);
      await host.registerObject(session);
      await host.requestName(PortalShortcut.service);
      final shortcut = PortalShortcut(client: DBusClient(address));
      final events = <bool>[];
      final ended = Completer<void>();
      try {
        expect(
          await shortcut
              .bind('F6', (down) {
                events.add(down);
                if (!down) ended.complete();
              }, () => fail('disconnected'))
              .timeout(const Duration(seconds: 3)),
          'F9',
        );
        expect(portal.preferred, 'F6');
        await portal.edge('Activated', unrelated: true);
        await portal.edge('Activated');
        await portal.edge('Deactivated');
        await ended.future.timeout(const Duration(seconds: 2));
        expect(events, [true, false]);
      } finally {
        await shortcut.close();
        await host.close();
        await server.close();
      }
      expect(session.closed, isTrue);
    },
    skip: !Platform.isLinux,
  );

  testWidgets(
    'Background key needs fresh down, obeys mute, timeout, rebinding and leave',
    (tester) async {
      var key = true;
      final calls = VoiceController(
        talkKey: 'F7',
        shortcutFactory: () => FunctionKeyShortcut(testReader: () => key),
      );
      final call = Call();
      await calls.join(call);
      await calls.toggleGlobalTalk();
      expect(calls.globalTalk, isTrue);
      Future<void> press(bool down) async {
        key = down;
        await tester.pump(const Duration(milliseconds: 25));
      }

      await press(true);
      expect(call.muted, isTrue);
      await press(false);
      calls.didChangeAppLifecycleState(AppLifecycleState.inactive);
      await press(true);
      expect(call.muted, isFalse);
      await press(false);
      expect(call.muted, isTrue);
      await press(true);
      call.toggleMute();
      call.toggleMute();
      await press(true);
      expect(call.muted, isTrue);
      await press(false);
      await press(true);
      expect(call.muted, isFalse);
      await tester.pump(const Duration(seconds: 61));
      expect(call.muted, isTrue);
      await press(false);
      await press(true);
      calls.selectTalkKey('F9');
      expect(call.muted, isTrue);
      expect(calls.globalTalk, isFalse);
      await press(false);
      await calls.toggleGlobalTalk();
      await press(true);
      expect(call.muted, isFalse);
      await calls.leave();
      expect(calls.globalTalk, isFalse);
      expect(call.muted, isTrue);
      calls.dispose();
    },
  );
}
