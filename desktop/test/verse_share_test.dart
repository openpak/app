import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:community/main.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/verse_feed.dart';

void main() {
  for (final width in [360.0, 941.0]) {
    testWidgets('Share a post with confirmation at $width', (tester) async {
      await tester.binding.setSurfaceSize(Size(width, 640));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final sent = <Map>[];
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          if (req.method == 'GET') return http.Response('{"items":[]}', 200);
          if (req.url.path.endsWith('/community')) {
            return http.Response(
              jsonEncode({
                'channels': [
                  for (final name in [
                    'help',
                    'staff',
                    'updates',
                    'english',
                    'locked',
                  ])
                    {
                      'name': name,
                      'verse_url':
                          'https://verse.openpak.org/communities/$name',
                      'history': true,
                      'private': name == 'staff',
                      'write': false,
                    },
                ],
              }),
              200,
            );
          }
          final cmd = jsonDecode(req.body);
          if (cmd['action'] == 'post') sent.add(cmd);
          return http.Response(
            jsonEncode({
              'rules': true,
              'writable': cmd['channel'] == 'help',
              'posts': [
                {
                  'id': 'p1',
                  'author': '@one',
                  'body': 'secret',
                  'spoiler': true,
                },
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
              game: CatalogItem(id: 'english', kind: 'room', name: '#english'),
              votes: const SizedBox.shrink(),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Share post'));
      await tester.pumpAndSettle();
      for (final name in ['staff', 'english', 'updates']) {
        expect(find.text('#$name'), findsNothing);
      }
      await tester.tap(find.text('#locked'));
      await tester.pumpAndSettle();
      expect(find.text('You cannot post in this community.'), findsOneWidget);
      await tester.tap(find.text('#help'));
      await tester.pumpAndSettle();
      expect(sent, isEmpty);
      expect(find.text('secret'), findsNothing);
      await tester.tap(find.text('Post to OpenVerse'));
      await tester.pumpAndSettle();
      expect(
        sent.single['body'],
        'https://verse.openpak.org/posts/p1?channel=english',
      );
      expect(sent.single['channel'], 'help');
    });
  }
  testWidgets(
    'Shared reply uses authorized source, conceals spoiler and opens native thread',
    (tester) async {
      var removed = false;
      final calls = <Map>[];
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          final cmd = jsonDecode(req.body);
          calls.add(cmd);
          if (removed && cmd['action'] == 'thread') {
            return http.Response('{}', 404);
          }
          return http.Response(
            jsonEncode({
              'name': 'Race',
              'rules': true,
              'posts': cmd['action'] == 'thread'
                  ? [
                      {'id': 'abc', 'author': '@one', 'body': 'root'},
                      {
                        'id': 'xyz',
                        'author': '@two',
                        'body': 'hidden ending',
                        'spoiler': true,
                      },
                    ]
                  : [
                      {
                        'id': 'p1',
                        'author': '@user',
                        'body':
                            'Look here\nhttps://verse.openpak.org/posts/abc?game=17#post-xyz',
                      },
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
              game: CatalogItem(id: 'help', kind: 'room', name: '#help'),
              votes: const SizedBox.shrink(),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(calls.last['game'], 17);
      expect(calls.last['post'], 'abc');
      expect(find.textContaining('hidden ending'), findsNothing);
      await tester.tap(find.text('Race'));
      await tester.pumpAndSettle();
      expect(find.text('Shared post'), findsOneWidget);
      expect(find.text('Reveal spoiler'), findsOneWidget);
      expect(find.textContaining('hidden ending'), findsNothing);
      await tester.pageBack();
      await tester.pumpAndSettle();
      removed = true;
      await tester.tap(find.byTooltip('Refresh posts'));
      await tester.pumpAndSettle();
      expect(find.text('Original unavailable'), findsOneWidget);
      expect(find.text('Race'), findsNothing);
    },
  );
}
