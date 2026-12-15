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
  test('drafts stay scoped to the destination and current bearer', () {
    final api = OpenPakApi(baseUrl: 'https://example.test', token: 'a');
    final previous = api.drafts;
    previous.save('dm:1', ConversationDraft('private'));
    expect(api.drafts.take('group:1'), isNull);
    api.token = null;
    api.token = 'b';
    previous.save('dm:1', ConversationDraft('late dispose'));
    expect(api.drafts.take('dm:1'), isNull);
  });
  testWidgets(
    'DM search, quote, retry with one nonce and independent next message',
    (tester) async {
      final bodies = <Map>[];
      const msg = {
        'id': 1,
        'from_account': 'peer',
        'body': 'See you at eight',
        'kind': 'text',
        'sent_at_unix': 1000,
      };
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 'a',
        client: MockClient((req) async {
          if (req.method == 'GET') {
            return http.Response(
              jsonEncode({
                'messages': [msg],
              }),
              200,
            );
          }
          bodies.add(jsonDecode(req.body));
          if (bodies.length == 1) return http.Response('{}', 503);
          return http.Response(jsonEncode({'message': msg}), 201);
        }),
      );
      await tester.pumpWidget(
        localizedApp(
          theme: openPakDark(),
          home: ChatPage(api: api, peer: 'peer', name: 'Player'),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Search conversation'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Search messages'),
        'late',
      );
      await tester.pumpAndSettle();
      expect(find.text('No matching messages'), findsOneWidget);
      await tester.tap(find.byTooltip('Close search'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Message actions'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Quote reply'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Okay');
      await tester.tap(find.byIcon(Icons.send));
      await tester.pumpAndSettle();
      expect(bodies.single['body'], '> See you at eight\nOkay');
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(
        localizedApp(
          theme: openPakDark(),
          home: ChatPage(api: api, peer: 'peer', name: 'Player'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Okay'), findsOneWidget);
      expect(find.byTooltip('Cancel quote'), findsOneWidget);
      await tester.tap(find.text('Send unconfirmed · Retry'));
      await tester.pumpAndSettle();
      expect(bodies.last['nonce'], matches(RegExp('^[0-9a-f]{32}\$')));
      expect(bodies.last, bodies.first);
      await tester.enterText(find.byType(TextField), 'Okay');
      await tester.tap(find.byIcon(Icons.send));
      await tester.pumpAndSettle();
      expect(bodies.last['nonce'], isNot(bodies.first['nonce']));
      await tester.pumpWidget(const SizedBox());
    },
  );
}
