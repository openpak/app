import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:community/main.dart';
import 'package:community/shared/voice.dart';
import 'package:community/shared/voice_host.dart';

import 'package:community/shared/player_avatar.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/session.dart';

class TestCall extends VoiceSession {
  TestCall(OpenPakApi api) : super(api, 'TEST');
  @override
  Future<void> start() async {
    connected = true;
    notifyListeners();
  }
}

class MemorySession extends Session {
  String? saved;
  @override
  Future<String?> read() async => saved;
  @override
  Future<void> write(String token) async {
    saved = token;
  }

  @override
  Future<void> clear() async {
    saved = null;
  }
}

void main() {
  testWidgets('Native challenge, channel selection and sign-out without a toolbar', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1100, 760);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final session = MemorySession();
    final calls = <String>[];
    var display = 'My Player';
    var mode = 'online';
    var audience = 'friends';
    bool welcomePending = true;
    final client = MockClient((request) async {
      final path = request.url.path;
      if (path.endsWith('/community/lobbies')) {
        return http.Response(
          '{"games":[{"title":"Mario Kart 8 Deluxe","available":true,"rooms":[{"private":true,"capacity":12,"players":[""]}]}]}',
          200,
        );
      }
      calls.add(path);
      if (path == '/api/v1/token' && request.method == 'POST') {
        return http.Response(
          '{"two_factor_required":true,"challenge":"test"}',
          202,
        );
      }
      if (path == '/api/v1/token/2fa') {
        expect(jsonDecode(request.body)['challenge'], 'test');
        return http.Response('{"token":"test-bearer"}', 200);
      }
      if (path == '/api/v1/me') {
        return http.Response(
          jsonEncode({
            'display_name': display,
            'handle': 'myaccount',
            'account_id': 'me',
            'email': 'me@example.com',
          }),
          200,
        );
      }
      if (path == '/api/v1/me/community/presence') {
        final cmd = jsonDecode(request.body);
        mode = cmd['mode'] ?? mode;
        audience = cmd['audience'] ?? audience;
        return http.Response(
          jsonEncode({
            'mode': mode,
            'audience': audience,
            'members': [
              {
                'account_id': 'a',
                'role': 'admin',
                'handle': 'pilot',
                'status': 'online',
                'game': 'Stardew Valley',
              },
              {
                'account_id': 'b',
                'role': 'member',
                'handle': 'sun',
                'status': 'away',
                'game': 'Hidden A',
              },
              {
                'account_id': 'c',
                'role': 'developer',
                'handle': 'moon',
                'status': 'dnd',
                'game': 'Hidden B',
              },
              {
                'account_id': 'd',
                'role': 'moderator',
                'handle': 'secret',
                'status': 'invisible',
              },
            ],
          }),
          200,
        );
      }
      if (path == '/api/v1/me/profile') {
        display = jsonDecode(request.body)['display_name'];
        return http.Response('{}', 200);
      }
      if (path == '/api/status') {
        expect(request.url.host, 'status.openpak.org');
        expect(request.headers.containsKey('Authorization'), isFalse);
        return http.Response(
          '{"Headline":"Working","Generated":"10:00 UTC","Total":1,"Down":0,"Networks":[{"ID":"web","Title":"Websites","Label":"Operational","State":"ok","Up":1,"Total":1,"Cats":[{"Title":"Public","Rows":[{"Name":"Registration","Up":true,"Latency":"5 ms","Checked":"1 min ago"}]}]}]}',
          200,
        );
      }
      if (path == '/api/v1/me/community/news') {
        return http.Response(
          '{"rules":{"title":"OpenPak community rules","body":"Treat people with respect."},"items":[{"title":"Winter season","body":"First update"},{"title":"Winter news","body":"Second update"}]}',
          200,
        );
      }
      if (path == '/api/v1/me/friends/test-friend/profile') {
        return http.Response(
          '{"handle":"pilot","recent":[{"game":"Kart","minutes":125,"network":"switch"}]}',
          200,
        );
      }
      if (path == '/api/v1/me/friends') {
        return http.Response(
          '{"friends":[{"account_id":"test-friend","display_name":"Taylor"},{"account_id":"second","display_name":"Alex"}]}',
          200,
        );
      }
      if (path == '/api/v1/me/chat-groups') {
        if (jsonDecode(request.body)['action'] == 'history') {
          return http.Response(
            '{"members":["me","test-friend"],"owner":"test-friend","messages":[]}',
            200,
          );
        }
        return http.Response(
          '{"groups":[{"id":"invite","joined":false,"title":"Pending invite"},{"id":"locked","joined":true,"title":"Locked","unavailable":true},{"id":"one","joined":true,"title":"Party","unread":2,"latest":4},{"id":"two","title":"Quiet","joined":true,"muted":true,"unread":5,"latest":10}]}',
          200,
        );
      }
      if (path == '/api/v1/me/chat') {
        return http.Response(
          '{"conversations":[{"peer":"test-friend","unread":7,"newest":{"id":7,"from_account":"test-friend","body":"Hi there"}}]}',
          200,
        );
      }
      if (path == '/api/v1/me/chat/test-friend' && request.method == 'POST') {
        expect(jsonDecode(request.body)['body'], 'Hello');
        calls.add('sent-first-dm');
      }
      if (path == '/api/v1/requests') {
        return http.Response(
          '{"items":[{"name":"Race","console":"Switch","id":17,"verse_url":"https://verse.openpak.org/communities/17"}]}',
          200,
        );
      }
      if (path == '/api/v1/me/community/verse') {
        final data = jsonDecode(request.body);
        if (data['action'] == 'post' &&
            data['body'] == 'Hello Verse' &&
            data['game'] == 17) {
          calls.add('posted');
        }
        return http.Response(
          '{"community":"17","writable":true,"rules":true,"posts":[{"id":"sample","author":"Taylor","body":"Sample feed"}]}',
          200,
        );
      }
      if (path == '/api/v1/me/community/results') {
        final data = jsonDecode(request.body);
        if (data['works'] == true && data['game'] == 17) calls.add('voted');
        return http.Response(
          '{"options":[{"game":17,"name":"Race","console":"Switch","client":"Switch","os":"hardware","works":2,"broken":0},{"game":17,"name":"Race","console":"Switch","client":"Harbor","os":"Linux","works":4,"broken":0},{"game":18,"name":"Match","console":"Wii","client":"Wii U","os":"hardware","works":1,"broken":1}]}',
          200,
        );
      }
      if (path == '/api/v1/me/community') {
        expect(request.headers['Authorization'], 'Bearer test-bearer');
        final channel = jsonDecode(request.body)['channel'];
        if (jsonDecode(request.body)['action'] == 'dismiss_welcome') {
          welcomePending = false;
        }
        return http.Response(
          jsonEncode({
            'channel': channel,
            'welcome': welcomePending && channel == 'updates',
            'roles': [],
            'events': [
              {
                'id': 'demo',
                'game': 'Race',
                'channel': 'english',
                'title': 'Example event',
                'detail': 'regular · turf war · stages 20 / 1',
                'start': DateTime.now()
                    .subtract(const Duration(minutes: 10))
                    .toIso8601String(),
                'end': DateTime.now()
                    .add(const Duration(hours: 2))
                    .toIso8601String(),
              },
            ],
            'channels': [
              {'name': 'updates', 'category': 'start'},
              {'name': 'rules', 'category': 'start', 'history': true},
              {'name': 'status', 'category': 'start'},
              {'name': 'ps3', 'category': 'platforms'},
              {'name': 'welcome', 'category': 'start'},
              for (final slug in [
                'minecraft',
                'openmaker',
                'mario-kart',
                'splatoon',
              ])
                {'name': slug, 'category': 'community'},
              {'name': 'ajuda', 'category': 'support'},
              {'name': 'help', 'category': 'community'},
              {'name': 'ayuda', 'category': 'support'},
              {
                'name': 'english',
                'category': 'chat',
                'write': true,
                'history': true,
              },
            ],
            'posts': [],
          }),
          200,
        );
      }
      return http.Response('{}', 200);
    });
    await tester.pumpWidget(
      Desktop(
        api: OpenPakApi(baseUrl: 'https://test.invalid', client: client),
        session: session,
        prefs: await SharedPreferences.getInstance(),
        useTray: false,
      ),
    );
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, 'player@example.org');
    await tester.enterText(find.byType(TextField).last, 'example');
    await tester.tap(find.text('Sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Two-factor sign-in'), findsOneWidget);
    expect(session.saved, isNull);
    expect(calls, ['/api/v1/token']);
    await tester.enterText(find.byType(TextField), '123456');
    await tester.tap(find.text('Verify'));
    await tester.pumpAndSettle();
    expect(session.saved, 'test-bearer');
    expect(find.byType(AppBar), findsNothing);
    expect(find.text('Updates'), findsWidgets);
    expect(find.text('ADMINS  ·  1'), findsOneWidget);
    expect(find.text('@pilot'), findsOneWidget);
    expect(find.text('Connected · Stardew Valley'), findsOneWidget);
    expect(find.textContaining('Hidden'), findsNothing);
    expect(find.text('@secret'), findsNothing);
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('navigation-scroll')),
        matching: find.widgetWithText(Badge, '1'),
      ),
      findsWidgets,
    );
    await tester.tap(find.text('Help & tickets'));
    await tester.pumpAndSettle();
    expect(find.text('Help'), findsWidgets);
    expect(find.byKey(const ValueKey('navigation-scroll')), findsOneWidget);
    await tester.tap(find.text('Updates').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Read rules'));
    await tester.pumpAndSettle();
    expect(find.text('OpenPak community rules'), findsOneWidget);
    await tester.tap(find.text('Updates').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Got it'));
    await tester.pumpAndSettle();
    expect(welcomePending, isFalse);
    tester.view.physicalSize = const Size(941, 510);
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(find.text('@pilot')).dx, greaterThan(729));
    expect(tester.getTopLeft(find.text('Friends')).dx, lessThan(234));
    for (final key in ['brand-header', 'room-header', 'members-header']) {
      expect(tester.getBottomLeft(find.byKey(ValueKey(key))).dy, 50);
    }
    await tester.tap(find.byTooltip('Collapse navigation'));
    await tester.pumpAndSettle();
    expect(
      (await SharedPreferences.getInstance()).getBool('navigationCollapsed.me'),
      true,
    );
    expect(tester.getTopLeft(find.byKey(const ValueKey('room-header'))).dx, 55);
    expect(find.text('@pilot'), findsOneWidget);
    await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
    await tester.sendKeyEvent(LogicalKeyboardKey.keyK);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
    await tester.pumpAndSettle();
    final finder = find.widgetWithText(
      TextField,
      'Jump to a page, channel, game or @chat',
    );
    expect(finder, findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await tester.pump();
    expect(
      tester
          .widget<ListTile>(find.widgetWithText(ListTile, 'DMs').last)
          .selected,
      isTrue,
    );
    await tester.enterText(finder, '#english');
    await tester.pump();
    expect(find.widgetWithText(ListTile, 'english'), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(finder, findsNothing);
    await tester.tap(find.byTooltip('Close member list'));
    await tester.pumpAndSettle();
    expect(find.text('@pilot'), findsNothing);
    expect(
      tester.getSize(find.byKey(const ValueKey('room-header'))).width,
      886,
    );
    await tester.tap(find.byTooltip('Show members'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Expand navigation'));
    await tester.pumpAndSettle();
    expect(find.text('Friends'), findsOneWidget);
    expect(find.text('@pilot'), findsOneWidget);
    expect(tester.takeException(), isNull);
    tester.view.physicalSize = const Size(1100, 760);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Hide members'));
    await tester.pumpAndSettle();
    expect(find.text('@pilot'), findsNothing);
    await tester.tap(find.byTooltip('Show members'));
    await tester.pumpAndSettle();
    expect(find.text('@pilot'), findsOneWidget);
    await tester.tap(find.byTooltip('Close member list'));
    await tester.pumpAndSettle();
    expect(
      (await SharedPreferences.getInstance()).getBool('members.me'),
      false,
    );
    expect(find.text('START HERE'), findsNothing);
    expect(find.text('welcome'), findsNothing);
    final support = find.text('TROUBLESHOOTING');
    expect(support, findsOneWidget);
    final rooms = [
      'help',
      'ayuda',
      'ajuda',
    ].map((name) => tester.getTopLeft(find.text(name)).dy).toList();
    expect(rooms[0], lessThan(rooms[1]));
    expect(rooms[1], lessThan(rooms[2]));
    await tester.tap(support);
    await tester.pumpAndSettle();
    expect(find.text('ayuda'), findsNothing);
    expect(find.text('Ask Pakka'), findsNothing);
    expect(find.text('@myaccount'), findsOneWidget);
    expect(find.text('OpenSplat'), findsNothing);
    expect(find.text('Example event'), findsNothing);
    await tester.tap(find.byTooltip('Search'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Search #updates'),
      'winter',
    );
    await tester.pump(const Duration(milliseconds: 330));
    await tester.pumpAndSettle();
    expect(find.text('1 / 2'), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(find.text('2 / 2'), findsOneWidget);
    await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
    await tester.pumpAndSettle();
    expect(find.text('1 / 2'), findsOneWidget);
    await tester.tap(find.byTooltip('Next match'));
    await tester.pumpAndSettle();
    expect(find.text('2 / 2'), findsOneWidget);
    await tester.tap(find.byTooltip('Previous match'));
    await tester.pumpAndSettle();
    expect(find.text('1 / 2'), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(find.byTooltip('Close search'), findsNothing);
    await tester.tap(find.byTooltip(RegExp('Quick switcher')));
    await tester.pumpAndSettle();
    await tester.enterText(finder, '@');
    await tester.pumpAndSettle();
    expect(find.text('Pending invite'), findsNothing);
    expect(find.text('Locked'), findsNothing);
    expect(find.text('Party'), findsOneWidget);
    await tester.enterText(finder, '@tay');
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(find.widgetWithText(TextField, 'Message'), findsOneWidget);
    expect(find.text('english'), findsOneWidget);
    await tester.tap(find.byTooltip(RegExp('Quick switcher')));
    await tester.pumpAndSettle();
    await tester.enterText(finder, '@party');
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(find.widgetWithText(TextField, 'Message group'), findsOneWidget);
    await tester.tap(find.byTooltip(RegExp('Quick switcher')));
    await tester.pumpAndSettle();
    await tester.enterText(finder, 'rules');
    await tester.pump();
    await tester.sendKeyEvent(LogicalKeyboardKey.enter);
    await tester.pumpAndSettle();
    expect(finder, findsNothing);
    await tester.pumpAndSettle();
    expect(find.text('OpenPak community rules'), findsOneWidget);
    await tester.tap(find.text('Status'));
    await tester.pumpAndSettle();
    expect(find.text('Network status'), findsOneWidget);
    final controller = tester
        .widget<VoiceStrip>(find.byType(VoiceStrip))
        .controller;
    final call = TestCall(OpenPakApi(baseUrl: 'https://example.test'));
    await controller.join(call);
    await tester.pumpAndSettle();
    await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
    await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
    await tester.sendKeyEvent(LogicalKeyboardKey.keyD);
    await tester.pumpAndSettle();
    expect(call.deafened, isTrue);
    expect(controller.muted!.value, isTrue);
    await tester.sendKeyEvent(LogicalKeyboardKey.keyM);
    await tester.pumpAndSettle();
    expect(call.deafened, isFalse);
    expect(controller.muted!.value, isFalse);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    controller.selectTalkKey('F8');
    await tester.pumpAndSettle();
    expect(find.text('Hold F8 to talk'), findsOneWidget);
    expect(call.muted, isTrue);
    await tester.sendKeyDownEvent(LogicalKeyboardKey.f8);
    await tester.pump();
    expect(call.muted, isFalse);
    expect(find.text('Transmitting · F8'), findsOneWidget);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.f8);
    expect(call.muted, isTrue);
    await tester.sendKeyDownEvent(LogicalKeyboardKey.f8);
    controller.didChangeAppLifecycleState(AppLifecycleState.inactive);
    expect(call.muted, isTrue);
    await tester.sendKeyRepeatEvent(LogicalKeyboardKey.f8);
    expect(call.muted, isTrue);
    await tester.sendKeyUpEvent(LogicalKeyboardKey.f8);
    await controller.leave();
    controller.selectTalkKey(null);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Websites'));
    await tester.pumpAndSettle();
    expect(find.text('Registration'), findsOneWidget);
    await tester.tap(find.text('Updates'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Mute microphone'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Unmute microphone'), findsOneWidget);
    await tester.tap(find.byTooltip('My profile'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Edit profile'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Display name'),
      'New Player',
    );
    await tester.tap(find.text('Save changes'));
    await tester.pumpAndSettle();
    expect(find.text('New Player'), findsWidgets);
    await tester.tap(find.byTooltip('Close preferences'));
    await tester.pumpAndSettle();
    expect(
      tester.getBottomLeft(find.byKey(const ValueKey('brand-header'))).dy,
      tester.getBottomLeft(find.byKey(const ValueKey('room-header'))).dy,
    );
    expect(find.text('Friends'), findsOneWidget);
    expect(find.text('DMs'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(Badge, '9'), findsOneWidget);
    await tester.tap(find.text('DMs'));
    await tester.pumpAndSettle();
    expect(find.text('english'), findsOneWidget);
    await tester.tap(find.text('New message'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Search friends'),
      'tay',
    );
    await tester.pumpAndSettle();
    expect(find.text('Alex'), findsNothing);
    expect(find.byType(PlayerAvatar), findsOneWidget);
    expect(
      tester.getTopRight(find.byTooltip('Refresh')).dx,
      lessThanOrEqualTo(1086),
    );
    await tester.tap(find.byType(PlayerAvatar));
    await tester.pumpAndSettle();
    expect(find.text('@pilot'), findsOneWidget);
    expect(find.text('Kart'), findsOneWidget);
    expect(find.text('2 h 5 min'), findsOneWidget);
    expect(
      find.descendant(of: find.byType(Dialog), matching: find.text('Taylor')),
      findsNothing,
    );
    await tester.tap(find.text('Message'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextField, 'Message'), 'Hello');
    await tester.tap(find.byIcon(Icons.send));
    await tester.pumpAndSettle();
    expect(calls, contains('sent-first-dm'));
    expect(find.text('english'), findsOneWidget);
    await tester.tap(find.text('Friends'));
    await tester.pumpAndSettle();
    expect(find.text('Taylor'), findsOneWidget);
    expect(find.text('DMs'), findsOneWidget);
    await tester.tap(find.text('Online (0)'));
    await tester.pumpAndSettle();
    expect(find.text('No matching friends'), findsOneWidget);
    await tester.tap(find.text('All friends'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Taylor'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('english'));
    await tester.pumpAndSettle();
    expect(find.text('Message #english'), findsOneWidget);
    expect(find.text('Taylor'), findsNothing);
    tester.view.physicalSize = const Size(941, 510);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Show members'));
    await tester.pumpAndSettle();
    expect(find.text('Message #english'), findsOneWidget);
    expect(find.text('@pilot'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.tap(find.byTooltip('Hide members'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Collapse shortcuts'));
    await tester.pumpAndSettle();
    expect(find.text('Friends'), findsNothing);
    expect(
      (await SharedPreferences.getInstance()).getBool('shortcuts.me'),
      false,
    );
    await tester.tap(find.byTooltip('Expand shortcuts'));
    await tester.pumpAndSettle();
    final navigation = find.byKey(const ValueKey('navigation-scroll'));
    expect(
      find.descendant(of: navigation, matching: find.byType(Scrollable)),
      findsOneWidget,
    );
    final brand = find.byKey(const ValueKey('brand-header'));
    final english = find.descendant(
      of: navigation,
      matching: find.text('english'),
    );
    final profile = find.byTooltip('Preferences');
    final y = tester.getTopLeft(english).dy;
    expect(profile.hitTestable(), findsNothing);
    await tester.drag(find.text('Friends'), const Offset(0, -340));
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(brand).dy, lessThan(0));
    expect(tester.getTopLeft(english).dy, lessThan(y));
    expect(profile.hitTestable(), findsOneWidget);
    expect(tester.getTopLeft(find.byKey(const ValueKey('room-header'))).dy, 0);
    await tester.tap(find.byTooltip('Preferences'));
    await tester.pumpAndSettle();
    expect(find.text('me@example.com'), findsNothing);
    await tester.tap(find.byTooltip('Reveal email'));
    await tester.pumpAndSettle();
    expect(find.text('me@example.com'), findsOneWidget);
    await tester.tap(find.text('Privacy').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Friends only').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Nobody').last);
    await tester.pumpAndSettle();
    expect(audience, 'nobody');
    await tester.enterText(
      find.widgetWithText(TextField, 'Find settings'),
      '2fa',
    );
    await tester.tap(find.text('Password & security').first);
    await tester.pumpAndSettle();
    expect(find.text('Set up'), findsOneWidget);
    await tester.tap(find.byTooltip('Close preferences'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('My profile'));
    await tester.pumpAndSettle();
    final strip = tester.getRect(find.byKey(const ValueKey('profile-strip')));
    final popup = tester.getRect(
      find
          .ancestor(of: find.text('Sign out'), matching: find.byType(Material))
          .at(1),
    );
    expect(popup.right, lessThanOrEqualTo(strip.right));
    expect(popup.bottom, lessThanOrEqualTo(strip.top));
    for (final icon in [
      Icons.manage_accounts_outlined,

      Icons.support_agent_outlined,
      Icons.logout,
    ]) {
      expect(find.byIcon(icon), findsOneWidget);
    }
    await tester.tap(find.byKey(const ValueKey('presence-picker')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Invisible').last);
    await tester.pumpAndSettle();
    expect(mode, 'invisible');
    await tester.tapAt(const Offset(540, 250));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Calendar'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Calendar'));
    await tester.pumpAndSettle();
    expect(find.text('Today'), findsOneWidget);
    final now = DateTime.now();
    final last = DateUtils.getDaysInMonth(now.year, now.month);
    expect(
      tester.getBottomLeft(find.byKey(ValueKey('day-$last'))).dy,
      greaterThan(480),
    );
    await tester.tap(find.byKey(ValueKey('day-${DateTime.now().day}')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('event-demo')));
    await tester.pumpAndSettle();
    expect(find.text('Event details'), findsOneWidget);
    expect(find.text('Turf war'), findsOneWidget);
    expect(find.text('20 / 1'), findsOneWidget);
    expect(find.text('Find players'), findsOneWidget);
    await tester.tap(find.byTooltip('Back to day'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Back to month'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Next month'));
    await tester.pumpAndSettle();
    tester.view.physicalSize = const Size(1100, 900);
    await tester.pumpAndSettle();
    expect(find.text('ps3'), findsNothing);
    await tester.tap(find.byTooltip('Choose platforms'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('# ps3'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save (1)'));
    await tester.pumpAndSettle();
    expect(find.text('ps3'), findsOneWidget);
    expect(find.text('Race'), findsNothing);
    for (final slug in ['minecraft', 'openmaker', 'mario-kart', 'splatoon']) {
      expect(find.text(slug), findsNothing);
    }
    await tester.tap(find.byTooltip('Choose game communities'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Search games or consoles'),
      'switch',
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Race'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save (1)'));
    await tester.pumpAndSettle();
    expect((await SharedPreferences.getInstance()).getStringList('games.me'), [
      'https://verse.openpak.org/communities/17',
    ]);
    await tester.tap(find.text('Race').first);
    await tester.pumpAndSettle();
    expect(find.text('Sample feed'), findsOneWidget);
    await tester.tap(find.byTooltip('Search posts'));
    await tester.pumpAndSettle();
    final postFinder = find.widgetWithText(TextField, 'Search posts · page 1');
    await tester.enterText(postFinder, 'missing phrase');
    await tester.pumpAndSettle();
    expect(find.text('No matches on this page'), findsOneWidget);
    expect(find.text('Sample feed'), findsNothing);
    await tester.enterText(postFinder, 'sample');
    await tester.pumpAndSettle();
    expect(find.text('Sample feed'), findsOneWidget);
    await tester.tap(find.byTooltip('Close search'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('New post'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Write a public message'),
      'Hello Verse',
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Post to OpenVerse'));
    await tester.pumpAndSettle();
    expect(calls, contains('posted'));
    await tester.tap(find.byTooltip('Worked'));
    await tester.pumpAndSettle();
    expect(calls, contains('voted'));
    await tester.tap(find.text('Game reports'));
    await tester.pumpAndSettle();
    expect(find.text('All consoles'), findsOneWidget);
    Future<void> selectConsole(String name) async {
      await tester.tap(find.byKey(const ValueKey('reports-console')));
      await tester.pumpAndSettle();
      await tester.tap(find.text(name).last);
      await tester.pumpAndSettle();
    }

    await selectConsole('Wii');
    expect(find.text('Wii U · Hardware'), findsOneWidget);
    expect(find.byKey(const ValueKey('report-18')), findsOneWidget);
    await selectConsole('PS4');
    expect(find.textContaining('No live or beta games'), findsOneWidget);
    expect(find.byTooltip('Worked'), findsNothing);
    await selectConsole('Switch');
    await tester.tap(find.text('Switch · Hardware'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Harbor · Linux').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('report-17')));
    await tester.pumpAndSettle();
    expect(find.text('Sample feed'), findsOneWidget);
    expect(find.text('Harbor · Linux'), findsOneWidget);
    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('report-17')), findsOneWidget);
    await tester.pumpAndSettle();
    expect(find.text('DMs'), findsOneWidget);
    await tester.tap(find.text('Updates'));
    await tester.pumpAndSettle();
    expect(find.text('Updates'), findsNWidgets(2));
    tester.view.physicalSize = const Size(466, 510);
    await tester.pumpAndSettle();
    expect(find.byTooltip('Channels'), findsOneWidget);
    await tester.tap(find.byTooltip('Show members'));
    await tester.pumpAndSettle();
    expect(find.text('@pilot'), findsOneWidget);
    await tester.tap(find.byTooltip('Close member list'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Search'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Search #updates'),
      'winter',
    );
    await tester.pump(const Duration(milliseconds: 330));
    await tester.pumpAndSettle();
    expect(find.text('1 / 2'), findsOneWidget);
    await tester.tap(find.byTooltip('Close search'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.ensureVisible(find.byTooltip('Sign out'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Sign out'));
    await tester.pumpAndSettle();
    expect(session.saved, isNull);
    expect(find.text('Sign in'), findsOneWidget);
  });
  testWidgets(
    'A revoked session clears the keyring and returns to a compact login',
    (tester) async {
      tester.view.physicalSize = const Size(380, 420);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      SharedPreferences.setMockInitialValues({});
      final session = MemorySession()..saved = 'revoked';
      final client = MockClient((request) async => http.Response('{}', 401));
      await tester.pumpWidget(
        Desktop(
          api: OpenPakApi(baseUrl: 'https://test.invalid', client: client),
          session: session,
          prefs: await SharedPreferences.getInstance(),
          useTray: false,
        ),
      );
      await tester.pumpAndSettle();
      expect(session.saved, isNull);
      expect(find.text('Sign in'), findsOneWidget);
      expect(find.byType(TextField), findsNWidgets(2));
      expect(tester.takeException(), isNull);
    },
  );
}
