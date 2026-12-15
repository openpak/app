import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/community_page.dart';
import 'package:openpak/open_url.dart';
import 'localized.dart';

void main() {
  testWidgets(
    'Private welcome survives setup and clears across channel reloads',
    (tester) async {
      tester.view.physicalSize = const Size(390, 760);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final original = openExternalUrl;
      addTearDown(() => openExternalUrl = original);
      Uri? opened;
      openExternalUrl = (uri) async {
        opened = uri;
      };
      bool welcome = true;
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 'session',
        client: MockClient((req) async {
          if (!req.url.path.endsWith('/community')) {
            return http.Response('{}', 200);
          }
          final cmd = jsonDecode(req.body);
          if (cmd['action'] == 'dismiss_welcome') {
            expect(cmd['channel'], 'updates');
            welcome = false;
          }
          return http.Response(
            jsonEncode({
              'channel': cmd['channel'],
              'welcome': welcome,
              'roles': [],
              'channels': [
                {'name': 'updates', 'history': true},
                {'name': 'rules', 'history': true},
              ],
              'posts': [],
            }),
            200,
          );
        }),
      );
      await tester.pumpWidget(localizedApp(home: CommunityPage(api: api)));
      await tester.pumpAndSettle();
      expect(find.text('Pakka · Only you can see this'), findsOneWidget);
      expect(find.text('Read rules'), findsOneWidget);
      expect(find.text('Help & tickets'), findsOneWidget);
      await tester.tap(find.text('Setup guides'));
      await tester.pumpAndSettle();
      expect(opened.toString(), 'https://docs.openpak.org/players/setup/');
      expect(welcome, isTrue);
      await tester.tap(find.text('Got it'));
      await tester.pumpAndSettle();
      expect(welcome, isFalse);
      expect(find.text('Welcome to OpenPak!'), findsNothing);
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(localizedApp(home: CommunityPage(api: api)));
      await tester.pumpAndSettle();
      expect(find.text('Got it'), findsNothing);
    },
  );
}
