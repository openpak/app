import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:openpak/emoji_picker.dart';
import 'package:openpak/emoji_data.dart';
import 'package:openpak/api.dart';
import 'package:openpak/theme.dart';
import 'localized.dart';

void main() {
  late OpenPakApi api;
  late TextEditingController input;
  late FocusNode focus;
  late int sends;
  late String latest;
  setUp(() {
    api = OpenPakApi(baseUrl: 'https://example.test', token: 't');
    input = TextEditingController();
    focus = FocusNode();
    sends = 0;
    latest = '';
  });
  tearDown(() {
    input.dispose();
    focus.dispose();
  });
  Future<void> start(WidgetTester t, {int bytes = 4000, int? runes}) async {
    t.view.physicalSize = const Size(320, 480);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(
      localizedApp(
        theme: openPakDark(),
        home: Scaffold(
          body: Align(
            alignment: Alignment.bottomCenter,
            child: EmojiComposer(
              api: api,
              maxBytes: bytes,
              maxRunes: runes,
              child: TextField(
                focusNode: focus,
                controller: input,
                onChanged: (s) => latest = s,
                onSubmitted: (_) => sends++,
              ),
            ),
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.tap(f);
    await t.pumpAndSettle();
  }

  test('pinned emoji have unique glyph sequences and labels', () {
    final rows = emojiRows.split('\n').map((r) => r.split('|'));
    expect(rows.length, 3944);
    expect(rows.map((r) => r[1]).toSet(), hasLength(3944));
    expect(
      rows.every((r) => r.length == 3 && r.every((s) => s.isNotEmpty)),
      isTrue,
    );
  });
  testWidgets('shortcodes insert at caret, retain suffix and never send', (
    t,
  ) async {
    await start(t);
    await t.enterText(find.byType(TextField), 'now :joy here');
    input.selection = const TextSelection.collapsed(offset: 8);
    await t.pumpAndSettle();
    await t.sendKeyEvent(LogicalKeyboardKey.enter);
    await t.pumpAndSettle();
    expect(input.text, 'now 😂 here');
    expect(latest, input.text);
    expect(sends, 0);
    expect(input.selection.baseOffset, 6);
    await t.enterText(find.byType(TextField), 'https://site.test/:joy');
    await t.pumpAndSettle();
    expect(find.text('😂'), findsNothing);
    await t.enterText(find.byType(TextField), ':heart');
    await t.pumpAndSettle();
    await t.sendKeyEvent(LogicalKeyboardKey.escape);
    await t.pumpAndSettle();
    expect(find.text('❤️'), findsNothing);
  });
  testWidgets('search replaces selection, recent list follows session', (
    t,
  ) async {
    await start(t);
    await t.enterText(find.byType(TextField), 'hey world!');
    input.selection = const TextSelection(baseOffset: 4, extentOffset: 9);
    await t.pumpAndSettle();
    await tap(t, find.byTooltip('Insert emoji'));
    await t.enterText(
      find.byType(TextField).last,
      'thumbs up: medium skin tone',
    );
    await t.pumpAndSettle();
    await tap(t, find.text('👍🏽'));
    expect(input.text, 'hey 👍🏽!');
    expect(input.selection.baseOffset, 8);
    await tap(t, find.byTooltip('Insert emoji'));
    await tap(t, find.text('Recent'));
    expect(find.text('👍🏽'), findsOneWidget);
    await tap(t, find.byTooltip('Close emoji picker'));
    api.token = 'another';
    await tap(t, find.byTooltip('Insert emoji'));
    expect(find.text('Recent'), findsNothing);
  });
  for (final byteLimit in [true, false]) {
    testWidgets('reject whole emoji over limit bytes=$byteLimit', (t) async {
      await start(t, bytes: byteLimit ? 7 : 4000, runes: byteLimit ? null : 1);
      await tap(t, find.byTooltip('Insert emoji'));
      await t.enterText(
        find.byType(TextField).last,
        'thumbs up: medium skin tone',
      );
      await t.pumpAndSettle();
      await tap(t, find.text('👍🏽'));
      expect(input.text, '');
      expect(find.text('Emoji exceeds the message limit'), findsOneWidget);
    });
  }

  testWidgets('keyboard search and arrow selection choose a filtered match', (
    t,
  ) async {
    await start(t);
    await t.enterText(find.byType(TextField), 'ok ');
    await t.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
    await t.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
    await t.sendKeyEvent(LogicalKeyboardKey.keyE);
    await t.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
    await t.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
    await t.pumpAndSettle();
    expect(find.text('Search emoji'), findsOneWidget);
    await t.enterText(find.byType(TextField).last, 'thumbs up');
    await t.pumpAndSettle();
    await t.sendKeyEvent(LogicalKeyboardKey.arrowDown);
    await t.pumpAndSettle();
    await t.sendKeyEvent(LogicalKeyboardKey.enter);
    await t.pumpAndSettle();
    expect(input.text, 'ok 👍🏻');
    expect(sends, 0);
    expect(focus.hasFocus, true);
  });

  testWidgets('category menu filters the visible grid', (t) async {
    await start(t);
    await tap(t, find.byTooltip('Insert emoji'));
    await tap(t, find.byTooltip('Emoji categories'));
    await tap(
      t,
      find.widgetWithText(CheckedPopupMenuItem<String>, 'Animals & Nature'),
    );
    expect(find.text('😀'), findsNothing);
    expect(find.text('🐵'), findsOneWidget);
  });
}
