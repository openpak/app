import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/chat_page.dart';
import 'package:openpak/group_messages.dart';
import 'package:openpak/theme.dart';
import 'localized.dart';

void main() {
  for (final group in [true, false]) {
    testWidgets(
      'Private file draft, send and revoked download (group $group)',
      (tester) async {
        tester.view.physicalSize = const Size(360, 640);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        var sent = false, download = false;
        final api = OpenPakApi(
          baseUrl: 'https://example.test',
          token: 'a',
          client: MockClient((req) async {
            http.Response ok(Object o) => http.Response(jsonEncode(o), 200);
            if (req.url.path.endsWith('/me')) return ok({'account_id': 'me'});
            final data = req.method == 'GET' ? {} : jsonDecode(req.body);
            final line = {
              'id': 1,
              'revision': 1,
              'author': 'me',
              'from_account': 'me',
              'at': '2026-01-02T03:04:05Z',
              'body': 'Caption',
              'filename': 'race.txt',
            };
            if (req.method == 'GET' || data['action'] == 'history') {
              return ok({
                'members': ['me', 'a'],
                'owner': 'a',
                'messages': [
                  if (sent &&
                      (group || req.url.queryParameters['after'] == '0'))
                    line,
                ],
              });
            }
            if (data['action'] == 'read') return ok({});
            if (data['action'] == (group ? 'download' : 'download_dm')) {
              expect(data['message'], 1);
              expect(data[group ? 'room' : 'target'], 'a');
              download = true;
              return http.Response('{}', 403);
            }
            expect(data['attachment'], 'b2s=');
            expect(data['filename'], 'race.txt');
            expect(data['body'], '');
            sent = true;
            return ok({'message': line});
          }),
        );
        api.drafts.save(
          group ? 'group:a' : 'dm:a',
          ConversationDraft(
            '',
            file: PrivateFile('race.txt', Uint8List.fromList([111, 107])),
          ),
        );
        await tester.pumpWidget(
          localizedApp(
            theme: openPakDark(),
            home: group
                ? GroupConversation(
                    api: api,
                    id: 'a',
                    title: 'Night',
                    names: const {},
                  )
                : ChatPage(api: api, peer: 'a', name: 'Friend'),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.byTooltip('Remove attachment'), findsOneWidget);
        await tester.tap(find.byIcon(Icons.send));
        await tester.pumpAndSettle();
        expect(sent, isTrue);
        expect(find.byTooltip('Remove attachment'), findsNothing);
        await tester.tap(find.text('race.txt'));
        await tester.pumpAndSettle();
        expect(download, isTrue);
        expect(
          find.text('File unavailable or could not be saved.'),
          findsOneWidget,
        );
        await tester.pumpWidget(const SizedBox());
      },
    );
  }
}
