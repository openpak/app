import 'dart:io';
import 'package:dbus/dbus.dart';
import 'package:community/shared/voice_host.dart';
import 'package:community/talk_shortcut.dart';
import 'fake_portal.dart';
import 'package:community/shared/voice_devices.dart';
import 'dart:convert';
import 'package:flutter/widgets.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/voice.dart';

Future<void> main() async {
  // Only run under the lab wrapper. Never fall back to workstation audio.
  if (Platform.environment['VOICE_LOOPBACK'] != 'isolated' ||
      Directory('/dev/snd').existsSync()) {
    exit(2);
  }
  WidgetsFlutterBinding.ensureInitialized();
  try {
    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    final sockets = <String, WebSocket>{};
    var earlyCandidate = false;
    String? heldAnswer;
    server.listen((req) async {
      final ws = await WebSocketTransformer.upgrade(
        req,
        protocolSelector: (offers) => 'openpak-voice',
      );
      final id = sockets.isEmpty ? 'a' : 'b';
      ws.listen((data) {
        final msg = jsonDecode(data);
        if (msg['type'] == 'signal') {
          final frame = jsonEncode({
            'type': 'signal',
            'from': id,
            'data': msg['data'],
          });
          final target = sockets[msg['to']]!;
          // Deliver the first ICE candidate to the offerer before the answer.
          // Its peer connection exists but has no remote description yet.
          if (id == 'a' && !earlyCandidate) {
            if (msg['data']['candidate'] != null) {
              earlyCandidate = true;
              target.add(frame);
              if (heldAnswer != null) target.add(heldAnswer!);
            } else {
              heldAnswer = frame;
            }
            return;
          }
          target.add(frame);
        }
      });
      for (final s in sockets.values) {
        s.add(
          jsonEncode({
            'type': 'join',
            'peer': {'id': id, 'name': id},
          }),
        );
      }
      ws.add(
        jsonEncode({
          'type': 'welcome',
          'self': id,
          'name': id,
          'room': {'code': 'ABCDEF'},
          'peers': [
            for (final k in sockets.keys) {'id': k, 'name': k},
          ],
          'ice_servers': [],
        }),
      );
      sockets[id] = ws;
    });
    final api = OpenPakApi(
      baseUrl: 'http://127.0.0.1:${server.port}',
      token: 'test',
    );
    final a = VoiceSession(api, 'ABCDEF'), b = VoiceSession(api, 'ABCDEF');
    final devices = VoiceDevices();
    final list = await devices.list();
    for (final d in list.where(
      (d) => d.label == 'Primary' || d.label == 'Speakers',
    )) {
      await devices.select(d, live: false);
    }
    final check = LocalMicCheck(devices);
    await check.start();
    double peak = 0;
    for (int i = 0; i < 20; i++) {
      await Future.delayed(const Duration(milliseconds: 150));
      final value = await check.level();
      if (value != null && value > peak) peak = value;
    }
    await check.stop();
    stdout.writeln("MIC CHECK $peak");
    if (peak <= 0.01 || sockets.isNotEmpty) exit(7);
    a.devices = devices;
    await a.start();
    stdout.writeln('A started ${a.failure}');
    final host = DBusClient.session();
    final portal = FakePortal();
    await host.registerObject(portal);
    await host.registerObject(Session(portal.session));
    await host.requestName(PortalShortcut.service);
    final calls = VoiceController(shortcutFactory: desktopShortcut);
    await calls.join(b);
    stdout.writeln('B started ${b.failure}');
    for (var i = 0; i < 100; i++) {
      if (a.roster.peers['b']?.linked == true &&
          b.roster.peers['a']?.linked == true) {
        break;
      }
      await Future.delayed(const Duration(milliseconds: 100));
    }
    stdout.writeln(
      'linked ${a.roster.peers['b']?.linked} ${b.roster.peers['a']?.linked}',
    );
    if (!earlyCandidate ||
        a.roster.peers['b']?.linked != true ||
        b.roster.peers['a']?.linked != true) {
      exit(4);
    }
    b.toggleMute();
    Future<void> switchTo(String label) =>
        devices.select(list.firstWhere((d) => d.label == label), live: true);
    for (final step in [
      'heard',
      'silent',
      'restored',
      'deafened',
      'undeafened',
      'quiet',
      'normal',
      'headset',
      'speakers',
      'spare',
      'primary',
      'reverse',
      'micOff',
      'reverseAgain',
      'waiting',
      'held',
      'released',
      'quit',
    ]) {
      if (step == 'silent') {
        final quality = await b.audioQuality('a');
        stdout.writeln(
          'Audio received ${quality?.received} jitter ${quality?.jitterMs} ms RTT ${quality?.roundTripMs} ms loss ${quality?.lossPercent}%',
        );
        if ((quality?.received ?? 0) <= 0 ||
            quality?.jitterMs == null ||
            quality?.lossPercent == null) {
          exit(6);
        }
        b.adjustPeer('a', silence: true);
      }
      if (step == 'restored') b.adjustPeer('a', silence: false);
      if (step == 'deafened') b.toggleDeafen();
      if (step == 'undeafened') b.toggleDeafen();
      if (step == 'quiet') b.adjustPeer('a', level: 0.1);
      if (step == 'normal') b.adjustPeer('a', level: 1);
      if (step == 'headset') await switchTo('Headset');
      if (step == 'speakers') await switchTo('Speakers');
      if (step == 'spare') await switchTo('Spare');
      if (step == 'primary') await switchTo('Primary');
      if (step == 'reverse') {
        a.toggleMute();
        b.toggleMute();
      }
      if (step == 'micOff' || step == 'reverseAgain') b.toggleMute();
      if (step == 'waiting') {
        calls.selectTalkKey('F6');
        await calls.toggleGlobalTalk();
        if (!calls.globalTalk || calls.trigger != 'F9') exit(5);
        calls.didChangeAppLifecycleState(AppLifecycleState.inactive);
      }
      if (step == 'held') await portal.edge('Activated');
      if (step == 'released') await portal.edge('Deactivated');
      if (step == 'quit') {
        await a.leave();
        await calls.leave();
        await host.close();
      }
      stdout.writeln('STEP $step ${DateTime.now().millisecondsSinceEpoch}');
      await Future.delayed(const Duration(seconds: 3));
    }
    exit(0);
  } catch (e, st) {
    stdout.writeln('$e $st');
    exit(1);
  }
}
