import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' show StatsReport;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/theme.dart';
import 'package:openpak/voice.dart';
import 'package:openpak/voice_page.dart';
import 'package:openpak/voice_host.dart';
import 'package:openpak/l10n.dart';

import 'localized.dart';

http.Response _json(Object body, [int status = 200]) =>
    http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

/// The call without WebRTC: joining is the server's welcome, nothing more.
class _FakeSession extends VoiceSession {
  _FakeSession(super.api, super.code);
  static final started = <String>[];
  @override
  Future<VoiceQuality?> audioQuality(String id) async =>
      const VoiceQuality(roundTripMs: 52, jitterMs: 7, received: 99, lost: 1);

  @override
  Future<void> start() async {
    started.add(code);
    roster.apply({
      'type': 'welcome',
      'self': 'me',
      'name': 'Marina',
      'room': {'code': code, 'kind': 'game', 'title': 'splatoon-2', 'max_members': 8},
      'peers': [
        {'id': 'p2', 'name': 'Pearl', 'muted': false, 'speaking': true},
      ],
      'ice_servers': [],
    });
    roster.peers['p2']!.linked = true;
    connected = true;
    notifyListeners();
  }

  @override
  Future<void> leave() async {}
}

void main() {
  test('Quality uses selected audio transport and never fabricates missing readings', () {
    StatsReport stat(String id,String kind, Map<String,dynamic> fields) => StatsReport(id,kind,0,fields);
    final quality=VoiceQuality.fromReports([
      stat('video','inbound-rtp',{'kind':'video','jitter':1}),
      stat('audio','inbound-rtp',{'mediaType':'audio','transportId':'t','jitter':0.007,'packetsReceived':98,'packetsLost':2}),
      stat('t','transport',{'selectedCandidatePairId':'right'}),
      stat('other','candidate-pair',{'nominated':true,'state':'succeeded','currentRoundTripTime':0.2}),
      stat('right','candidate-pair',{'state':'succeeded','currentRoundTripTime':0.038}),
    ]);
    expect(quality.roundTripMs,38);
    expect(quality.jitterMs,7);
    expect(quality.lossPercent,2);
    final missing=VoiceQuality.fromReports([
      stat('a','inbound-rtp',{'kind':'audio','packetsLost':-1,'packetsReceived':99,'jitter':'NaN'}),
    ]);
    expect(missing.lossPercent,isNull);
    expect(missing.jitterMs,isNull);
    expect(missing.roundTripMs,isNull);
  });
  testWidgets('Desktop input menu applies before joining and persists the key', (tester) async {
    final api=OpenPakApi(baseUrl:'https://openpak.test',token:'t',client:MockClient((req) async =>
        req.url.path.endsWith('/rooms')?_json({'rooms':[{'code':'PQRS22','count':2,'capacity':8}]}):_json({})));
    String? saved;
    final calls=VoiceController(saveTalkKey:(k)=>saved=k);
    await tester.pumpWidget(localizedApp(home:VoiceHost(controller:calls,
      child:VoicePage(api:api,desktop:true,sessionFactory:_FakeSession.new)),theme:openPakDark()));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Voice input mode'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Push to talk · F7'));
    await tester.pumpAndSettle();
    expect(saved,'F7');
    await tester.tap(find.text('Join room'));
    await tester.pumpAndSettle();
    final s=calls.session!;
    expect(s.muted,isTrue);
    s.holdToTalk(true);
    expect(s.muted,isFalse);
    s.toggleDeafen();
    s.holdToTalk(true);
    expect(s.muted,isTrue);
    s.toggleDeafen();
    expect(s.muted,isTrue);
    s.toggleMute();
    s.holdToTalk(true);
    expect(s.muted,isTrue);
    s.toggleMute();
    expect(s.muted,isTrue);
    s.holdToTalk(true);
    expect(s.muted,isFalse);
    calls.selectTalkKey('F8');
    expect(s.muted,isTrue);
    calls.selectTalkKey(null);
    expect(s.muted,isTrue);
    expect(saved,isNull);
    await calls.leave();
    await tester.pumpWidget(const SizedBox());
    calls.dispose();
    _FakeSession.started.clear();
  });
  testWidgets('A call survives route disposal and stays controllable while browsing', (tester) async {
    final api=OpenPakApi(baseUrl:'https://openpak.test',token:'t',client:MockClient((req) async =>
        req.url.path.endsWith('/rooms')?_json({'rooms':[{'code':'PQRS22','count':2,'capacity':8}]}):_json({})));
    tester.view.physicalSize=const Size(360,720);
    tester.view.devicePixelRatio=1;
    addTearDown(tester.view.reset);
    final mic=ValueNotifier(false);
    final calls=VoiceController(muted:mic);
    final nav=GlobalKey<NavigatorState>();
    void open()=>nav.currentState!.push(MaterialPageRoute(builder:(_)=>VoicePage(api:api,sessionFactory:_FakeSession.new)));
    await tester.pumpWidget(MaterialApp(navigatorKey:nav,theme:openPakDark(),
      localizationsDelegates:AppLocalizations.localizationsDelegates,supportedLocales:AppLocalizations.supportedLocales,
      builder:(_,child)=>VoiceStrip(controller:calls,open:open,child:child!),home:const Scaffold(body:Text('Browsing'))));
    open();await tester.pumpAndSettle();
    await tester.tap(find.text('Join room'));await tester.pumpAndSettle();
    final session=calls.session;
    expect(session?.connected,isTrue);
    await tester.ensureVisible(find.byTooltip('Listening controls for Pearl'));
    await tester.tap(find.byTooltip('Listening controls for Pearl'));
    await tester.pumpAndSettle();
    expect(find.text('Ping 52 ms  ·  Jitter 7 ms  ·  Loss 1.0%'),findsOneWidget);
    await tester.tap(find.byTooltip('Listening controls for Pearl'));
    await tester.pumpAndSettle();
    session!.video.receive('p2',{'op':'live','source':'a'*24});
    await tester.pumpAndSettle();
    expect(find.text('Watch camera'),findsOneWidget);
    expect(session.video.watching('p2'),isFalse);
    await tester.tap(find.text('Watch camera'));
    await tester.pump();
    expect(find.text('Connecting video…'),findsOneWidget);
    session.screen.receive('p2',{'op':'live','source':'b'*24});
    await tester.pump();
    await tester.ensureVisible(find.text('Watch screen'));
    await tester.tap(find.text('Watch screen'));
    await tester.pump();
    expect(session.screen.watching('p2'),isTrue);
    expect(session.video.watching('p2'),isTrue);
    await tester.ensureVisible(find.byTooltip('Expand screen'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Expand screen'));
    await tester.pumpAndSettle();
    expect(find.text('Pearl · Screen'),findsOneWidget);
    expect(find.byIcon(Icons.call_end),findsOneWidget);
    await tester.tap(find.byTooltip('Switch video'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pearl · Camera'));
    await tester.pumpAndSettle();
    expect(find.text('Pearl · Camera'),findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(find.byTooltip('Return to voice room'),findsNothing);
    expect(session.video.watching('p2'),isTrue);
    await tester.ensureVisible(find.byTooltip('Expand screen'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Expand screen'));
    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byTooltip('Return to voice room'),findsNothing);
    expect(session.screen.watching('p2'),isTrue);
    await tester.ensureVisible(find.byTooltip('Expand camera'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Expand camera'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Stop watching'));
    await tester.pumpAndSettle();
    expect(session.video.watching('p2'),isFalse);
    expect(session.screen.watching('p2'),isTrue);
    await tester.ensureVisible(find.byTooltip('Expand screen'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Expand screen'));
    await tester.pumpAndSettle();
    calls.didChangeAppLifecycleState(AppLifecycleState.hidden);
    expect(session.screen.watching('p2'),isFalse);
    await tester.pumpAndSettle();
    expect(find.byTooltip('Return to voice room'),findsNothing);
    expect(session.video.watching('p2'),isFalse);
    expect(find.text('Watch camera'),findsOneWidget);
    nav.currentState!.pop();await tester.pumpAndSettle();
    expect(find.text('Browsing'),findsOneWidget);
    expect(find.text('Pearl'),findsOneWidget);
    session.adjustPeer('p2',silence:true);
    await tester.pumpAndSettle();
    expect(find.text('Pearl'),findsNothing);
    session.adjustPeer('p2',silence:false);
    await tester.pumpAndSettle();
    expect(find.text('Pearl'),findsOneWidget);
    expect(find.text('Voice connected · Mic on'),findsOneWidget);
    await tester.tap(find.bySemanticsLabel('Deafen'));await tester.pumpAndSettle();
    expect(mic.value,isTrue);
    expect(find.text('Voice connected · Deafened'),findsOneWidget);
    await tester.tap(find.bySemanticsLabel('Undeafen'));await tester.pumpAndSettle();
    expect(mic.value,isFalse);
    await tester.tap(find.byIcon(Icons.mic));await tester.pumpAndSettle();
    expect(mic.value,isTrue);
    await tester.tap(find.text('Voice connected · Muted'));await tester.pumpAndSettle();
    expect(calls.session,same(session));
    nav.currentState!.pop();await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.call_end));await tester.pumpAndSettle();
    expect(calls.session,isNull);
    await tester.pumpWidget(const SizedBox());
    calls.dispose();mic.dispose();
  });

  testWidgets('Only a deliberate tap joins a listed room', (tester) async {
    _FakeSession.started.clear();
    final api=OpenPakApi(baseUrl:'https://openpak.test',token:'t',client:MockClient((req) async =>
        req.url.path.endsWith('/rooms')?_json({'rooms':[{'code':'PQRS22','count':2,'capacity':8}]}):_json({})));
    await tester.pumpWidget(localizedApp(theme:openPakLight(),home:VoicePage(api:api,sessionFactory:_FakeSession.new)));
    await tester.pumpAndSettle();
    expect(find.text('2 / 8 in voice'),findsOneWidget);
    expect(_FakeSession.started,isEmpty);
    await tester.ensureVisible(find.text('Join room'));
    await tester.tap(find.text('Join room'));
    await tester.pumpAndSettle();
    expect(_FakeSession.started,['PQRS22']);
    await tester.pumpWidget(const SizedBox());
  });

  test('the roster: the newcomer offers to everyone there; others only answer', () {
    final r = VoiceRoster();
    final offerTo = r.apply({
      'type': 'welcome',
      'self': 'a',
      'name': 'A',
      'room': {'code': 'ABC234', 'kind': 'code'},
      'peers': [
        {'id': 'b', 'name': 'B'},
        {'id': 'c', 'name': 'C', 'muted': true},
      ],
      'ice_servers': [
        {
          'urls': ['stun:x:3478'],
        },
      ],
    });
    expect(offerTo, ['b', 'c']);
    expect(r.selfName, 'A');
    expect(r.room!.code, 'ABC234');
    expect(r.iceServers.single['urls'], ['stun:x:3478']);
    expect(r.peers['c']!.muted, isTrue);

    expect(
      r.apply({
        'type': 'join',
        'peer': {'id': 'd', 'name': 'D'},
      }),
      isEmpty,
      reason: 'a joiner offers to us, not us to it',
    );
    expect(r.peers.keys, containsAll(['b', 'c', 'd']));
    r.apply({'type': 'state', 'id': 'b', 'muted': false, 'speaking': true});
    expect(r.peers['b']!.speaking, isTrue);
    r.apply({'type': 'leave', 'id': 'c'});
    expect(r.peers.containsKey('c'), isFalse);
    r.apply({
      'type': 'join',
      'peer': {'id': 'a', 'name': 'A'},
    });
    expect(r.peers.containsKey('a'), isFalse, reason: 'you are never your own peer');
  });

  test('speaking holds between words and drops after a pause', () {
    final d = SpeakingDetector(on: 0.05, hold: const Duration(milliseconds: 500));
    final t0 = DateTime(2026);
    expect(d.feed(0.2, t0), isTrue);
    expect(d.speaking, isTrue);
    expect(d.feed(0.0, t0.add(const Duration(milliseconds: 300))), isFalse, reason: 'a gap between words');
    expect(d.feed(0.0, t0.add(const Duration(milliseconds: 600))), isTrue);
    expect(d.speaking, isFalse);
  });

  test('the socket address follows the API base', () {
    final api = OpenPakApi(baseUrl: 'https://openpak.org', token: 't');
    expect(api.voiceSocketUri('ABC234').toString(), 'wss://openpak.org/api/v1/me/voice/ws?code=ABC234');
    expect(api.voiceHeaders['Authorization'], 'Bearer t');
    expect(OpenPakApi(baseUrl: 'http://10.0.2.2:20010').voiceSocketUri('X').scheme, 'ws');
    expect(gameName('super-mario-maker-2'), 'Super Mario Maker 2');
  });

  testWidgets('the game room is found, joined, muted; a wrong code is told as such', (tester) async {
    _FakeSession.started.clear();
    final api = OpenPakApi(
      baseUrl: 'https://openpak.test',
      token: 't',
      client: MockClient(
        (req) async => switch (req.url.path) {
          '/api/v1/me/voice' => _json({
            'room': {
              'code': 'KX7P2Q',
              'kind': 'game',
              'title': 'splatoon-2',
              'max_members': 8,
              'members': [
                {'account_id': 'me', 'display_name': 'Marina', 'in_voice': false},
                {'account_id': 'p2', 'display_name': 'Pearl', 'in_voice': true},
              ],
            },
            'max_members': 8,
          }),
          '/api/v1/me/voice/rooms/NOPE22' => _json({
            'error': 'no voice room has that code',
            'code': 'voice_room_unknown',
          }, 404),
          _ => _json({}),
        },
      ),
    );
    await tester.pumpWidget(
      localizedApp(
        theme: openPakLight(),
        home: VoicePage(api: api, sessionFactory: _FakeSession.new),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Splatoon 2 · room KX7P2Q'), findsOneWidget);
    expect(find.text('In voice chat'), findsOneWidget);
    expect(find.text('Not in voice chat'), findsOneWidget);

    await tester.ensureVisible(find.byType(TextField));
    await tester.enterText(find.byType(TextField), 'nope22');
    await tester.tap(find.text('Join'));
    await tester.pumpAndSettle();
    expect(find.textContaining('No voice room has that code'), findsOneWidget);
    expect(_FakeSession.started, isEmpty);
    await tester.pump(const Duration(seconds: 5)); // the toast goes
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Join voice chat'));
    await tester.tap(find.text('Join voice chat'));
    await tester.pumpAndSettle();
    expect(_FakeSession.started, ['KX7P2Q']);
    tester.view.physicalSize=const Size(360,640);
    tester.view.devicePixelRatio=1;
    addTearDown(tester.view.reset);
    await tester.pumpAndSettle();
    expect(find.text('Marina (you)'), findsOneWidget);
    expect(find.text('Speaking'), findsOneWidget);
    expect(find.text('2 of 8 connected'), findsOneWidget);
    await tester.tap(find.byTooltip('Turn on camera'));
    await tester.pumpAndSettle();
    expect(find.text('Share your camera?'),findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Turn on camera'),findsOneWidget);
    expect(find.text('Stop camera'),findsNothing);

    await tester.tap(find.byTooltip('Listening controls for Pearl'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Mute for me'));
    await tester.pumpAndSettle();
    expect(find.text('Muted for you'), findsOneWidget);
    await tester.tap(find.byTooltip('Deafen'));
    await tester.pumpAndSettle();
    expect(find.text('Deafened'), findsOneWidget);
    await tester.tap(find.byTooltip('Undeafen'));
    await tester.pumpAndSettle();
    expect(find.text('Muted for you'), findsOneWidget);
    await tester.tap(find.byTooltip('Reset listening controls'));
    await tester.pumpAndSettle();
    expect(find.text('Speaking'), findsOneWidget);
    await tester.tap(find.text('Mute'));
    await tester.pumpAndSettle();
    expect(find.text('Unmute'), findsOneWidget);
    expect(find.text('Muted'), findsOneWidget);

    await tester.tap(find.text('Leave'));
    await tester.pumpAndSettle();
    expect(find.text('Join voice chat'), findsOneWidget);
  });
}
