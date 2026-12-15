import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:community/main.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/verse_feed.dart';

void main() {
  for (final width in [360.0, 941.0]) {
    testWidgets('Find posts, hide spoilers, search older pages at $width', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(Size(width, 620));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final signal = ValueNotifier(0);
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          final page = jsonDecode(req.body)['page'];
          final older = page == 3;
          return http.Response(
            jsonEncode({
              'rules': true,
              'more': !older,
              'posts': [
                if (page == 2)
                  {'id': 'gap', 'body': 'unrelated', 'author': '@other'}
                else if (older)
                  {'id': 'p4', 'author': '@older', 'body': 'Game three'}
                else ...[
                  {'id': 'p1', 'author': '@one', 'body': 'Game one'},
                  {'id': 'p2', 'author': '@two', 'body': 'Game two'},
                  {
                    'id': 'p3',
                    'author': '@hidden',
                    'body': 'Game secret',
                    'spoiler': true,
                  },
                ],
              ],
            }),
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
              game: CatalogItem(id: 'updates', kind: 'room', name: '#updates'),
              votes: const SizedBox.shrink(),
              searchSignal: signal,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      signal.value++;
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'gAme');
      await tester.pumpAndSettle();
      expect(find.text('1/2'), findsOneWidget);
      expect(find.text('@one'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
      await tester.pumpAndSettle();
      expect(find.text('@two'), findsOneWidget);
      await tester.tap(find.byTooltip('Previous match'));
      await tester.pumpAndSettle();
      expect(find.text('@one'), findsOneWidget);
      await tester.tap(find.text('Older'));
      await tester.pumpAndSettle();
      expect(find.text('1/1'), findsOneWidget);
      expect(find.text('@older'), findsOneWidget);
      await tester.tap(find.text('Newer'));
      await tester.pumpAndSettle();
      expect(find.text('1/2'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pumpAndSettle();
      expect(find.text('2/2'), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(find.byType(TextField), findsNothing);
    });
  }

  testWidgets('Updates allows hearts without offering replies', (tester) async {
    final calls = <String>[];
    final api = OpenPakApi(
      baseUrl: 'https://test.invalid',
      client: MockClient((req) async {
        final command = jsonDecode(req.body);
        expect(command['channel'], 'updates');
        final action = command['action'];
        calls.add(action);
        if (action == 'react' || action == 'unreact') {
          expect(command['emoji'], '🎮');
        }
        if (action != 'fresh') expect(command['post'], 'p1');
        return http.Response(
          jsonEncode({
            'writable': false,
            'rules': true,
            'canReact': true,
            'canReactEmoji': true,
            'posts': [
              {
                'id': 'p1',
                'author': '@pakka',
                'body': 'News',
                'replies': 0,
                if (action == 'react') 'reactions': {'🎮': 1},
                if (action == 'react') 'myReactions': {'🎮': true},
                'yeahed': action == 'yeah',
                'yeahs': action == 'yeah' ? 8 : 7,
              },
            ],
          }),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }),
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: desktopTheme(),
        home: Scaffold(
          body: VerseFeed(
            api: api,
            game: CatalogItem(id: 'updates', kind: 'room', name: '#updates'),
            votes: const SizedBox.shrink(),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('read-only'), findsNothing);
    expect(find.textContaining('Repl'), findsNothing);
    expect(find.text('New post'), findsNothing);
    await tester.tap(find.byTooltip('Add heart'));
    await tester.pumpAndSettle();
    expect(find.text('8'), findsOneWidget);
    await tester.tap(find.byTooltip('Remove heart'));
    await tester.pumpAndSettle();
    expect(find.text('7'), findsOneWidget);
    await tester.tap(find.byTooltip('Add reaction'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, 'gamepad');
    await tester.pumpAndSettle();
    await tester.tap(find.text('🎮'));
    await tester.pumpAndSettle();
    expect(find.text('🎮 1'), findsOneWidget);
    await tester.tap(find.text('🎮 1'));
    await tester.pumpAndSettle();
    expect(find.text('🎮 1'), findsNothing);
    expect(find.text('Reply'), findsNothing);
    expect(calls, ['fresh', 'yeah', 'unyeah', 'react', 'unreact']);
  });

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
