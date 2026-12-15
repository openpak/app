import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/api.dart';
import 'package:openpak/private_calls.dart';
import 'package:openpak/voice.dart';
import 'package:openpak/voice_host.dart';
import 'localized.dart';
import 'package:openpak/l10n.dart';

const room = {
  'code': 'PRIVATE',
  'kind': 'conversation',
  'title': 'dm',
  'members': [
    {'display_name': '@pearl', 'in_voice': true},
  ],
};

class Call extends VoiceSession {
  Call(super.api, super.code);
  @override
  Future<void> start() async {
    connected = true;
    roster.apply({'type': 'welcome', 'room': room, 'self': 'me', 'peers': []});
    notifyListeners();
  }

  void declined() {
    failure = 'call_declined';
    connected = false;
    notifyListeners();
  }

  void event(String type) {
    roster.apply({
      'type': type,
      'peer': {'id': 'other'},
      'id': 'other',
    });
    notifyListeners();
  }
}

void main() {
  for (final group in [true, false]) {
    testWidgets('Cancel, start and expire unanswered call group=$group', (
      tester,
    ) async {
      final requests = <Map>[];
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 't',
        client: MockClient((req) async {
          expect(req.url.path, endsWith('/me/voice/call'));
          final data = jsonDecode(req.body);
          requests.add(data);
          return http.Response(
            jsonEncode({'room': data['start'] == true ? room : null}),
            200,
          );
        }),
      );
      final calls = VoiceController(sessionFactory: Call.new);
      await tester.pumpWidget(
        localizedApp(
          home: VoiceHost(
            controller: calls,
            child: Scaffold(
              body: ConversationCall(
                api: api,
                target: 'peer',
                group: group,
                name: 'Test',
              ),
            ),
          ),
        ),
      );
      final btn = find.byTooltip(group ? 'Call group' : 'Call friend');
      await tester.tap(btn);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(requests.single, {
        group ? 'group' : 'peer': 'peer',
        'start': false,
      });
      expect(calls.session, isNull);
      await tester.tap(btn);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Start call'));
      await tester.pumpAndSettle();
      expect(requests.last['start'], true);
      expect(calls.session?.code, 'PRIVATE');
      await tester.pump(const Duration(seconds: 46));
      expect(calls.session, isNull);
      calls.dispose();
    });
  }
  testWidgets(
    'Incoming calls recheck before answer, expire, and respect quiet mode',
    (tester) async {
      tester.view.physicalSize = const Size(320, 480);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final events = StreamController<String>.broadcast();
      var active = true;
      var declines = 0;
      Completer<http.Response>? delayed;
      var rejectDecline = false;
      final api = OpenPakApi(
        baseUrl: 'https://example.test',
        token: 't',
        client: MockClient((req) async {
          if (req.method == 'POST') {
            expect(req.url.path, endsWith('/rooms/PRIVATE/decline'));
            declines++;
            if (rejectDecline) return http.Response('{}', 503);
            return http.Response('{"declined":true}', 200);
          }
          if (delayed != null) return delayed.future;
          return http.Response(
            jsonEncode({'ringing': active, 'room': room}),
            200,
          );
        }),
      );
      final calls = VoiceController(sessionFactory: Call.new);
      Future<void> draw(bool quiet) => tester.pumpWidget(
        MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: const Scaffold(),
          builder: (_, child) => VoiceStrip(
            controller: calls,
            open: () {},
            incoming: IncomingCall(
              api: api,
              calls: calls,
              events: events.stream,
              quiet: quiet,
            ),
            child: child!,
          ),
        ),
      );
      Future<void> ring() async {
        events.add('call:PRIVATE');
        await tester.pumpAndSettle();
      }

      await draw(true);
      await ring();
      expect(find.text('Answer'), findsNothing);
      await draw(false);
      final lateResponse = Completer<http.Response>();
      delayed = lateResponse;
      await ring();
      events.add('call-stop:PRIVATE');
      await tester.pump();
      lateResponse.complete(
        http.Response(jsonEncode({'room': room, 'ringing': true}), 200),
      );
      delayed = null;
      await tester.pumpAndSettle();
      expect(find.text('Answer'), findsNothing);
      rejectDecline = true;
      await ring();
      await tester.tap(find.bySemanticsLabel('Decline call'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Could not decline'), findsOneWidget);
      rejectDecline = false;
      events.add('call-stop:PRIVATE');
      await tester.pumpAndSettle();
      await ring();
      expect(find.textContaining('@pearl'), findsOneWidget);
      expect(calls.session, isNull);
      await tester.tap(find.bySemanticsLabel('Decline call'));
      await tester.pumpAndSettle();
      expect(find.text('Answer'), findsNothing);
      expect(declines, 2);
      await ring();
      events.add('call-stop:OTHER');
      await tester.pumpAndSettle();
      expect(find.text('Answer'), findsOneWidget);
      events.add('call-stop:PRIVATE');
      await tester.pumpAndSettle();
      expect(find.text('Answer'), findsNothing);
      expect(declines, 2);
      await ring();
      active = false;
      await tester.tap(find.text('Answer'));
      await tester.pumpAndSettle();
      expect(calls.session, isNull);
      active = true;
      await ring();
      await tester.pump(const Duration(seconds: 31));
      expect(find.text('Answer'), findsNothing);
      await ring();
      await tester.tap(find.text('Answer'));
      await tester.pumpAndSettle();
      final call = calls.session as Call;
      expect(call.answeringInvitation, isTrue);
      expect(
        api
            .voiceSocketUri(call.code, answer: call.answeringInvitation)
            .queryParameters['answer'],
        '1',
      );
      call.event('join');
      call.event('leave');
      await tester.pumpAndSettle();
      expect(calls.session, isNull);
      await calls.joinConversation(api, VoiceRoom.fromJson(room));
      (calls.session as Call).declined();
      await tester.pump();
      expect(find.text('Call declined'), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));
      expect(calls.session, isNull);
      await tester.pumpWidget(const SizedBox());
      await events.close();
      calls.dispose();
    },
  );
}
