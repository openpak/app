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
                  'posts': [
                    {'id': 'root', 'body': 'The original', 'author': '@parent'},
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
        expect(find.text('Hidden reply'), findsNothing);
        await tester.tap(find.text('Reveal spoiler'));
        await tester.pumpAndSettle();
        expect(find.text('Hidden reply'), findsOneWidget);
        await tester.pageBack();
        await tester.pumpAndSettle();
        expect(find.text('No unread mentions'), findsOneWidget);
      },
    );
  }
}
