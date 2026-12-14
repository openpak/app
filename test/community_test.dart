import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/theme.dart';
import 'package:openpak/community_page.dart';
import 'localized.dart';

void main() {
  testWidgets(
    'a failed online test sends an explicit false for the selected setup',
    (tester) async {
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 'session',
        client: MockClient((req) async {
          if (req.url.path.endsWith('/requests')) {
            return http.Response('{"items":[]}', 200);
          }
          expect(req.url.path, endsWith('/me/community/results'));
          expect(req.headers['Authorization'], 'Bearer session');
          final data = jsonDecode(req.body) as Map;
          if (data.isNotEmpty) {
            expect(data, {
              'game': 17,
              'client': 'Harbor',
              'os': 'Linux',
              'works': false,
            });
          }
          return http.Response(
            jsonEncode({
              'options': [
                {
                  'game': 17,
                  'name': 'Race',
                  'console': 'Switch',
                  'client': 'Harbor',
                  'os': 'Linux',
                  'works': 2,
                  'broken': data.isEmpty ? 0 : 1,
                },
              ],
            }),
            200,
          );
        }),
      );
      await tester.pumpWidget(localizedApp(home: GameResults(api: api)));
      await tester.pumpAndSettle();
      expect(find.byType(GridView), findsOneWidget);
      await tester.tap(find.byTooltip('Didn’t work'));
      await tester.pumpAndSettle();
      expect(find.text('1'), findsOneWidget);
      expect(find.text('2'), findsOneWidget);
    },
  );

  testWidgets(
    'Pakka first, private access revocation clears channel and draft',
    (tester) async {
      bool revoked = false;
      final attempts = <String>[];
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 'session',
        client: MockClient((req) async {
          if (!req.url.path.endsWith('/community')) {
            return http.Response('{}', 200);
          }
          expect(req.headers['Authorization'], 'Bearer session');
          final cmd = jsonDecode(req.body);
          final room = cmd['channel'];
          if (revoked) return http.Response('', 403);
          if (cmd['action'] == 'send') {
            attempts.add(cmd['nonce']);
            if (attempts.length == 1) return http.Response('', 503);
          }
          return http.Response(
            jsonEncode({
              'channel': room,
              'roles': ['tester'],
              'channels': [
                {'name': 'welcome', 'write': false},
                {'name': 'updates', 'write': false,'notification_group':'Shortcuts'},
                {'name': 'development', 'write': true, 'private': true},
              ],
              'posts': room == 'updates'
                  ? []
                  : [
                      {'id': 2, 'author': 'example-id', 'body': 'Private test'},
                    ],
            }),
            200,
          );
        }),
      );
      await tester.pumpWidget(
        localizedApp(
          theme: openPakLight(),
          home: CommunityPage(api: api),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Ask Pakka'), findsNothing);
      await tester.tap(find.byTooltip('Notification settings'));
      await tester.pumpAndSettle();
      expect(find.text('Mute #updates'), findsOneWidget);
      expect(find.text('Mute Shortcuts'), findsOneWidget);
      await tester.tap(find.text('Mute whole app'));
      await tester.pumpAndSettle();
      expect(find.byType(TextField), findsNothing);
      await tester.tap(find.byType(DropdownButton<String>));
      await tester.pumpAndSettle();
      expect(find.text('# welcome'), findsNothing);
      await tester.tap(find.text('Private · development').last);
      await tester.pumpAndSettle();
      expect(find.text('Private test'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'draft');
      await tester.tap(find.byTooltip('Send'));
      await tester.pumpAndSettle();
      expect(find.text('Private test'), findsNothing);
      await tester.tap(find.text('Check delivery access'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Delivery unconfirmed · Retry send'));
      await tester.pumpAndSettle();
      expect(attempts.length, 2);
      expect(attempts.first, attempts.last);
      await tester.enterText(find.byType(TextField), 'draft');
      revoked = true;
      await tester.tap(find.byTooltip('Send'));
      await tester.pumpAndSettle();
      expect(find.text('Private test'), findsNothing);
      expect(find.text('draft'), findsNothing);
      expect(find.byType(TextField), findsNothing);
    },
  );
}
