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
    testWidgets(
      'Only delete after confirmation, refresh replies and exit removed thread $width',
      (t) async {
        await t.binding.setSurfaceSize(Size(width, 740));
        addTearDown(() => t.binding.setSurfaceSize(null));
        var fail = true;
        final deleted = <String>{};
        final sent = <Map>[];
        final api = OpenPakApi(
          baseUrl: 'https://test.invalid',
          client: MockClient((req) async {
            if (req.method == 'GET') return http.Response('{"items":[]}', 200);
            final cmd = jsonDecode(req.body);
            if (cmd['action'] == 'delete') {
              sent.add(cmd);
              if (fail) return http.Response('{"error":"unavailable"}', 403);
              deleted.add(cmd['post']);
              return http.Response(jsonEncode({'deleted': cmd['post']}), 200);
            }
            return http.Response(
              jsonEncode({
                'rules': true,
                'writable': true,
                'posts': [
                  if (!deleted.contains('root'))
                    {
                      'id': 'root',
                      'body': 'My post',
                      'author': '@one',
                      'canDelete': true,
                      'replies': 1,
                    },
                  if (cmd['action'] == 'thread' && !deleted.contains('reply'))
                    {
                      'id': 'reply',
                      'author': '@one',
                      'canDelete': true,
                      'body': 'My reply',
                    },
                  {'id': 'other', 'author': '@two', 'body': 'Another player'},
                  {
                    'id': 'official',
                    'author': '@pakka',
                    'official': true,
                    'canDelete': true,
                    'body': 'Official',
                  },
                ],
              }),
              200,
            );
          }),
        );
        await t.pumpWidget(
          MaterialApp(
            theme: desktopTheme(),
            home: Scaffold(
              body: VerseFeed(
                api: api,
                game: CatalogItem(
                  id: 'english',
                  kind: 'room',
                  name: '#english',
                ),
                votes: const SizedBox.shrink(),
              ),
            ),
          ),
        );
        await t.pumpAndSettle();
        Future<void> tap(Finder f) async {
          await t.ensureVisible(f);
          await t.pumpAndSettle();
          await t.tap(f);
          await t.pumpAndSettle();
        }

        await tap(find.byTooltip('Delete post'));
        expect(find.text('Delete your post?'), findsOneWidget);
        await tap(find.text('Cancel'));
        expect(sent, isEmpty);
        await tap(find.text('Replies (1)'));
        await tap(find.byTooltip('Delete reply'));
        expect(find.text('Delete your reply?'), findsOneWidget);
        await tap(find.text('Delete'));
        expect(find.text('My reply'), findsOneWidget);
        expect(find.textContaining('Deletion unconfirmed'), findsOneWidget);
        fail = false;
        await tap(find.byTooltip('Delete reply'));
        await tap(find.text('Delete'));
        expect(find.text('My reply'), findsNothing);
        expect(find.text('Back to posts'), findsOneWidget);
        await tap(find.byTooltip('Delete post'));
        await tap(find.text('Delete'));
        expect(find.text('Back to posts'), findsNothing);
        expect(find.text('My post'), findsNothing);
        expect(find.byTooltip('Delete post'), findsNothing);
        expect(sent.last, {
          'channel': 'english',
          'action': 'delete',
          'post': 'root',
        });
        expect(deleted, {'root', 'reply'});
        await t.pumpWidget(const SizedBox());
      },
    );
  }
}
