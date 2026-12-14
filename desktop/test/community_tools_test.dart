import 'package:community/shared/player_avatar.dart';
import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:community/main.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/community_page.dart';
import 'package:community/shared/staff_panel.dart';
import 'package:community/shared/lobbies.dart';

void main() {
  testWidgets(
    'Public channel uses OpenVerse and earlier messages remain readable',
    (tester) async {
      final commands = StreamController<String>.broadcast();
      addTearDown(commands.close);
      final calls = <Map>[];
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          if (req.method != 'POST') return http.Response('{}', 200);
          final cmd = jsonDecode(req.body);
          if (req.url.path.endsWith('/community/verse')) {
            calls.add(cmd);
            return http.Response(
              '{"posts":[],"writable":true,"rules":true}',
              200,
            );
          }
          return http.Response(
            jsonEncode({
              'channel': cmd['channel'],
              'channels': [
                {'name': 'updates', 'history': true},
                {
                  'name': 'english',
                  'history': true,
                  'private': false,
                  'write': false,
                  'verse_url': 'https://verse.openpak.org/communities/123',
                },
              ],
              'posts': [
                {'id': 1, 'author': 'other', 'body': 'Earlier sample'},
              ],
              'roles': [],
            }),
            200,
          );
        }),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: desktopTheme(),
          home: CommunityPage(
            api: api,
            commands: commands.stream,
            sidebar: (_, _, _) => const SizedBox(width: 234),
          ),
        ),
      );
      await tester.pumpAndSettle();
      commands.add('room/english');
      await tester.pumpAndSettle();
      expect(find.text('Earlier sample'), findsNothing);
      await tester.tap(find.text('New post'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Room example');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Post to OpenVerse'));
      await tester.pumpAndSettle();
      expect(calls.map((m) => m['action']), ['fresh', 'post', 'fresh']);
      expect(
        calls.every((m) => m['channel'] == 'english' && !m.containsKey('game')),
        isTrue,
      );
      await tester.tap(find.text('Earlier messages'));
      await tester.pumpAndSettle();
      expect(find.text('Earlier sample'), findsOneWidget);
      expect(find.text('New post'), findsNothing);
    },
  );

  test('Lobby covers resolve even without the voting catalogue', () {
    expect(lobbyCover('ASTRONEER', []), '/titles/icon/0100E63013E60000');
    expect(
      lobbyCover('TMNT: Shredder’s Revenge', []),
      '/titles/icon/0100FE701475A000',
    );
    expect(
      lobbyCover("TMNT: Shredder's Revenge", []),
      '/titles/icon/0100FE701475A000',
    );
    expect(lobbyCover('Other', []), isNull);
  });
  testWidgets(
    'OpenVerse profile requests friendship using only the verified handle',
    (tester) async {
      Map? sent;
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          expect(req.url.path, endsWith('/me/friends/requests'));
          sent = jsonDecode(req.body);
          return http.Response('{}', 200);
        }),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: desktopTheme(),
          home: Scaffold(
            body: Center(
              child: PlayerAvatar(
                api: api,
                name: '',
                lookup: () async => {
                  'handle': 'player',
                  'relationship': 'none',
                  'display_name': 'Private name',
                },
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.byType(PlayerAvatar));
      await tester.pumpAndSettle();
      expect(find.text('@player'), findsOneWidget);
      expect(find.text('Private name'), findsNothing);
      await tester.tap(find.text('Add friend'));
      await tester.pumpAndSettle();
      expect(sent, {'kind': 'handle', 'friend_code': 'player'});
    },
  );
  testWidgets(
    'Empty help, latest at bottom, share a link and follow the original',
    (tester) async {
      tester.view.physicalSize = const Size(941, 510);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final commands = StreamController<String>.broadcast();
      addTearDown(commands.close);
      final calls = <Map>[];
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          if (req.method != 'POST') return http.Response('{}', 200);
          final cmd = jsonDecode(req.body);
          calls.add(cmd);
          final ch = cmd['channel'];
          return http.Response(
            jsonEncode({
              'channel': ch,
              'roles': [],
              'channels': [
                for (final n in ['updates', 'ayuda', 'english'])
                  {'name': n, 'history': true, 'write': n != 'updates'},
              ],
              'posts': ch == 'english'
                  ? [
                      for (int i = 1; i <= 20; i++)
                        {'author': 'abcd', 'id': i, 'body': 'Post $i'},
                    ]
                  : ch == 'ayuda' && calls.any((c) => c['action'] == 'send')
                  ? [
                      {'author': 'abcd', 'id': 22, 'body': 'openpak://post/20'},
                    ]
                  : [],
              'previews': {
                '20': {
                  'id': 20,
                  'excerpt': 'Preview of original',
                  'channel': 'english',
                },
              },
            }),
            200,
          );
        }),
      );
      await tester.pumpWidget(
        MaterialApp(
          theme: desktopTheme(),
          home: CommunityPage(
            api: api,
            commands: commands.stream,
            sidebar: (_, _, _) => const SizedBox(width: 234),
          ),
        ),
      );
      await tester.pumpAndSettle();
      commands.add('room/ayuda');
      await tester.pumpAndSettle();
      expect(find.byTooltip('Room size'), findsNothing);
      expect(find.text('Pregúntanos en español.'), findsOneWidget);
      for (final size in [const Size(941, 510), const Size(550, 510)]) {
        tester.view.physicalSize = size;
        await tester.pumpAndSettle();
        expect(
          tester.getCenter(find.byKey(const ValueKey('empty-conversation'))).dx,
          closeTo((size.width + 235) / 2, 1),
        );
        expect(tester.takeException(), isNull);
      }
      tester.view.physicalSize = const Size(941, 510);
      commands.add('room/english');
      await tester.pumpAndSettle();
      expect(find.text('Post 20').hitTestable(), findsOneWidget);
      expect(
        tester.getCenter(find.text('Post 20')).dy,
        greaterThan(tester.getCenter(find.text('Post 19')).dy),
      );
      await tester.tap(find.text('Share').first);
      await tester.pumpAndSettle();
      await tester.tap(find.byType(DropdownButton<String>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('#ayuda').last);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Share'));
      await tester.pumpAndSettle();
      expect(calls.last['body'], 'openpak://post/20');
      commands.add('room/ayuda');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Preview of original'));
      await tester.pumpAndSettle();
      expect(calls.last['before'], 21);
      expect(find.text('Post 20'), findsOneWidget);
    },
  );
  testWidgets('Pakka drafts require review, T3 must be confirmed', (
    tester,
  ) async {
    final actions = <String>[];
    final api = OpenPakApi(
      baseUrl: 'https://test.invalid',
      client: MockClient((req) async {
        final cmd = jsonDecode(req.body);
        actions.add(cmd['action']);
        return http.Response(
          jsonEncode({
            'tickets': [
              {'id': 1, 'subject': 'Help', 'category': 'Setup'},
            ],
            'ticket': {
              'subject': 'Help',
              'status': 'open',
              'category': 'Setup',
            },
            'messages': [],
            'result': 'Test draft',
          }),
          200,
        );
      }),
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ListView(
            children: [
              StaffPanel(
                tool: 'tickets',
                admin: true,
                api: api,
                channels: const [],
                review: (_) {},
              ),
            ],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    for (final label in [
      '#1  Help',
      'Draft with Pakka',
      'Open T3 Code thread',
      'Cancel',
    ]) {
      await tester.tap(find.text(label));
      await tester.pumpAndSettle();
    }
    expect(actions, ['list', 'view', 'draft']);
    expect(find.text('Test draft'), findsOneWidget);
    await tester.tap(find.text('Send reply'));
    await tester.pumpAndSettle();
    expect(actions, ['list', 'view', 'draft', 'reply', 'view']);
  });
  testWidgets('Public lobby expands into a roster', (tester) async {
    int refreshes = 0;
    final api = OpenPakApi(
      baseUrl: 'https://test.invalid',
      client: MockClient((req) async {
        if (req.url.path.endsWith('/community/lobbies')) {
          return http.Response(
            jsonEncode({
              'games': [
                if (refreshes++ == 0)
                  {
                    'title': 'ARMS',
                    'rooms': [
                      {
                        'players': ['self', ''],
                        'capacity': 4,
                      },
                      {
                        'private': true,
                        'players': ['', ''],
                        'capacity': 2,
                      },
                    ],
                    'available': true,
                  },
                if (refreshes < 3)
                  {'title': 'Empty', 'rooms': [], 'available': true},
                {'title': 'Splatoon 2', 'available': false},
              ],
            }),
            200,
          );
        }
        if (req.method == 'GET') return http.Response('{"friends":[]}', 200);
        return http.Response(
          jsonEncode({
            'channels': [
              {'name': 'mario-kart', 'write': true},
            ],
            'lobbies': [
              {
                'id': 2,
                'channel': 'mario-kart',
                'host': 'aaaa',
                'members': ['aaaa', 'bbbb'],
                'body': 'Worldwide race',
                'capacity': 12,
                'count': 2,
                'expires': '2026-12-25T10:00:00Z',
              },
            ],
          }),
          200,
        );
      }),
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: desktopTheme(),
        home: Lobbies(api: api, catalogue: Future.value([])),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Worldwide race'), findsNothing);
    expect(find.text('Splatoon 2'), findsNothing);
    expect(find.text('Empty'), findsNothing);
    expect(find.text('ARMS'), findsOneWidget);
    expect(find.text('Private'), findsOneWidget);
    await tester.tap(find.text('Lobby 2'));
    await tester.pumpAndSettle();
    expect(
      find.text('Player identities and join codes are hidden.'),
      findsOneWidget,
    );
    await tester.tap(find.text('Lobby 2'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lobby 1'));
    await tester.pumpAndSettle();
    expect(find.text('Player 2'), findsOneWidget);
    expect(find.text('You'), findsOneWidget);
    await tester.tap(find.byTooltip('Refresh lobbies'));
    await tester.pumpAndSettle();
    expect(find.text('ARMS'), findsNothing);
    expect(find.text('No active lobbies'), findsOneWidget);
    await tester.tap(find.byTooltip('Refresh lobbies'));
    await tester.pumpAndSettle();
    expect(
      find.text('Game servers unavailable. Refresh to retry.'),
      findsOneWidget,
    );
    await tester.tap(find.text('Community groups'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Worldwide race'));
    await tester.pumpAndSettle();
    expect(find.text('Host'), findsOneWidget);
    expect(find.text('Player bbbb'), findsOneWidget);
    expect(find.text('Join lobby'), findsOneWidget);
  });
}
