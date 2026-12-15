import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:openpak/api.dart';
import 'package:openpak/voice.dart';
import 'package:openpak/screen_share.dart';
import 'localized.dart';

void main() {
  test('Only the selected video source is requested', () {
    final constraints = ScreenSource.constraints('42');
    expect(constraints['audio'], false);
    expect(constraints['video']['deviceId'], {'exact': '42'});
  });
  testWidgets('Cancel and denial keep sharing off and allow retry', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 420);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final s = VoiceSession(
      OpenPakApi(baseUrl: 'https://openpak.test', token: 't'),
      'TEST22',
    )..connected = true;
    addTearDown(s.dispose);
    var attempts = 0;
    await tester.pumpWidget(
      localizedApp(
        home: Scaffold(
          body: ScreenShareButton(
            session: s,
            sources: () async => [
              ScreenSource('Window', Icons.web_asset, () async {
                attempts++;
                throw StateError('denied');
              }),
            ],
          ),
        ),
      ),
    );
    for (final deny in [false, true]) {
      await tester.tap(find.byTooltip('Share screen'));
      await tester.pumpAndSettle();
      expect(attempts, 0);
      if (deny) {
        await tester.tap(find.text('Window'));
        await tester.pumpAndSettle();
        expect(attempts, 1);
        expect(find.textContaining('No preview'), findsOneWidget);
        expect(find.text('Refresh'), findsOneWidget);
      }
      expect(find.text('Start sharing'), findsNothing);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(s.screen.active, isFalse);
    }
  });
}
