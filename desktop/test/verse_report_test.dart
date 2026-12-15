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
    testWidgets('Report read-only posts and replies privately at $width', (
      t,
    ) async {
      await t.binding.setSurfaceSize(Size(width, 550));
      addTearDown(() => t.binding.setSurfaceSize(null));
      final sent = <Map>[];
      final reply = width > 500;
      final target = reply ? 'reply' : 'original';
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        token: 'one',
        client: MockClient((req) async {
          if (req.method == 'GET') return http.Response('{"items":[]}', 200);
          final cmd = jsonDecode(req.body);
          if (cmd['action'] == 'report') {
            sent.add(cmd);
            return http.Response(
              jsonEncode({'reported': sent.length == 1 ? 'stale' : target}),
              200,
            );
          }
          return http.Response(
            jsonEncode({
              'rules': true,
              'writable': false,
              'posts': [
                if (reply)
                  {
                    'id': 'root',
                    'body': 'My post',
                    'author': '@one',
                    'canReport': false,
                  },
                {
                  'id': target,
                  'author': '@two',
                  'canReport': true,
                  'body': 'Hidden caption',
                  'spoiler': true,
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
              initialThread: reply ? 'root' : null,
              game: CatalogItem(id: 'updates', kind: 'room', name: '#updates'),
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

      final button = find.byTooltip(reply ? 'Report reply' : 'Report post');
      await tap(button);
      expect(find.text('Hidden caption'), findsNothing);
      await tap(find.text('Send report'));
      expect(sent, isEmpty);
      await tap(find.text('Cancel'));
      expect(sent, isEmpty);
      await tap(button);
      await tap(find.byType(DropdownButton<int>));
      await tap(find.text('Spam or advertising').last);
      await t.enterText(find.byType(TextField).last, '  Private details  ');
      await tap(find.text('Send report'));
      expect(find.textContaining('Report unconfirmed'), findsOneWidget);
      expect(find.textContaining('Private details'), findsOneWidget);
      await tap(find.text('Send report'));
      expect(sent.length, 2);
      expect(sent.last, {
        'channel': 'updates',
        'action': 'report',
        'post': target,
        'reason': 13,
        'body': 'Private details',
      });
      expect(find.textContaining('Private details'), findsNothing);
      expect(find.byTooltip('Reported'), findsOneWidget);
      expect(find.text('Report received by OpenVerse.'), findsOneWidget);
      expect(find.text('Hidden caption'), findsNothing);
      await t.pumpWidget(const SizedBox());
    });
  }
}
