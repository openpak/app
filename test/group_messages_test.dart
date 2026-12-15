import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/group_messages.dart';
import 'package:openpak/theme.dart';
import 'localized.dart';

void main() {
  testWidgets(
    'Owner manages invitations, confirms transfer and loses controls',
    (tester) async {
      tester.view.physicalSize = const Size(360, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      String owner = 'me', title = 'Race';
      bool pending = false;
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 'a',
        client: MockClient((req) async {
          http.Response ok(Object o) => http.Response(jsonEncode(o), 200);
          if (req.url.path.endsWith('/me')) return ok({'account_id': 'me'});
          final data = jsonDecode(req.body);
          expect(data['room'], 'g');
          switch (data['action']) {
            case 'history':
              return ok({
                'owner': owner,
                'title': title,
                'members': ['me', 'a'],
                'pending': [if (pending) 'b'],
              });
            case 'invite':
            case 'revoke':
              expect(data['target'], 'b');
              pending = data['action'] == 'invite';
              return ok({});
            case 'rename':
              title = data['title'];
              return ok({});
            case 'transfer':
              expect(data['target'], 'a');
              owner = 'a';
              return ok({});
            default:
              throw StateError('unexpected command');
          }
        }),
      );
      await tester.pumpWidget(
        localizedApp(
          theme: openPakDark(),
          home: GroupConversation(
            api: api,
            id: 'g',
            title: title,
            names: const {'a': 'Alex', 'b': 'Robin'},
          ),
        ),
      );
      await tester.pumpAndSettle();
      Future<void> tap(Finder f) async {
        await tester.ensureVisible(f);
        await tester.tap(f);
        await tester.pumpAndSettle();
      }

      await tap(find.byTooltip('Manage group'));
      await tester.enterText(find.byType(TextFormField), 'Night');
      await tap(find.text('Rename'));
      expect(title, 'Night');
      await tap(find.text('Invite'));
      expect(pending, isTrue);
      expect(find.textContaining('Resolve invitations'), findsOneWidget);
      await tap(find.byTooltip('Cancel invitation'));
      expect(pending, isFalse);
      await tap(find.byTooltip('Manage Alex'));
      await tap(find.text('Remove member'));
      await tap(find.text('Cancel'));
      await tap(find.byTooltip('Manage Alex'));
      await tap(find.text('Transfer ownership'));
      expect(owner, 'me');
      await tap(find.text('Confirm transfer'));
      expect(owner, 'a');
      expect(find.byTooltip('Manage group'), findsNothing);
      expect(find.text('Night'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );

  testWidgets('Invitations, group retry and revocation on narrow screens', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    var joined = false, denied = false, created = false;
    final attempts = <String>[];
    final client = MockClient((req) async {
      http.Response ok(Object value) => http.Response(jsonEncode(value), 200);
      if (req.url.path.endsWith('/me')) return ok({'account_id': 'me'});
      expect(req.url.path, '/api/v1/me/chat-groups');
      final data = jsonDecode(req.body);
      switch (data['action']) {
        case 'list':
          return ok({
            'groups': [
              {
                'id': 'g',
                'title': 'Race night',
                'owner': 'a',
                'joined': joined,
              },
            ],
          });
        case 'create':
          expect(data['invite'], ['a', 'b']);
          expect(data['title'], 'Games');
          created = true;
          return ok({});
        case 'join':
          joined = true;
          return ok({});
        case 'history':
          if (denied) return http.Response('{}', 403);
          return ok({
            'members': ['me', 'a'],
            'messages': [
              if (attempts.length == 2)
                {
                  'id': 2,
                  'body': 'Yes',
                  'author': 'me',
                  'at': '2026-01-02T03:04:05Z',
                },
              {
                'id': 1,
                'body': 'Race?',
                'author': 'a',
                'at': '2026-01-02T03:04:04Z',
              },
            ],
          });
        case 'send':
          attempts.add(data['nonce']);
          expect(data['body'], 'Yes');
          return attempts.length == 1 ? http.Response('{}', 503) : ok({});
        case 'read':
          return ok({});
        default:
          throw StateError('unexpected command');
      }
    });
    final api = OpenPakApi(
      baseUrl: 'https://example.test',
      token: 'a',
      client: client,
    );
    await tester.pumpWidget(
      localizedApp(
        theme: openPakDark(),
        home: Scaffold(
          body: GroupInbox(
            api: api,
            names: const {'a': 'Alex', 'b': 'Robin'},
            unreadOnly: false,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    Future<void> tap(Finder f) async {
      await tester.tap(f);
      await tester.pumpAndSettle();
    }

    await tap(find.text('New group'));
    await tester.enterText(find.byType(TextField).first, 'Games');
    await tap(find.text('Alex'));
    await tap(find.text('Robin'));
    await tap(find.text('Invite (2)'));
    expect(created, isTrue);
    expect(find.text('Race?'), findsNothing);
    await tap(find.byTooltip('Accept invitation'));
    await tap(find.text('Race night'));
    expect(find.text('Race?'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'Yes');
    await tap(find.byTooltip('Send to group'));
    await tester.pageBack();
    await tester.pumpAndSettle();
    await tap(find.text('Race night'));
    expect(find.text('Yes'), findsOneWidget);
    await tap(find.text('Send unconfirmed · Retry'));
    expect(attempts.first, attempts.last);
    expect(attempts.length, 2);
    expect(find.text('Yes'), findsOneWidget);
    denied = true;
    await tap(find.byTooltip('Refresh group'));
    expect(find.text('Race?'), findsNothing);
    expect(find.text('Yes'), findsNothing);
    expect(find.byType(TextField), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });
}
