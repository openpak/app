import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/community_page.dart';
import 'localized.dart';

void main() {
  testWidgets(
    'Pakka first, private access revocation clears channel and draft',
    (tester) async {
      bool revoked = false;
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
          return http.Response(
            jsonEncode({
              'channel': room,
              'roles': ['tester'],
              'channels': [
                {'name': 'updates', 'write': false},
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
      await tester.pumpWidget(localizedApp(home: CommunityPage(api: api)));
      await tester.pumpAndSettle();
      expect(find.text('Pakka · Official'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      await tester.tap(find.byType(DropdownButton<String>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Private · development').last);
      await tester.pumpAndSettle();
      expect(find.text('Private test'), findsOneWidget);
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
