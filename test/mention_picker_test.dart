import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/mention_picker.dart';
import 'package:openpak/api.dart';
import 'package:openpak/theme.dart';
import 'localized.dart';

void main() {
  late TextEditingController input;
  late FocusNode focus;
  late OpenPakApi api;
  late List<String> requests;
  late Completer<http.Response> delayed;
  late int sends;
  setUp(() {
    input = TextEditingController();
    focus = FocusNode();
    requests = [];
    sends = 0;
    delayed = Completer();
    api = OpenPakApi(
      baseUrl: 'https://example.test',
      token: 't',
      client: MockClient((r) async {
        requests.add(r.url.path);
        if (r.url.path.contains('oldpeer')) return delayed.future;
        if (r.url.path.contains('missing')) return http.Response('{}', 403);
        return http.Response('{"handle":"Friend9"}', 200);
      }),
    );
  });
  tearDown(() {
    input.dispose();
    focus.dispose();
  });
  Future<void> render(WidgetTester t, {List<String> ids = const []}) async {
    t.view.physicalSize = const Size(320, 480);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(
      localizedApp(
        theme: openPakDark(),
        home: Scaffold(
          body: Align(
            alignment: Alignment.bottomCenter,
            child: MentionPicker(
              api: api,
              controller: input,
              focus: focus,
              members: ids,
              authors: ids.isEmpty
                  ? const {'@Player1': null, '@Player2': null, '@Agent01': null}
                  : const {},
              child: TextField(
                controller: input,
                focusNode: focus,
                textInputAction: TextInputAction.send,
                onSubmitted: (_) => sends++,
              ),
            ),
          ),
        ),
      ),
    );
    await t.pump();
  }

  testWidgets(
    'Arrow and Enter complete without sending, Escape dismisses, Tab accepts',
    (t) async {
      await render(t);
      await t.enterText(find.byType(TextField), 'hi @pl');
      await t.pump();
      expect(find.text('@Player1'), findsOneWidget);
      await t.sendKeyEvent(LogicalKeyboardKey.arrowDown);
      await t.pump();
      await t.sendKeyEvent(LogicalKeyboardKey.enter);
      await t.pump();
      expect(input.text, 'hi @Player2 ');
      expect(sends, 0);
      expect(focus.hasFocus, true);
      await t.enterText(find.byType(TextField), '@A');
      await t.pump();
      await t.sendKeyEvent(LogicalKeyboardKey.escape);
      await t.pump();
      expect(find.text('@Agent01'), findsNothing);
      await t.enterText(find.byType(TextField), '@Ag');
      await t.pump();
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      await t.pump();
      expect(input.text, '@Agent01 ');
      expect(requests, isEmpty);
    },
  );
  testWidgets(
    'tap replaces only the token inside punctuation and preserves caret',
    (t) async {
      await render(t);
      await t.enterText(find.byType(TextField), '🎉 (@Plaa), hi');
      input.selection = const TextSelection.collapsed(offset: 8);
      await t.pump();
      await t.tap(find.text('@Player1'));
      await t.pump();
      expect(input.text, '🎉 (@Player1), hi');
      expect(input.selection.baseOffset, 12);
      expect(focus.hasFocus, true);
    },
  );
  testWidgets('ignore emails, URLs and stale or unavailable members', (
    t,
  ) async {
    await render(t, ids: ['oldpeer']);
    for (final s in ['hi', 'mail@pl', 'https://example.test/(@pl']) {
      await t.enterText(find.byType(TextField), s);
      await t.pump();
    }
    expect(requests, isEmpty);
    await t.enterText(find.byType(TextField), '@');
    await t.pump();
    await render(t, ids: ['newpeer', 'missing']);
    delayed.complete(http.Response('{"handle":"Leaver1"}', 200));
    await t.pumpAndSettle();
    expect(find.text('@Leaver1'), findsNothing);
    expect(find.text('@Friend9'), findsOneWidget);
    await t.enterText(find.byType(TextField), '@fr');
    await t.pump();
    expect(requests, hasLength(3));
    await t.tap(find.text('@Friend9'));
    await t.pump();
    expect(input.text, '@Friend9 ');
  });
}
