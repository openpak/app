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
  testWidgets('Narrow group actions, pins, search, replies and deletion', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    var pinned = false, reacted = false, deleted = false;
    String body = 'Race tonight';
    String glyph = '👍';
    int? parent;
    bool filtered = false;
    final api = OpenPakApi(
      baseUrl: 'https://example.test',
      token: 'a',
      client: MockClient((req) async {
        http.Response ok(Object o) => http.Response(
          jsonEncode(o),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
        if (req.url.path.endsWith('/me')) return ok({'account_id': 'me'});
        final data = jsonDecode(req.body);
        switch (data['action']) {
          case 'history':
            filtered = data['pins'] == true || data['query'] != null;
            return ok({
              'members': ['me', 'a'],
              'owner': 'a',
              'messages': [
                if ((data['pins'] != true || pinned) && data['query'] == null)
                  {
                    'id': 1,
                    'author': 'me',
                    'at': '2026-01-02T03:04:05Z',
                    'body': body,
                    'pinned': pinned,
                    'deleted': deleted,
                    if (reacted) 'reactions': {glyph: 1},
                    if (reacted) 'mine': [glyph],
                  },
              ],
            });
          case 'read':
            expect(filtered, isFalse);
            break;
          case 'pin':
            pinned = true;
            break;
          case 'unpin':
            pinned = false;
            break;
          case 'edit':
            body = data['body'];
            break;
          case 'delete':
            deleted = true;
            body = '';
            break;
          case 'react':
          case 'unreact':
            glyph = data['emoji'];
            reacted = data['action'] == 'react';
            break;
          case 'send':
            parent = data['reply_to'];
            break;
          default:
            throw StateError('unexpected command');
        }
        return ok({});
      }),
    );
    await tester.pumpWidget(
      localizedApp(
        theme: openPakDark(),
        home: GroupConversation(
          api: api,
          id: 'g',
          title: 'Night',
          names: const {'a': 'Alex'},
        ),
      ),
    );
    await tester.pumpAndSettle();
    Future<void> tap(Finder f) async {
      await tester.ensureVisible(f);
      await tester.tap(f);
      await tester.pumpAndSettle();
    }

    Future<void> menu(String name) async {
      await tap(find.byTooltip('Message actions'));
      await tap(find.text(name));
    }

    await menu('👍');
    expect(reacted, isTrue);
    await tester.pumpAndSettle();
    await tap(find.text('👍 1'));
    expect(reacted, isFalse);
    await menu('More emoji');
    await tester.enterText(
      find.byType(TextField).last,
      'thumbs up: medium skin tone',
    );
    await tester.pumpAndSettle();
    await tap(find.text('👍🏽'));
    expect(find.text('👍🏽 1'), findsOneWidget);
    await tap(find.text('👍🏽 1'));
    expect(reacted, isFalse);
    await menu('Pin');
    await tap(find.byTooltip('Pinned messages'));
    expect(filtered, isTrue);
    await menu('Unpin');
    expect(find.text('No pinned messages'), findsOneWidget);
    await tap(find.byTooltip('All messages'));
    await tap(find.byTooltip('Search group'));
    await tester.enterText(
      find.widgetWithText(TextField, 'Search messages'),
      'lost',
    );
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    expect(find.text('No matching messages'), findsOneWidget);
    await tap(find.byTooltip('Close search'));
    await menu('Reply');
    await tester.enterText(
      find.widgetWithText(TextField, 'Message group'),
      'Later',
    );
    await tap(find.byTooltip('Send to group'));
    expect(parent, 1);
    await menu('Edit message');
    await tester.enterText(find.byType(TextFormField), 'New time');
    await tap(find.text('Save changes'));
    expect(body, 'New time');
    await menu('Delete message');
    expect(deleted, isFalse);
    await tap(find.text('Delete for everyone'));
    expect(find.text('Message deleted'), findsOneWidget);
    expect(find.byTooltip('Message actions'), findsNothing);
    await tester.pumpWidget(const SizedBox());
  });
}
