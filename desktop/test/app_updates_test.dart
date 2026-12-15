import 'dart:io';
import 'package:community/app_updates.dart';
import 'package:community/preferences.dart';
import 'package:community/shared/api.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class FakeUpdates extends PilotUpdater {
  bool enabled = true, failed = false, checking = false, offline = false;
  int? pending;
  int checks = 0, restarts = 0;
  @override
  Future<UpdateState> inspect() async {
    if (offline) throw StateError('unavailable');
    return (
      build: (active: 68, pending: pending),
      automatic: enabled,
      checking: checking,
      failed: failed,
      lastCheck: 'Today',
    );
  }

  @override
  Future<void> check() async {
    checks++;
    checking = true;
  }

  @override
  Future<void> schedule(bool on) async {
    enabled = on;
  }

  @override
  Future<void> restart() async {
    restarts++;
  }
}

void main() {
  test(
    'Reads staged and rolled-back versions without trusting the high water mark',
    () {
      expect(PilotUpdater.parse('{"active":68,"floor":72,"pending":72}'), (
        active: 68,
        pending: 72,
      ));
      expect(
        PilotUpdater.parse('{"active":0,"floor":72,"previous":72}').pending,
        isNull,
      );
      expect(
        () => PilotUpdater.parse('{"active":68,"pending":67}'),
        throwsFormatException,
      );
    },
  );

  if (Platform.isLinux && Platform.environment['OPENPAK_CHECK_PILOT'] == '1') {
    test(
      'Installed pilot service checks for updates without activating the staged build',
      () async {
        const updater = PilotUpdater();
        final before = await updater.inspect();
        await updater.check();
        var after = await updater.inspect();
        for (int i = 0; i < 90 && after.checking; i++) {
          await Future<void>.delayed(const Duration(seconds: 1));
          after = await updater.inspect();
        }
        expect(after.checking, false);
        expect(after.failed, false);
        expect(after.lastCheck, isNotEmpty);
        expect(after.build.active, before.build.active);
        expect(after.automatic, before.automatic);
      },
      timeout: const Timeout(Duration(minutes: 2)),
    );
  }
  if (Platform.isLinux) {
    test(
      'Detached restart waits for exit and handles spaces in paths',
      () async {
        final dir = await Directory.systemTemp.createTemp('community restart ');
        addTearDown(() => dir.delete(recursive: true));
        final launcher = File('${dir.path}/test launcher');
        final output = File('${launcher.path}.result');
        await launcher.writeAsString(
          '#!/bin/sh\nprintf "%s" "\$1" > "\$0.result"\n',
        );
        await Process.run('chmod', ['700', launcher.path]);
        final child = await Process.start('/usr/bin/sleep', ['12']);
        addTearDown(() => child.kill());
        await PilotUpdater.relaunchAfter(child.pid, launcher.path);
        await Future<void>.delayed(const Duration(milliseconds: 200));
        expect(output.existsSync(), false);
        child.kill();
        await child.exitCode;
        for (int i = 0; i < 60 && !output.existsSync(); i++) {
          await Future<void>.delayed(const Duration(milliseconds: 100));
        }
        expect(await output.readAsString(), 'launch');
      },
    );
  }

  testWidgets('Compact preferences use a single header for navigation', (
    t,
  ) async {
    t.view.physicalSize = const Size(380, 420);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    final audience = ValueNotifier<String?>(null);
    addTearDown(audience.dispose);
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Preferences(
            api: OpenPakApi(baseUrl: 'https://test.invalid'),
            user: Account(id: 'test', displayName: 'Player'),
            saved: (_) {},
            start: 5,
            silenced: false,
            setSilenced: (_) {},
            dnd: false,
            audience: audience,
            changeAudience: (_) {},
            updates: const Text('Installed version'),
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
    expect(find.text('App updates'), findsOneWidget);
    expect(find.text('Installed version'), findsOneWidget);
    expect(
      t.getCenter(find.text('App updates')).dy,
      t.getCenter(find.byTooltip('Close preferences')).dy,
    );
    await t.tap(find.text('App updates'));
    await t.pumpAndSettle();
    await t.tap(find.text('Notifications').last);
    await t.pumpAndSettle();
    expect(find.text('Desktop alerts'), findsOneWidget);
  });

  late FakeUpdates updater;
  late bool inCall;
  late int quits;
  late List<BuildState> seen;
  setUp(() {
    updater = FakeUpdates();
    inCall = false;
    quits = 0;
    seen = [];
  });
  Future<void> open(WidgetTester t) async {
    t.view.physicalSize = const Size(340, 460);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: UpdatePanel(
            updater: updater,
            inCall: () => inCall,
            quit: () async {
              quits++;
            },
            onBuild: seen.add,
          ),
        ),
      ),
    );
    await t.pump();
  }

  Future<void> tap(WidgetTester t, String label) async {
    await t.ensureVisible(find.text(label));
    await t.pump();
    await t.tap(find.text(label));
    await t.pump();
  }

  testWidgets(
    'Checking, disabling checks and confirmed restart on a narrow panel',
    (t) async {
      await open(t);
      expect(find.textContaining('Installed build 68'), findsOneWidget);
      await tap(t, 'Automatic updates');
      expect(updater.enabled, false);
      await tap(t, 'Check now');
      expect(find.text('Checking for updates…'), findsOneWidget);
      await tap(t, 'Check now');
      expect(updater.checks, 1);
      updater.checking = false;
      updater.pending = 69;
      await t.pump(const Duration(seconds: 3));
      await t.pump();
      expect(seen.last.pending, 69);
      expect(find.text('Build 69 ready'), findsOneWidget);
      await tap(t, 'Restart to update');
      await t.pumpAndSettle();
      await tap(t, 'Later');
      await t.pumpAndSettle();
      expect(updater.restarts, 0);
      await tap(t, 'Restart to update');
      await t.pumpAndSettle();
      await tap(t, 'Restart now');
      await t.pumpAndSettle();
      expect(updater.restarts, 1);
      expect(quits, 1);
      await t.pumpWidget(const SizedBox());
    },
  );
  testWidgets(
    'Call blocks restart including a call begun during confirmation',
    (t) async {
      updater.pending = 69;
      await open(t);
      await tap(t, 'Restart to update');
      await t.pumpAndSettle();
      inCall = true;
      await tap(t, 'Restart now');
      await t.pumpAndSettle();
      expect(updater.restarts, 0);
      await open(t);
      expect(find.textContaining('Leave the call'), findsOneWidget);
      await tap(t, 'Restart to update');
      expect(find.text('Restart now'), findsNothing);
      expect(quits, 0);
      await t.pumpWidget(const SizedBox());
    },
  );
  testWidgets('Unavailable updater and failed downloads are recoverable', (
    t,
  ) async {
    updater.offline = true;
    await open(t);
    updater.offline = false;
    updater.failed = true;
    await tap(t, 'Retry');
    expect(find.text('Update check failed'), findsOneWidget);
    expect(find.text('Restart to update'), findsNothing);
    await t.pumpWidget(const SizedBox());
  });
}
