import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:openpak/api.dart';
import 'package:openpak/chat_page.dart';
import 'package:openpak/theme.dart';

class _Network extends OpenPakApi {
  _Network() : super(baseUrl: 'https://example.invalid');
  final player = Friend(
    accountId: 'player',
    displayName: 'Player',
    online: false,
  );
  bool received = false, sent = false;

  @override
  Future<List<Friend>> friends() async => [];
  @override
  Future<FriendRequests> friendRequests() async => FriendRequests(
    incoming: [if (received) player],
    outgoing: [if (sent) player],
  );
  @override
  Future<Map<String, dynamic>> playerCard(String peer) async => {
    'handle': 'guest',
  };
}

void main() {
  testWidgets(
    'Requests appear and clear across devices even with zero friends',
    (tester) async {
      final network = _Network();
      await tester.pumpWidget(
        MaterialApp(
          theme: openPakDark(),
          home: FriendsDirectory(api: network),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Add friend'), findsOneWidget);
      network.received = true;
      await tester.pump(const Duration(seconds: 31));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Received (1)'));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Accept'), findsOneWidget);
      expect(find.text('@guest'), findsOneWidget);
      network.received = false;
      await tester.pump(const Duration(seconds: 31));
      await tester.pumpAndSettle();
      expect(find.text('No pending requests.'), findsOneWidget);
      network.sent = true;
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      expect(find.text('Sent (1)'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );
}
