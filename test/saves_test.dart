import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/saves_page.dart';
import 'package:openpak/theme.dart';

import 'localized.dart';

http.Response _json(Object body) => http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json'});

void main() {
  test('platformConsole names the console behind an emulator', () {
    expect(platformConsole('citron'), 'Switch');
    expect(platformConsole('harbor'), 'Switch');
    expect(platformConsole('switch'), 'Switch');
    expect(platformConsole('Wii'), 'Wii');
    expect(platformConsole('ps2'), 'ps2');
  });

  testWidgets('empty saves copy matches Switch/Harbor Save Data Cloud policy and surfaces 422 storage test errors', (
    tester,
  ) async {
    final api = OpenPakApi(
      baseUrl: 'http://x',
      token: 't',
      client: MockClient((req) async {
        if (req.method == 'PUT' && req.url.path == '/api/v1/me/saves/storage') {
          return http.Response(
            jsonEncode({'error': 'storage_test_failed', 'detail': 'write: access denied'}),
            422,
            headers: {'content-type': 'application/json'},
          );
        }
        return switch (req.url.path) {
          '/api/v1/me/saves' => _json({'saves': [], 'usage': {'allowance_used': 0, 'allowance': 1 << 20}}),
          '/api/v1/me/saves/storage/kinds' => _json({'s3': true}),
          _ => _json({'connected': false}),
        };
      }),
    );
    await tester.pumpWidget(localizedApp(theme: openPakLight(), home: Scaffold(body: SavesPage(api: api))));
    await tester.pumpAndSettle();

    expect(
      find.text('No backups yet. A Switch or Harbor backs up from its Save Data Cloud screen.'),
      findsOneWidget,
    );

    final adv = find.byType(ExpansionTile);
    await tester.scrollUntilVisible(adv, 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(adv);
    await tester.pumpAndSettle();

    final webdav = find.text('WebDAV');
    await tester.scrollUntilVisible(webdav, 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(webdav);
    await tester.pumpAndSettle();

    final fields = find.byType(TextField);
    await tester.enterText(fields.at(0), 'https://dav.example/files');
    await tester.enterText(fields.at(1), 'alice');
    await tester.enterText(fields.at(2), 'secret');
    await tester.pump();
    await tester.tap(find.text('Test and save'));
    await tester.pumpAndSettle();

    expect(find.text('Storage was not saved: write: access denied'), findsOneWidget);
  });

  testWidgets('the website order: usage, the saves by game, then storage; the filter narrows', (tester) async {
    final calls = <String>[];
    final api = OpenPakApi(
      baseUrl: 'http://x',
      token: 't',
      client: MockClient((req) async {
        if (req.method != 'GET') {
          calls.add('${req.method} ${req.url.path}');
          return http.Response('', 204);
        }
        return switch (req.url.path) {
          '/api/v1/me/saves' => _json({
            'saves': [
              for (final (p, id) in [('citron', '0100ABCD00001000'), ('wii', 'RMCP01')])
                {
                  'platform': p,
                  'title_id': id,
                  if (p == 'citron') 'name': 'Mario Kart 8 Deluxe',
                  if (p == 'citron') 'icon': '/titles/icon/$id',
                  'versions': [
                    {'id': 1, 'number': 2, 'size': 2048, 'conflict': p == 'wii', 'created_at': '2026-09-01T10:00:00Z'},
                    {'id': 9, 'number': 1, 'size': 1024, 'created_at': '2026-08-01T10:00:00Z'},
                  ],
                },
            ],
            'usage': {'allowance_used': 950, 'allowance': 1000},
          }),
          '/api/v1/me/saves/storage/kinds' => _json({'s3': true}),
          _ => _json({'connected': false}),
        };
      }),
    );
    await tester.pumpWidget(
      localizedApp(
        theme: openPakLight(),
        home: SavesPage(api: api),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('95%'), findsOneWidget);
    expect(find.text('Showing 2 / 2'), findsOneWidget);
    expect(find.text('Conflict'), findsOneWidget);
    expect(find.text('Mario Kart 8 Deluxe'), findsOneWidget);
    expect(find.text('RMCP01'), findsOneWidget); // no name: the id

    // Picking an older version restores it; delete asks first, then acts on the current one.
    await tester.tap(find.textContaining('Version 2').first);
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('Version 1').last);
    await tester.pumpAndSettle();
    expect(calls, ['POST /api/v1/me/saves/versions/9/restore']);
    tester.widget<IconButton>(find.widgetWithIcon(IconButton, Icons.delete_outline).first).onPressed!();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(calls.last, 'DELETE /api/v1/me/saves/versions/1');

    await tester.enterText(find.byType(TextField), 'rmc');
    await tester.pump();
    expect(find.text('Showing 1 / 2'), findsOneWidget);
    expect(find.text('Mario Kart 8 Deluxe'), findsNothing);
  });

  testWidgets('connected storage offers to move the saves still in the allowance', (tester) async {
    final calls = <String>[];
    final api = OpenPakApi(
      baseUrl: 'http://x',
      token: 't',
      client: MockClient((req) async {
        if (req.method != 'GET') {
          calls.add('${req.method} ${req.url.path}');
          return http.Response(jsonEncode({'move_state': 'moving'}), 202);
        }
        return switch (req.url.path) {
          '/api/v1/me/saves' => _json({'saves': [], 'usage': {'allowance_used': 2048, 'allowance': 1 << 20}}),
          '/api/v1/me/saves/storage/kinds' => _json({'s3': true}),
          _ => _json({
            'connected': true,
            'kind': 'webdav',
            'url': 'https://dav.example',
            'last_test_ok': true,
            'move_state': 'moving',
            'usage': {'allowance_used': 2048},
          }),
        };
      }),
    );
    await tester.pumpWidget(localizedApp(theme: openPakLight(), home: SavesPage(api: api)));
    await tester.pumpAndSettle();
    expect(find.text('Move: moving'), findsOneWidget);
    final move = find.text('Move my saves here (2 kB)');
    await tester.scrollUntilVisible(move, 200, scrollable: find.byType(Scrollable).first);
    await tester.tap(move);
    await tester.pumpAndSettle();
    expect(calls, ['POST /api/v1/me/saves/storage/move']);
  });
}
