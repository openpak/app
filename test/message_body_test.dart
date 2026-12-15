import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:openpak/message_body.dart';
import 'package:openpak/open_url.dart';

void main() {
  Widget display(String body) => MaterialApp(
    home: Scaffold(body: SizedBox(width: 280, child: MessageBody(body))),
  );
  String shown(WidgetTester t) => t
      .widget<Text>(
        find.descendant(
          of: find.byType(MessageBody),
          matching: find.byType(Text),
        ),
      )
      .textSpan!
      .toPlainText(includeSemanticsLabels: false);
  test('previews mask all hidden ranges including clipped excerpts', () {
    expect(
      messagePreview('ok ||answer|| and ||another\nline|| end'),
      'ok [spoiler] and [spoiler] end',
    );
    expect(messagePreview('ok ||partially visible'), 'ok [spoiler]');
    for (final bad in [
      'https://trusted.test@bad.test/',
      'file:///etc',
      'javascript:alert(1)',
      'https://example.test/\u202e',
      'https://',
      'openpak://post/1',
    ]) {
      expect(messageLink(bad), isNull, reason: bad);
    }
  });
  testWidgets('styled runs, lists, quotes, and literal code render together', (
    t,
  ) async {
    await t.pumpWidget(
      display(
        '# Party\n> hello\n- **bold** *slant* __under__ ~~gone~~\n`**literal**`',
      ),
    );
    expect(shown(t), 'Party\n▎ hello\n• bold slant under gone\n**literal**');
    await t.pumpWidget(display('***ab**'));
    expect(t.takeException(), isNull);
  });
  testWidgets(
    'only selected spoiler appears, hiding again and edits clear it',
    (t) async {
      await t.pumpWidget(display('||one|| open ||two||'));
      expect(shown(t), '[spoiler] open [spoiler]');
      final target = find.byType(Text);
      Future<void> tapFirst() async {
        await t.tapAt(t.getTopLeft(target) + const Offset(5, 8));
        await t.pumpAndSettle();
      }

      await tapFirst();
      expect(shown(t), '[hide] one open [spoiler]');
      await tapFirst();
      expect(shown(t), '[spoiler] open [spoiler]');
      await tapFirst();
      await t.pumpWidget(display('||edited||'));
      expect(shown(t), '[spoiler]');
    },
  );
  testWidgets('masked links show destination and require confirmation', (
    t,
  ) async {
    final old = openExternalUrl;
    final opened = <Uri>[];
    openExternalUrl = (uri) async {
      opened.add(uri);
    };
    addTearDown(() => openExternalUrl = old);
    await t.pumpWidget(display('[Official](https://other.example/path)'));
    for (final button in ['Cancel', 'Open link']) {
      await t.tap(find.text('Official ↗'));
      await t.pumpAndSettle();
      expect(find.text('other.example'), findsOneWidget);
      expect(opened, isEmpty);
      await t.tap(find.text(button));
      await t.pumpAndSettle();
    }
    expect(opened.single.toString(), 'https://other.example/path');
  });
  testWidgets(
    'selection toolbar edits the selection only and triggers change',
    (t) async {
      final input = TextEditingController(text: 'hey world!');
      addTearDown(input.dispose);
      String? change;
      await t.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: TextField(
              controller: input,
              contextMenuBuilder: messageSelectionMenu,
              onChanged: (v) => change = v,
            ),
          ),
        ),
      );
      await t.tap(find.byType(TextField));
      await t.pumpAndSettle();
      input.selection = const TextSelection(baseOffset: 4, extentOffset: 9);
      await t.pumpAndSettle();
      final state = t.state<EditableTextState>(find.byType(EditableText));
      state.showToolbar();
      await t.pumpAndSettle();
      if (find.text('Bold').evaluate().isEmpty) {
        await t.tap(find.byIcon(Icons.more_vert));
        await t.pumpAndSettle();
      }
      await t.tap(find.text('Bold'));
      await t.pumpAndSettle();
      expect(input.text, 'hey **world**!');
      expect(change, input.text);
      expect(input.selection.baseOffset, 13);
    },
  );

  testWidgets(
    'spoiler shortcuts respect length limits without dropping the suffix',
    (t) async {
      final input = TextEditingController();
      addTearDown(input.dispose);
      await t.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: MessageShortcuts(
              child: TextField(maxLength: 10, controller: input),
            ),
          ),
        ),
      );
      await t.tap(find.byType(TextField));
      Future<void> mark(String value) async {
        input.value = TextEditingValue(
          text: value,
          selection: const TextSelection(baseOffset: 1, extentOffset: 4),
        );
        await t.pump();
        await t.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
        await t.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
        await t.sendKeyEvent(LogicalKeyboardKey.keyS);
        await t.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
        await t.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
        await t.pumpAndSettle();
      }

      await mark('1234567');
      expect(input.text, '1234567');
      expect(find.text('Formatting exceeds the message limit'), findsOneWidget);
      await mark('123456');
      expect(input.text, '1||234||56');
    },
  );
}
