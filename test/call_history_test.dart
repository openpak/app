import 'package:openpak/theme.dart';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/call_history.dart';
import 'package:openpak/voice_host.dart';
import 'localized.dart';

void main() {
  testWidgets('Retry, filter, cancel callback and clear private history', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(320, 480));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    var fail = true, cleared = false;
    final checks = <Map>[];
    final api = OpenPakApi(
      baseUrl: 'https://example.test',
      token: 't',
      client: MockClient((req) async {
        if (req.url.path.endsWith('/voice/call')) {
          checks.add(jsonDecode(req.body));
          return http.Response('{"room":null}', 200);
        }
        if (!req.url.path.endsWith('/voice/history')) {
          return http.Response('', 404);
        }
        if (fail) return http.Response('{}', 503);
        if (req.method == 'DELETE') {
          cleared = true;
          return http.Response('{}', 200);
        }
        return http.Response(
          jsonEncode({
            'calls': cleared
                ? []
                : [
                    {
                      'name': '@pearl',
                      'target': 'a',
                      'group': false,
                      'started': '2026-12-15T12:10:00Z',
                      'seconds': 0,
                      'outcome': 'missed',
                    },
                    {
                      'name': 'Race night',
                      'target': 'b',
                      'group': true,
                      'started': '2026-12-15T12:00:00Z',
                      'seconds': 72,
                      'outcome': 'outgoing',
                    },
                  ],
          }),
          200,
        );
      }),
    );
    final calls = VoiceController();
    await tester.pumpWidget(
      localizedApp(
        theme: openPakDark(),
        home: VoiceHost(
          controller: calls,
          child: CallHistoryPage(api: api),
        ),
      ),
    );
    await tester.pumpAndSettle();
    Future<void> tap(Finder f) async {
      await tester.tap(f);
      await tester.pumpAndSettle();
    }

    fail = false;
    await tap(find.textContaining('Retry'));
    expect(find.text('Race night'), findsOneWidget);
    await tap(find.text('Missed (1)'));
    expect(find.text('Race night'), findsNothing);
    expect(find.text('@pearl'), findsOneWidget);
    await tap(find.byTooltip('Call back'));
    await tap(find.text('Cancel'));
    expect(checks.single, {'peer': 'a', 'start': false});
    expect(calls.session, isNull);
    await tap(find.byTooltip('Clear history'));
    await tap(find.text('Cancel'));
    expect(cleared, isFalse);
    await tap(find.byTooltip('Clear history'));
    await tap(find.text('Clear history'));
    expect(cleared, isTrue);
    expect(find.textContaining('No '), findsOneWidget);
  });
}
