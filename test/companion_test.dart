import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/console_scan.dart';
import 'package:openpak/dashboard.dart';
import 'package:openpak/open_url.dart';
import 'package:openpak/push.dart';
import 'package:openpak/shell.dart';
import 'package:openpak/theme.dart';
import 'localized.dart';

void main() {
  test('Community notification opens only the fixed inbox', () async {
    final original = openExternalUrl;
    addTearDown(() => openExternalUrl = original);
    final external = <Uri>[], internal = <Uri>[];
    openExternalUrl = (uri) async => external.add(uri);
    await openNotification('community_dm', internal.add);
    await openNotification('https://other.invalid/', internal.add);
    expect(
      external.single.toString(),
      'https://community.openpak.org/channels/@me',
    );
    expect(internal, isEmpty);
    await openNotification('message', internal.add);
    expect(internal.single.host, 'friends');
    openExternalUrl = (_) async => throw StateError('unavailable');
    await openNotification('community_dm', internal.add);
    expect(internal.last.host, 'friends');
    expect(internal, hasLength(2));
  });

  testWidgets(
    'large German text keeps the six destinations accessible on a narrow phone',
    (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final api = OpenPakApi(
        baseUrl: 'https://openpak.test',
        token: 'a',
        client: MockClient((_) async => http.Response('{}', 200)),
      );
      await tester.pumpWidget(
        localizedApp(
          locale: const Locale('de'),
          theme: openPakDark(),
          home: MediaQuery(
            data: const MediaQueryData(
              size: Size(320, 640),
              textScaler: TextScaler.linear(2),
            ),
            child: Shell(api: api, onSignedOut: () async {}),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(NavigationDestination), findsNWidgets(6));
      expect(find.byTooltip('Einladungen'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('A call notification opens history without starting audio', (
    tester,
  ) async {
    final requests = <String>[];
    final api = OpenPakApi(
      baseUrl: 'https://openpak.test',
      token: 'a',
      client: MockClient((req) async {
        if (req.url.path.contains('/voice/')) {
          requests.add('${req.method} ${req.url.path}');
        }
        return http.Response('{"calls":[]}', 200);
      }),
    );
    final key = GlobalKey<ShellState>();
    await tester.pumpWidget(
      localizedApp(
        theme: openPakDark(),
        home: Shell(key: key, api: api, onSignedOut: () async {}),
      ),
    );
    await tester.pumpAndSettle();
    key.currentState!.openLink(notificationRoute('call')!);
    await tester.pumpAndSettle();
    expect(find.text('No recent calls'), findsOneWidget);
    expect(requests, ['GET /api/v1/me/voice/history']);
  });

  setUp(() => FlutterSecureStorage.setMockInitialValues({}));
  test('scanner accepts only linking codes and cannot follow URLs', () {
    expect(consoleCode(' qxzp-7k2m '), 'QXZP-7K2M');
    expect(consoleCode('24829'), '24829');
    expect(consoleCode('123456'), '123456');
    for (final raw in [
      '00000',
      'https://openpak.org/',
      'openpak://profile',
      '',
      null,
    ]) {
      expect(consoleCode(raw), isNull);
    }
  });
  test('links and notifications target only supported read-only screens', () {
    expect(destinationFor(Uri.parse('openpak://profile')), 5);
    expect(destinationFor(Uri.parse('openpak://titles/29')), 3);
    expect(destinationFor(notificationRoute('invitation')!), 2);
    expect(destinationFor(notificationRoute('message')!), 1);
    expect(notificationRoute('unknown'), isNull);
    for (final raw in [
      'https://profile',
      'openpak://profile?token=X',
      'openpak://invitations/decline',
      'openpak://calls/answer',
      'openpak://calls?room=abc',
      'openpak://titles/a%2Fb',
      'openpak://user@profile',
    ]) {
      expect(destinationFor(Uri.parse(raw)), isNull);
    }
  });
  test(
    'offline copy is bounded, expires, and cannot follow a new session',
    () async {
      final api = OpenPakApi(baseUrl: 'https://openpak.test', token: 'one');
      final cache = OverviewCache(api);
      await cache.save(cache.owner, {'friends': List.filled(120, 'A')});
      expect((await cache.read())['friends'], hasLength(100));
      api.token = 'two';
      expect(await cache.read(), isEmpty);
      await cache.storage.write(
        key: OverviewCache.key,
        value: jsonEncode({
          'owner': cache.owner,
          'items': {
            'games': {
              'time': 0,
              'values': ['old'],
            },
          },
        }),
      );
      expect(await cache.read(), isEmpty);
      await cache.save(cache.owner, {
        'profile': ['B'],
      });
      await OverviewCache.clear();
      expect(await cache.read(), isEmpty);
    },
  );
  testWidgets(
    'dashboard shows live counts, retries tabs, and keeps cached data separate from live status',
    (tester) async {
      var offline = false;
      var inbox = 0;
      final api = OpenPakApi(
        baseUrl: 'https://openpak.test',
        token: 'a',
        client: MockClient((req) async {
          if (offline) throw http.ClientException('offline');
          final path = req.url.path;
          if (path.endsWith('/invitations')) inbox++;
          final data = switch (path) {
            '/api/v1/me' => {
              'account_id': 'a',
              'display_name': 'Leia',
              'email': 'private@example.com',
            },
            '/api/v1/me/friends' => {
              'friends': [
                {'display_name': 'Han', 'online': true},
              ],
            },
            '/api/v1/me/invitations' => {'invitations': []},
            '/api/v1/me/activity' => {
              'titles': [
                {'title': 'Game A'},
              ],
            },
            '/api/v1/requests' => {
              'items': [
                {'id': '7', 'kind': 'title', 'name': 'Game B'},
              ],
            },
            '/api/v1/me/saves' => {
              'usage': {'allowance': 1024},
            },
            _ => <String, dynamic>{},
          };
          return http.Response(
            jsonEncode(data),
            200,
            headers: {'content-type': 'application/json'},
          );
        }),
      );
      final key = GlobalKey<ShellState>();
      await tester.pumpWidget(
        localizedApp(
          theme: openPakLight(),
          home: Shell(key: key, api: api, onSignedOut: () async {}),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Leia'), findsOneWidget);
      expect(find.text('1 online'), findsOneWidget);
      expect(find.text('Game A'), findsOneWidget);
      expect(
        await const FlutterSecureStorage().read(key: OverviewCache.key),
        isNot(contains('private@example.com')),
      );
      key.currentState!.select(2);
      await tester.pumpAndSettle();
      key.currentState!.select(2);
      await tester.pumpAndSettle();
      expect(inbox, 3);
      offline = true;
      key.currentState!.select(0);
      await tester.pumpAndSettle();
      expect(find.textContaining('Offline copy'), findsWidgets);
      expect(find.text('1 online'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
}
