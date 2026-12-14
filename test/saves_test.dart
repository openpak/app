import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/saves_page.dart';
import 'package:openpak/theme.dart';

import 'localized.dart';

http.Response _json(Object body) => http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json'});

void main() {
  for (final cancel in [false, true]) {
    testWidgets('pending Nextcloud approval can be ${cancel ? "cancelled" : "retried"}', (tester) async {
      const channel = MethodChannel('plugins.flutter.io/url_launcher');
      final messenger = tester.binding.defaultBinaryMessenger;
      var launches = 0;
      messenger.setMockMethodCallHandler(channel, (call) async {
        launches++;
        return true;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      var starts = 0;
      var polls = 0;
      var loads = 0;
      final api = OpenPakApi(
        baseUrl: 'http://x',
        token: 't',
        client: MockClient((req) async {
          switch (req.url.path.split('/').last) {
            case 'saves':
              loads++;
              return _json({'saves': [], 'usage': {'allowance_used': 0, 'allowance': 1024}});
            case 'kinds':
              return _json({'nextcloud': true});
            case 'start':
              starts++;
              expect(jsonDecode(req.body)['server'], 'https://cloud.example.org');
              return _json({'login_url': 'https://cloud.example.org/login', 'flow_token': 'original'});
            case 'poll':
              expect(jsonDecode(req.body)['flow_token'], 'original');
              return ++polls == 1 ? http.Response('', 202) : _json({});
            default:
              return _json({'connected': false});
          }
        }),
      );
      await tester.pumpWidget(localizedApp(theme: openPakLight(), home: Scaffold(body: SavesPage(api: api))));
      await tester.pumpAndSettle();
      final drive = find.text('Nextcloud');
      await tester.scrollUntilVisible(drive, 200, scrollable: find.byType(Scrollable).first);
      await tester.tap(drive);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, ' https://cloud.example.org ');
      for (var i = 0; i < 2; i++) {
        await tester.tap(find.text('Continue'));
        await tester.pumpAndSettle();
      }
      expect(find.textContaining('Still waiting for approval'), findsOneWidget);
      await tester.tap(find.text(cancel ? 'Cancel' : 'Continue'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);
      expect(starts, 1);
      expect(launches, 1);
      expect(polls, cancel ? 1 : 2);
      expect(loads, cancel ? 1 : 2);
    });
  }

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
          '/api/v1/me/saves/storage/kinds' => _json({'s3': true, 'webdav': true}),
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
          '/api/v1/me/saves/storage/kinds' => _json({'s3': true, 'webdav': true}),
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
          '/api/v1/me/saves/storage/kinds' => _json({'s3': true, 'webdav': true}),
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

  testWidgets('hides S3 and WebDAV when deployment offers automated drives only', (tester) async {
    final api = OpenPakApi(
      baseUrl: 'http://x',
      token: 't',
      client: MockClient((req) async {
        return switch (req.url.path) {
          '/api/v1/me/saves' => _json({'saves': [], 'usage': {'allowance_used': 0, 'allowance': 25 << 20}}),
          '/api/v1/me/saves/storage/kinds' => _json({
            'gdrive': true,
            'onedrive': true,
            'dropbox': true,
            'pcloud': true,
            'nextcloud': true,
            's3': false,
            'webdav': false,
          }),
          _ => _json({'connected': false}),
        };
      }),
    );
    await tester.pumpWidget(localizedApp(theme: openPakLight(), home: Scaffold(body: SavesPage(api: api))));
    await tester.pumpAndSettle();

    expect(find.text('Google Drive'), findsOneWidget);
    expect(find.text('OneDrive'), findsOneWidget);
    expect(find.text('Dropbox'), findsOneWidget);
    expect(find.text('pCloud'), findsOneWidget);
    expect(find.text('Nextcloud'), findsOneWidget);
    expect(find.byType(ExpansionTile), findsNothing);
    expect(find.text('WebDAV'), findsNothing);
  });
}
