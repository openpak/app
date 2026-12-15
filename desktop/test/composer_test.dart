import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:community/main.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/verse_feed.dart';

void main() {
  test('Clip uploads preserve binary data and Unicode captions', () async {
    final bytes = Uint8List.fromList([0, 255, 1, 128]);
    final command = <String, Object>{
      'action': 'reply',
      'post': '42',
      'game': 11,
      'body': '¡Hola! 🎮',
      'spoiler': true,
    };
    final api = OpenPakApi(
      baseUrl: 'https://test.invalid',
      client: MockClient((req) async {
        expect(req.headers['Content-Type'], 'video/mp4');
        expect(
          jsonDecode(
            utf8.decode(base64Url.decode(req.headers['X-OpenVerse-Post']!)),
          ),
          command,
        );
        expect(req.bodyBytes, bytes);
        return http.Response('{}', 200);
      }),
    );
    await api.verseClip(command, bytes);
  });

  for (final size in [const Size(941, 510), const Size(360, 640)]) {
    testWidgets('Public draft, spoiler preview and discard at $size', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final calls = <Map>[];
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          calls.add(jsonDecode(req.body));
          return http.Response(
            '{"writable":true,"rules":true,"posts":[]}',
            200,
          );
        }),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: desktopTheme(),
          home: Scaffold(
            body: VerseFeed(
              api: api,
              game: CatalogItem(
                id: '11',
                kind: 'title',
                name: 'Splatoon 3',
                console: 'Switch',
              ),
              votes: const SizedBox.shrink(),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('New post'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Splatoon 3'), findsWidgets);
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithIcon(FilledButton, Icons.send_rounded),
            )
            .onPressed,
        isNull,
      );
      await tester.enterText(
        find.byType(TextField),
        'Anyone up for a few rounds of Turf War tonight? https://example.org/match-guide',
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('Add video'), findsOneWidget);
      await tester.tap(find.byType(FilterChip));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Preview'));
      await tester.pumpAndSettle();
      expect(find.text('example.org'), findsNothing);
      await tester.tap(find.text('Reveal spoiler'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Anyone up'), findsOneWidget);
      expect(find.text('example.org'), findsOneWidget);
      expect(find.text('match guide'), findsOneWidget);
      await tester.tap(find.text('Edit'));
      await tester.pumpAndSettle();
      if (size.width < 400) {
        tester.view.viewInsets = const FakeViewPadding(bottom: 300);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        tester.view.resetViewInsets();
        await tester.pumpAndSettle();
      }
      await tester.tap(find.byTooltip('Close composer'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Keep editing'));
      await tester.pumpAndSettle();
      expect(
        tester.widget<TextField>(find.byType(TextField)).controller!.text,
        contains('Turf War'),
      );
      await tester.tap(find.byTooltip('Close composer'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Discard'));
      await tester.pumpAndSettle();
      expect(find.byType(TextField), findsNothing);
      expect(calls.map((m) => m['action']), ['fresh']);
      expect(tester.takeException(), isNull);
    });
  }
}
