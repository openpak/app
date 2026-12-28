import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/chat_page.dart';
import 'package:openpak/open_url.dart';
import 'package:openpak/theme.dart';
import 'localized.dart';

void main() {
  testWidgets(
    'Search friends and joined groups, skip hidden content, navigate without acknowledging unread',
    (tester) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final paths = <String>[];
      final commands = <String>[];
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          paths.add(req.url.toString());
          final cmd = req.body.isEmpty
              ? <String, dynamic>{}
              : jsonDecode(req.body);
          if (cmd['action'] != null) commands.add(cmd['action']);
          final group = cmd['action'] == 'history';
          if (group && cmd['room'] != 'g') {
            throw StateError('unjoined group');
          }
          if (req.url.path.endsWith('/friend') &&
              req.url.queryParameters['after'] == '200') {
            return http.Response(
              jsonEncode({
                'messages': [
                  {
                    'id': 201,
                    'body': 'Race night',
                    'from_account': 'friend',
                    'unread': true,
                    'pinned': true,
                  },
                ],
              }),
              200,
            );
          }
          return http.Response(
            jsonEncode({
              'friends': [
                {'account_id': 'friend', 'display_name': 'Taylor'},
              ],
              'conversations': [
                {
                  'peer': 'friend',
                  'newest': {
                    'id': 201,
                    'body': 'Race night',
                    'from_account': 'friend',
                  },
                },
              ],
              'groups': [
                {'id': 'g', 'title': 'Racers', 'joined': true},
                {'id': 'inv', 'title': 'Invite', 'joined': false},
              ],
              'messages': group
                  ? [
                      {
                        'id': 9,
                        'body': 'Race plan',
                        'filename': 'race.md',
                        'at': '2026-03-01T12:00:00Z',
                      },
                      {'id': 7, 'body': 'Race deleted', 'deleted': true},
                    ]
                  : [
                      for (int i = 1; i <= 200; i++)
                        {
                          'id': i,
                          'body': '||Race secret||',
                          'from_account': 'friend',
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
          home: ConversationsPage(api: api),
        ),
      );
      await tester.pumpAndSettle();
      final previous = openExternalUrl;
      addTearDown(() => openExternalUrl = previous);
      Uri? launched;
      openExternalUrl = (url) async {
        launched = url;
      };
      await tester.tap(find.text('Open Community'));
      expect(launched.toString(), 'https://community.openpak.org/channels/@me');
      await tester.tap(find.byTooltip('Search all messages'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'rAcE');
      await tester.tap(find.byTooltip('Run search'));
      await tester.pumpAndSettle();
      expect(find.text('Race night'), findsOneWidget);
      expect(find.text('race.md · Race plan'), findsOneWidget);
      expect(find.textContaining('deleted'), findsNothing);
      expect(find.textContaining('secret'), findsNothing);
      expect(find.text('2'), findsOneWidget);
      expect(paths.where((p) => p.contains('from_mention=1')).length, 2);
      expect(paths.any((p) => p.toLowerCase().contains('race')), isFalse);
      expect(commands.where((a) => a == 'history').length, 1);
      await tester.tap(find.text('Files'));
      await tester.pumpAndSettle();
      expect(find.text('Race night'), findsNothing);
      expect(find.text('race.md · Race plan'), findsOneWidget);
      await tester.tap(find.text('Files'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Pinned'));
      await tester.pumpAndSettle();
      expect(find.text('race.md · Race plan'), findsNothing);
      await tester.tap(find.text('Race night'));
      await tester.pumpAndSettle();
      expect(find.text('Latest messages'), findsOneWidget);
      expect(paths.any((p) => p.endsWith('/read')), isFalse);
      expect(commands.contains('read'), isFalse);
    },
  );
  testWidgets(
    'Bound requests, remove revoked pages and expire search snapshots',
    (tester) async {
      var pages = 0;
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          final command = req.body.isEmpty
              ? <String, dynamic>{}
              : jsonDecode(req.body);
          if (command['action'] == 'history') {
            pages++;
            if (command['before'] != 0) return http.Response('{}', 403);
            final big = command['room'] == 'g0';
            return http.Response(
              jsonEncode({
                'messages': [
                  for (var i = big ? 100 : 1; i > 0; i--)
                    {
                      'id': i,
                      'body': big && i == 100
                          ? 'test revoked'
                          : command['room'] == 'g12'
                          ? 'test ok'
                          : 'unrelated',
                      'at': '2026-03-01T12:00:00Z',
                    },
                ],
              }),
              200,
            );
          }
          return http.Response(
            jsonEncode({
              'groups': [
                for (var i = 0; i < 13; i++)
                  {'id': 'g$i', 'title': 'Room $i', 'joined': true},
              ],
            }),
            200,
          );
        }),
      );
      await tester.pumpWidget(
        localizedApp(
          theme: openPakDark(),
          home: ConversationsPage(api: api),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Search all messages'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'test');
      await tester.tap(find.byTooltip('Run search'));
      await tester.pumpAndSettle();
      expect(pages, 12);
      expect(find.text('test revoked'), findsOneWidget);
      await tester.tap(find.text('Search more messages'));
      await tester.pumpAndSettle();
      expect(pages, 14);
      expect(find.text('test revoked'), findsNothing);
      expect(find.text('test ok'), findsOneWidget);
      expect(
        find.textContaining('Some conversations unavailable'),
        findsOneWidget,
      );
      await tester.pump(const Duration(minutes: 2));
      await tester.pumpAndSettle();
      expect(find.text('test ok'), findsNothing);
      expect(find.text('Refresh search results'), findsOneWidget);
    },
  );
}
