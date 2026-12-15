import 'package:flutter/services.dart';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/mentions.dart';
import 'package:openpak/api.dart';
import 'package:openpak/theme.dart';
import 'localized.dart';

void main() {
  for (final source in ['dm', 'group']) {
    testWidgets(
      'Private $source jump stops at the mention and leaves later messages unread',
      (tester) async {
        tester.view.physicalSize = const Size(340, 560);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        var opened = false, seen = false;
        final reads = <int>[];
        final profiles = <String>[];
        final api = OpenPakApi(
          baseUrl: 'https://example.test',
          token: 't',
          client: MockClient((req) async {
            http.Response ok(Map m) => http.Response(jsonEncode(m), 200);
            final path = req.url.path;
            if (path.endsWith('/mentions/read')) {
              expect(jsonDecode(req.body)['posts'], ['$source:12']);
              seen = true;
              return ok({});
            }
            if (path.endsWith('/mentions')) {
              expect(req.url.queryParameters['private'], '1');
              return ok({
                'mentions': [
                  {
                    'source': source,
                    'post': '$source:12',
                    'peer': 'friend',
                    'room': 'race',
                    'message': 12,
                    'name': 'Friends',
                    'author': '@player1',
                    'preview': 'Hey @friend1',
                    'created': '2026-12-15T12:00:00Z',
                    'seen': seen,
                  },
                ],
              });
            }
            if (path.endsWith('/profile')) {
              profiles.add(path.split('/').reversed.elementAt(1));
              return ok({'handle': 'Friend9'});
            }
            if (path.endsWith('/me')) return ok({'account_id': 'me'});
            final group = path.endsWith('/chat-groups');
            final input = req.method == 'POST' ? jsonDecode(req.body) : {};
            if (path.endsWith('/read') || input['action'] == 'read') {
              reads.add(input['through']);
              return ok({});
            }
            if (group) {
              expect(input['room'], 'race');
              if (!opened) expect(input['before'], 13);
            } else {
              expect(path, endsWith('/chat/friend'));
              expect(req.url.queryParameters['from_mention'], '1');
            }
            opened = true;
            Map line(int id) => {
              'id': id,
              'author': 'friend',
              'from_account': 'friend',
              'kind': 'text',
              'body': id == 12 ? 'Hey @friend1' : 'Newer text',
              'at': '2026-01-02T03:04:05Z',
              'sent_at_unix': 100,
              'unread': true,
            };
            return ok({
              'members': ['me', 'friend'],
              'pending': ['invited'],
              'owner': 'me',
              'title': 'Friends',
              'messages': group
                  ? [if (input['before'] == 0) line(13), line(12)]
                  : [line(12), line(13)],
            });
          }),
        );
        await tester.pumpWidget(
          localizedApp(
            theme: openPakDark(),
            home: MentionsPage(api: api),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.textContaining('@player1'));
        await tester.pumpAndSettle();
        expect(seen, isTrue);
        expect(opened, isTrue);
        expect(find.text('Hey @friend1'), findsOneWidget);
        expect(find.text('Newer text'), findsNothing);
        expect(reads, isEmpty);
        await tester.tap(find.text('Latest messages'));
        await tester.pumpAndSettle();
        expect(find.text('Newer text'), findsOneWidget);
        await tester.enterText(find.byType(TextField).last, '@fr');
        await tester.pumpAndSettle();
        expect(profiles, ['friend']);
        await tester.tap(find.text('@Friend9'));
        await tester.pumpAndSettle();
        expect(
          tester
              .widget<TextField>(find.byType(TextField).last)
              .controller!
              .text,
          '@Friend9 ',
        );
        final input = tester
            .widget<TextField>(find.byType(TextField).last)
            .controller!;
        input.value = const TextEditingValue(
          text: 'hey there',
          selection: TextSelection(baseOffset: 4, extentOffset: 9),
        );
        await tester.pump();
        await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyB);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
        await tester.pumpAndSettle();
        expect(input.text, 'hey **there**');
        await tester.enterText(find.byType(TextField).last, 'gg :tada');
        await tester.pumpAndSettle();
        await tester.sendKeyEvent(LogicalKeyboardKey.tab);
        await tester.pumpAndSettle();
        expect(input.text, 'gg 🎉');
        await tester.pumpWidget(const SizedBox());
      },
    );
  }

  for (final channel in ['english', '']) {
    testWidgets(
      'Mentions from ${channel.isEmpty ? 'game' : 'channel'} open the original reply and mark only it read',
      (tester) async {
        tester.view.physicalSize = const Size(320, 530);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        var read = false;
        final api = OpenPakApi(
          baseUrl: 'https://example.test',
          token: 't',
          client: MockClient((req) async {
            final uri = req.url;
            if (uri.path.endsWith('/read')) {
              expect(jsonDecode(req.body), {
                'posts': ['reply'],
              });
              read = true;
              return http.Response('{}', 200);
            }
            if (uri.path.endsWith('/verse')) {
              final data = jsonDecode(req.body);
              expect(data['action'], 'thread');
              expect(data['post'], 'root');
              expect(
                data[channel.isEmpty ? 'game' : 'channel'],
                channel.isEmpty ? 17 : 'english',
              );
              return http.Response(
                jsonEncode({
                  'writable': true,
                  'posts': [
                    {
                      'id': 'root',
                      'body':
                          'The **original** ||https://secret.example/test||',
                      'author': '@parent',
                    },
                    {
                      'id': 'reply',
                      'body': 'Hidden reply',
                      'spoiler': true,
                      'author': '@player1',
                    },
                  ],
                }),
                200,
              );
            }
            expect(uri.path, endsWith('/community/mentions'));
            return http.Response(
              jsonEncode({
                'mentions': read && uri.queryParameters['unread'] == '1'
                    ? []
                    : [
                        {
                          'name': 'Game night',
                          'root': 'root',
                          'post': 'reply',
                          'channel': channel,
                          'game': 17,
                          'seen': read,
                          'url': 'https://verse.openpak.org/communities/123',
                          'author': '@player1',
                          'preview': 'Hidden reply',
                          'spoiler': true,
                          'created': '2026-12-15T12:00:00Z',
                        },
                      ],
              }),
              200,
            );
          }),
        );
        await tester.pumpWidget(
          localizedApp(
            theme: openPakDark(),
            home: MentionsPage(api: api),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('Hidden reply'), findsNothing);
        await tester.tap(find.text('Unread'));
        await tester.pumpAndSettle();
        await tester.tap(find.textContaining('@player1'));
        await tester.pumpAndSettle();
        expect(read, isTrue);
        expect(find.text('Mentioned you'), findsOneWidget);
        expect(find.text('secret.example'), findsNothing);
        expect(
          find.textContaining('The original', findRichText: true),
          findsOneWidget,
        );
        expect(find.text('Hidden reply'), findsNothing);
        await tester.tap(find.text('Reveal spoiler'));
        await tester.pumpAndSettle();
        expect(find.text('Hidden reply'), findsOneWidget);
        await tester.ensureVisible(find.text('Reply').first);
        await tester.tap(find.text('Reply').first);
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextField).last, ':gamepad');
        await tester.pumpAndSettle();
        await tester.tap(find.text('🎮'));
        await tester.pumpAndSettle();
        expect(
          tester
              .widget<TextField>(find.byType(TextField).last)
              .controller!
              .text,
          '🎮',
        );
        await tester.enterText(find.byType(TextField).last, '@pa');
        await tester.pumpAndSettle();
        final chip = find.descendant(
          of: find.byType(Dialog),
          matching: find.text('@parent'),
        );
        await tester.ensureVisible(chip);
        await tester.tap(chip);
        await tester.pumpAndSettle();
        expect(
          tester
              .widget<TextField>(find.byType(TextField).last)
              .controller!
              .text,
          '@parent ',
        );
        await tester.enterText(find.byType(TextField).last, '');
        await tester.pumpAndSettle();
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        await tester.pageBack();
        await tester.pumpAndSettle();
        expect(find.text('No unread mentions'), findsOneWidget);
      },
    );
  }
}
