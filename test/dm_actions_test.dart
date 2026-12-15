import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/chat_page.dart';
import 'package:openpak/theme.dart';
import 'localized.dart';

void main() {
  test(
    'legacy reactions and multi-select fields count each participant only once',
    () {
      final m = ChatMessage.fromJson({
        'id': 1,
        'from_account': 'peer',
        'body': 'text',
        'sent_at_unix': 0,
        'sender_reaction': '🎮',
        'recipient_reaction': '🎮',
        'recipient_reactions': ['🎮', '👩🏽‍💻', '🎮'],
      });
      expect(m.reactionCounts, {'🎮': 2, '👩🏽‍💻': 1});
    },
  );
  testWidgets(
    'Group-only inbox counts unread and finds a draft before first send',
    (tester) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 'a',
        client: MockClient(
          (req) async => http.Response(
            jsonEncode({
              'friends': [
                {'account_id': 'friend', 'display_name': 'Taylor'},
              ],
              'conversations': [],
              'groups': [
                {'id': 'g', 'title': 'Game night', 'joined': true, 'unread': 3},
              ],
            }),
            200,
          ),
        ),
      );
      api.drafts.save('dm:friend', ConversationDraft('never preview'));
      await tester.pumpWidget(
        localizedApp(
          theme: openPakDark(),
          home: ConversationsPage(api: api),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('All (2)'), findsOneWidget);
      expect(find.text('never preview'), findsNothing);
      await tester.tap(find.text('Unread (1)'));
      await tester.pumpAndSettle();
      expect(find.text('Game night'), findsOneWidget);
      expect(find.text('Taylor'), findsNothing);
      await tester.tap(find.text('Drafts'));
      await tester.pumpAndSettle();
      expect(find.text('Game night'), findsNothing);
      expect(find.text('Taylor'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'never preview');
      await tester.pumpAndSettle();
      expect(find.text('Taylor'), findsNothing);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets(
    'Linked replies show current text, filter threads and remove deleted pins',
    (tester) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final parent = <String, dynamic>{
        'id': 1,
        'from_account': 'friend',
        'body': 'The original',
        'revision': 1,
      };
      final rows = <Map>[
        parent,
        {
          'id': 2,
          'revision': 2,
          'from_account': 'friend',
          'body': 'Other topic',
        },
      ];
      var rev = 2;
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 'a',
        client: MockClient((req) async {
          if (req.method == 'GET') {
            final after = int.parse(req.url.queryParameters['after']!);
            final more = rows.where((m) => m['revision'] > after).toList()
              ..sort((a, b) => a['revision'].compareTo(b['revision']));
            return http.Response(jsonEncode({'messages': more}), 200);
          }
          final args = jsonDecode(req.body);
          if (req.url.path.endsWith('/messages/1')) {
            expect(args['action'], 'pin');
            parent['pinned'] = true;
            parent['revision'] = ++rev;
            return http.Response(jsonEncode({'message': parent}), 200);
          }
          expect(args['reply_to'], 1);
          expect(args['body'], 'Yes');
          final item = {
            'id': 4,
            'revision': ++rev,
            'from_account': 'me',
            'body': args['body'],
            'reply_to': 1,
          };
          rows.add(item);
          return http.Response(jsonEncode({'message': item}), 201);
        }),
      );
      await tester.pumpWidget(
        localizedApp(
          theme: openPakDark(),
          home: ChatPage(api: api, peer: 'friend', name: 'Friend'),
        ),
      );
      await tester.pumpAndSettle();
      Future<void> tap(Finder f) async {
        await tester.tap(f);
        await tester.pumpAndSettle();
      }

      await tap(find.byTooltip('Message actions').last);
      await tap(find.text('Pin message'));
      await tap(find.byTooltip('Pinned messages'));
      expect(find.text('Other topic'), findsNothing);
      await tap(find.byTooltip('Message actions'));
      await tap(find.text('Reply'));
      await tester.enterText(find.byType(TextField), 'Yes');
      await tap(find.byIcon(Icons.send));
      expect(find.text('↪ The original'), findsOneWidget);
      await tap(find.text('1 reply'));
      expect(find.text('Other topic'), findsNothing);
      expect(find.text('Yes'), findsOneWidget);
      parent['body'] = 'Changed';
      parent['revision'] = ++rev;
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.text('↪ Changed'), findsOneWidget);
      parent.addAll({
        'body': '',
        'revision': ++rev,
        'deleted': true,
        'pinned': false,
      });
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.text('↪ Message deleted'), findsOneWidget);
      expect(find.textContaining('Changed'), findsNothing);
      await tap(find.byTooltip('Back to conversation'));
      await tap(find.byTooltip('Pinned messages'));
      expect(find.text('No pinned messages'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('Unread filter and explicit mark read only clear selected peer', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    var count = 2;
    final api = OpenPakApi(
      baseUrl: 'https://example.test',
      token: 'a',
      client: MockClient((req) async {
        if (req.url.path.endsWith('/chat-groups')) {
          return http.Response('{}', 200);
        }
        if (req.method == 'POST') {
          expect(req.url.path, '/api/v1/me/chat/friend/read');
          expect(jsonDecode(req.body), {'through': 9});
          count = 0;
          return http.Response('', 204);
        }
        if (req.url.path.endsWith('/chat')) {
          return http.Response(
            jsonEncode({
              'conversations': [
                {
                  'peer': 'friend',
                  'unread': count,
                  'newest': {
                    'id': 9,
                    'from_account': 'friend',
                    'body': 'Hello',
                  },
                },
                {
                  'peer': 'other',
                  'unread': 0,
                  'newest': {
                    'id': 8,
                    'from_account': 'other',
                    'body': 'Goodbye',
                  },
                },
              ],
            }),
            200,
          );
        }
        return http.Response('{"friends":[]}', 200);
      }),
    );
    await tester.pumpWidget(
      localizedApp(
        theme: openPakDark(),
        home: ConversationsPage(api: api),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Goodbye'), findsOneWidget);
    await tester.tap(find.text('Unread (1)'));
    await tester.pumpAndSettle();
    expect(find.text('Goodbye'), findsNothing);
    await tester.tap(find.text('2 unread'));
    await tester.pumpAndSettle();
    expect(find.text('Unread (0)'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets(
    'Search holds incoming DMs unread until the conversation is visible',
    (tester) async {
      var received = false;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      final reads = <int>[];
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 'a',
        client: MockClient((req) async {
          if (req.method == 'POST') {
            reads.add(jsonDecode(req.body)['through'] as int);
            return http.Response('', 204);
          }
          return http.Response(
            jsonEncode({
              'messages': [
                if (received)
                  {
                    'id': 5,
                    'from_account': 'friend',
                    'unread': true,
                    'body': 'Found',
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
          home: ChatPage(api: api, peer: 'friend', name: 'Friend'),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Search conversation'));
      await tester.pumpAndSettle();
      received = true;
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(reads, isEmpty);
      expect(find.text("Found"), findsOneWidget);
      await tester.tap(find.byTooltip('Close search'));
      await tester.pumpAndSettle();
      expect(reads, [5]);
      await tester.pumpWidget(const SizedBox());
    },
  );

  for (final mine in [true, false]) {
    testWidgets('DM owner controls and revision refresh, mine=$mine', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final message = <String, dynamic>{
        'id': 1,
        'revision': 1,
        'kind': 'text',
        'from_account': mine ? 'self' : 'peer',
        'body': 'Original',
      };
      var rev = 2;
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 'a',
        client: MockClient((req) async {
          http.Response respond(Object data) => http.Response.bytes(
            utf8.encode(jsonEncode(data)),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
          if (req.method == 'GET') {
            final after = int.parse(req.url.queryParameters['after']!);
            expect(req.url.queryParameters['sync'], '1');
            return respond({
              'messages': [
                if (after < message['revision']) message,
                if (after < 2)
                  {
                    'id': 2,
                    'revision': 2,
                    'from_account': 'peer',
                    'body': 'Later',
                  },
              ],
            });
          }
          expect(req.url.path, '/api/v1/me/chat/peer/messages/1');
          final data = jsonDecode(req.body);
          message['revision'] = ++rev;
          switch (data['action']) {
            case 'edit':
              message['body'] = data['value'];
              message['edited'] = true;
            case 'delete':
              message['body'] = '';
              message['deleted'] = true;
              message['edited'] = false;
            case 'react_add':
            case 'react_remove':
              final key = mine ? 'sender_reactions' : 'recipient_reactions';
              final choices = (message[key] as List? ?? []).toSet();
              if (data['action'] == 'react_add') {
                choices.add(data['value']);
              } else {
                choices.remove(data['value']);
              }
              message[key] = choices.toList();
          }
          return respond({'message': message});
        }),
      );
      await tester.pumpWidget(
        localizedApp(
          theme: openPakDark(),
          home: ChatPage(api: api, peer: 'peer', name: 'Friend'),
        ),
      );
      await tester.pumpAndSettle();
      Future<void> tap(Finder f) async {
        await tester.tap(f);
        await tester.pumpAndSettle();
      }

      Future<void> menu() => tap(find.byTooltip('Message actions').last);
      await menu();
      expect(find.text('Delete message'), mine ? findsOneWidget : findsNothing);
      expect(find.text('Edit message'), mine ? findsOneWidget : findsNothing);
      await tap(find.text('React'));
      await tap(find.text('👍'));
      expect(find.text('👍 1'), findsOneWidget);
      await tap(find.byTooltip('Add reaction'));
      await tester.enterText(find.byType(TextField).last, 'gamepad');
      await tester.pumpAndSettle();
      await tap(find.text('🎮'));
      expect(find.text('🎮 1'), findsOneWidget);
      expect(find.text('👍 1'), findsOneWidget);
      await tap(find.text('👍 1'));
      expect(find.text('👍 1'), findsNothing);
      expect(find.text('🎮 1'), findsOneWidget);
      if (mine) {
        await menu();
        await tap(find.text('Edit message'));
        await tester.enterText(find.byType(TextFormField), 'Updated');
        await tester.pumpAndSettle();
        await tap(find.text('Save changes'));
      } else {
        message['revision'] = ++rev;
        message['body'] = 'Updated';
        message['edited'] = true;
      }
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.text('Original'), findsNothing);
      expect(find.text('Updated'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Updated')).dy,
        lessThan(tester.getTopLeft(find.text('Later')).dy),
      );
      if (mine) {
        await menu();
        await tap(find.text('Delete message'));
        await tap(find.text('Cancel'));
        expect(find.text('Updated'), findsOneWidget);
        await menu();
        await tap(find.text('Delete message'));
        await tap(find.text('Delete for both'));
        expect(find.text('Message deleted'), findsOneWidget);
        expect(find.text('Updated'), findsNothing);
      }
      await tester.pumpWidget(const SizedBox());
    });
  }
}
