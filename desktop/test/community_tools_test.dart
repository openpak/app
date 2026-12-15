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
      await tester.tap(find.byTooltip('Earlier messages'));
      await tester.pumpAndSettle();
      expect(find.text('Earlier sample'), findsOneWidget);
      expect(find.byTooltip('Back to OpenVerse'), findsOneWidget);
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
  testWidgets('Staff sees failures only and clears activity on revocation', (
    tester,
  ) async {
    bool denied = false;
    final api = OpenPakApi(
      baseUrl: 'https://test.invalid',
      client: MockClient((req) async {
        if (req.url.path == '/api/status') {
          return http.Response(
            jsonEncode({
              'Total': 2,
              'Down': 1,
              'Generated': '10:00 UTC',
              'Networks': [
                {
                  'Title': 'Shared services',
                  'Cats': [
                    {
                      'Title': 'Core',
                      'Rows': [
                        {
                          'Name': 'Database connections',
                          'Up': false,
                          'Latency': '28 ms',
                          'Checked': 'now',
                        },
                        {'Name': 'Cloud saves', 'Up': true},
                      ],
                    },
                  ],
                },
              ],
            }),
            200,
          );
        }
        if (denied) return http.Response('{}', 403);
        return http.Response(
          jsonEncode({
            'events': [
              {
                'at': '2026-12-14T10:00:00Z',
                'kind': 'error',
                'message': 'Example reported an error',
              },
            ],
          }),
          200,
        );
      }),
    );
    for (final tool in ['alerts', 'logs']) {
      await tester.pumpWidget(
        MaterialApp(
          theme: desktopTheme(),
          home: Scaffold(
            body: StaffPanel(
              key: ValueKey(tool),
              api: api,
              tool: tool,
              channels: const [],
              admin: false,
              review: (_) {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      if (tool == 'alerts') {
        expect(find.text('Database connections'), findsOneWidget);
        expect(find.text('Cloud saves'), findsNothing);
      } else {
        expect(find.text('Example reported an error'), findsOneWidget);
        denied = true;
        await tester.tap(find.byTooltip('Refresh activity'));
        await tester.pumpAndSettle();
        expect(find.text('Example reported an error'), findsNothing);
        expect(find.textContaining('Unable to load'), findsOneWidget);
      }
    }
    await tester.pumpWidget(const SizedBox());
  });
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
              'creator': {'handle': 'player1'},
              'subject': 'Help',
              'status': 'open',
              'category': 'Setup',
            },
            'messages': [
              {
                'id': 10,
                'from': 'player',
                'body': '**Example issue** with `setup`',
                'attachment': {'name': 'capture.jpg'},
              },
              {'from': 'staff', 'body': 'Try this solution.'},
            ],
            'result': 'Test draft',
          }),
          200,
        );
      }),
    );
    tester.view.physicalSize = const Size(675, 920);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: desktopTheme(),
        home: Scaffold(
          body: StaffPanel(
            tool: 'tickets',
            admin: true,
            api: api,
            channels: const [],
            review: (_) {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('#1  Help'));
    await tester.pumpAndSettle();
    expect(find.text('@player1'), findsOneWidget);
    expect(find.text('Pakka'), findsOneWidget);
    expect(find.text('Reply as Pakka'), findsOneWidget);
    expect(tester.getBottomLeft(find.text('Send reply')).dy, greaterThan(830));
    for (final size in [const Size(320, 640), const Size(675, 920)]) {
      tester.view.physicalSize = size;
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    }
    for (final label in ['Draft with Pakka', 'Open T3 Code thread', 'Cancel']) {
      await tester.tap(find.text(label));
      await tester.pumpAndSettle();
    }
    expect(find.text('capture.jpg'), findsOneWidget);
    expect(actions, ['list', 'view', 'draft']);
    expect(find.text('Test draft'), findsOneWidget);
    await tester.tap(find.text('Send reply'));
    await tester.pumpAndSettle();
    expect(actions, ['list', 'view', 'draft', 'reply', 'view']);
  });
  testWidgets('Lobby polling recovers from timeout and ignores late replies', (
    tester,
  ) async {
    final stuck = Completer<http.Response>();
    int attempts = 0;
    final api = OpenPakApi(
      baseUrl: 'https://test.invalid',
      client: MockClient((req) async {
        final path = req.url.path;
        if (path.endsWith('/community/lobbies') && attempts++ == 0) {
          return stuck.future;
        }
        if (path.endsWith('/community/lobbies')) {
          return http.Response(
            '{"games":[{"title":"Mario Kart 8 Deluxe","available":true,"rooms":[{"private":true,"capacity":12,"players":[""]}]}]}',
            200,
          );
        }
        return http.Response('{"channels":[],"lobbies":[],"friends":[]}', 200);
      }),
    );
    final pulse = LobbyPulse();
    await tester.pumpWidget(
      MaterialApp(
        theme: desktopTheme(),
        home: Lobbies(api: api, catalogue: Future.value([]), pulse: pulse),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 12));
    await tester.pumpAndSettle();
    expect(find.textContaining('Game servers unavailable'), findsOneWidget);
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(pulse.value, 1);
    expect(find.text('1 / 12'), findsOneWidget);
    stuck.complete(http.Response('{"games":[]}', 200));
    await tester.pumpAndSettle();
    expect(pulse.value, 1);
    await tester.pumpWidget(const SizedBox());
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
    expect(find.text('Restricted'), findsOneWidget);
    expect(find.text('Invite only'), findsNothing);
    expect(find.text('2 / 4'), findsOneWidget);
    expect(find.text('2 / 2'), findsOneWidget);
    expect(
      find.ancestor(
        of: find.text('Lobby 2'),
        matching: find.byType(ExpansionTile),
      ),
      findsNothing,
    );
    await tester.tap(find.text('Lobby 1'));
    await tester.pumpAndSettle();
    expect(find.text('Player 2'), findsOneWidget);
    expect(find.text('You'), findsOneWidget);
    await tester.pump(const Duration(seconds: 5));
    expect(refreshes, 2);
    await tester.pumpAndSettle();
    expect(find.text('ARMS'), findsNothing);
    expect(find.text('No active lobbies'), findsOneWidget);
    expect(find.textContaining('Last occupied room seen at'), findsOneWidget);
    expect(find.text('0 active rooms'), findsOneWidget);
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
    expect(find.text('Player 2'), findsOneWidget);
    expect(find.text('Join lobby'), findsOneWidget);
  });
  for (final width in [714.0, 360.0]) {
    testWidgets(
      'Single restricted lobby at $width hides roster and duplicate heading',
      (tester) async {
        tester.view.physicalSize = Size(width, 600);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        final api = OpenPakApi(
          baseUrl: 'https://test.invalid',
          client: MockClient((req) async {
            if (req.url.path.endsWith('/community/lobbies')) {
              return http.Response(
                jsonEncode({
                  'games': [
                    {
                      'title': 'Mario Kart 8 Deluxe',
                      'available': true,
                      'rooms': [
                        {
                          'private': true,
                          'capacity': 12,
                          'players': ['hidden-peer'],
                        },
                      ],
                    },
                    {
                      'title': 'Super Smash Bros. Ultimate',
                      'available': true,
                      'rooms': [
                        {
                          'capacity': 4,
                          'players': ['', ''],
                        },
                      ],
                    },
                  ],
                }),
                200,
              );
            }
            return http.Response(
              '{"channels":[],"lobbies":[],"friends":[]}',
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
        expect(find.text('2 active rooms'), findsOneWidget);
        expect(find.textContaining('2/2 servers · Checked'), findsOneWidget);
        expect(find.text('Mario Kart 8 Deluxe'), findsOneWidget);
        expect(find.text('Lobby 1'), findsNothing);
        expect(find.text('1 / 12'), findsOneWidget);
        expect(find.text('Restricted'), findsOneWidget);
        expect(find.text('hidden-peer'), findsNothing);
        expect(find.text('Invite only'), findsNothing);
        expect(find.text('Player 2'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }
  for (final width in [360.0, 720.0]) {
    testWidgets('Host by game and console, see handles and leave at $width', (
      tester,
    ) async {
      tester.view.physicalSize = Size(width, 690);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      Map? sent;
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          final path = req.url.path;
          if (path.endsWith('/community/lobbies')) {
            return http.Response('{"games":[]}', 200);
          }
          if (path.endsWith('/profile')) {
            return http.Response('{"handle":"nova"}', 200);
          }
          if (!path.endsWith('/community')) {
            return http.Response('{"friends":[]}', 200);
          }
          final data = jsonDecode(req.body);
          if (data['action'] == 'host_lobby' || data['action'] == 'leave') {
            sent = data;
          }
          return http.Response(
            jsonEncode({
              'channels': [
                for (final slug in ['vita', 'ps2'])
                  {
                    'name': slug,
                    'category': 'platforms',
                    'group_write': true,
                    'write': false,
                  },
              ],
              'lobbies': [
                if (sent?['action'] == 'host_lobby')
                  {
                    'id': 9,
                    'channel': 'vita',
                    'body': sent!['body'],
                    'count': 1,
                    'capacity': 4,
                    'members': ['secret-id'],
                    'host': 'secret-id',
                    'expires': '2026-12-25T10:00:00Z',
                    'joined': true,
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
          home: Lobbies(
            api: api,
            catalogue: Future.value([
              for (final console in ['PS2', 'Vita'])
                CatalogItem(
                  id: console,
                  kind: 'title',
                  name: 'Test Racer',
                  console: console,
                ),
              CatalogItem(
                id: '3',
                kind: 'title',
                name: 'Other Game',
                console: 'Vita',
              ),
            ]),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Community groups'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Host lobby'));
      await tester.pumpAndSettle();
      expect(find.text('Test Racer'), findsNWidgets(2));
      await tester.tap(find.text('All consoles'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Vita').last);
      await tester.pumpAndSettle();
      await tester.enterText(
        find.descendant(
          of: find.byType(Dialog),
          matching: find.byType(EditableText),
        ),
        'racer',
      );
      await tester.pumpAndSettle();
      expect(find.text('Test Racer'), findsOneWidget);
      expect(find.text('Other Game'), findsNothing);
      await tester.tap(find.text('Test Racer'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.descendant(
          of: find.byType(Dialog),
          matching: find.byType(EditableText),
        ),
        'Time trial',
      );
      await tester.tap(find.text('Host lobby'));
      await tester.pumpAndSettle();
      expect(sent?['channel'], 'vita');
      expect(sent?['body'], 'Test Racer · Time trial');
      expect(sent?['capacity'], 4);
      expect(find.text('@nova'), findsOneWidget);
      expect(find.text('Time trial'), findsOneWidget);
      expect(find.textContaining('secret-id'), findsNothing);
      await tester.tap(find.text('Leave lobby'));
      await tester.pumpAndSettle();
      expect(sent?['action'], 'leave');
      expect(find.text('No active Community groups'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
