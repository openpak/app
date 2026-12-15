import 'dart:async';
import 'dart:io';
import 'package:community/file_drop.dart';
import 'package:community/main.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/verse_feed.dart';
import 'package:community/shared/message_body.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  const channel = MethodChannel('org.openpak.community/clipboard');
  final png = File('assets/openpak.png').readAsBytesSync();
  Future<void> paste(WidgetTester t) async {
    final key = Platform.isMacOS
        ? LogicalKeyboardKey.metaLeft
        : LogicalKeyboardKey.controlLeft;
    await t.sendKeyDownEvent(key);
    await t.sendKeyEvent(LogicalKeyboardKey.keyV);
    await t.sendKeyUpEvent(key);
    await t.pumpAndSettle();
  }

  testWidgets(
    'Only a focused, writable composer stages screenshots and text paste stays native',
    (t) async {
      final focus = FocusNode();
      final staged = <String>[];
      final controller = TextEditingController();
      final messenger = t.binding.defaultBinaryMessenger;
      var reads = 0;
      Future<Uint8List?> Function() getImage = () async => png;
      messenger.setMockMethodCallHandler(channel, (call) async {
        expect(call.method, 'readPng');
        reads++;
        return getImage();
      });
      messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.getData') return {'text': 'plain'};
        return null;
      });
      Future<void> show(String room, {bool enabled = true}) async {
        await t.pumpWidget(
          MaterialApp(
            home:
                Scaffold(
                  body: Column(
                    children: [
                      const TextField(),
                      TextField(
                        focusNode: focus,
                        controller: controller,
                        contextMenuBuilder: messageSelectionMenu,
                      ),
                    ],
                  ),
                ).withFileDrop(
                  destination: room,
                  enabled: enabled,
                  editor: focus,
                  attach: (file) async {
                    expect(file.bytes, png);
                    expect(file.path, isNull);
                    staged.add(room);
                  },
                ),
          ),
        );
        await t.pumpAndSettle();
      }

      await show('dm');
      await t.tap(find.byType(TextField).first);
      await paste(t);
      expect(reads, 0);
      await t.tap(find.byType(TextField).last);
      await paste(t);
      expect(staged, ['dm']);
      expect(controller.text, isEmpty);
      final field = t.state<EditableTextState>(find.byType(EditableText).last);
      field.showToolbar();
      await t.pumpAndSettle();
      expect(reads, 1);
      await t.tap(find.text('Paste image'));
      await t.pumpAndSettle();
      expect(staged, ['dm', 'dm']);
      staged.removeLast();
      getImage = () async => null;
      await paste(t);
      expect(controller.text, 'plain');
      final lateImage = Completer<Uint8List?>();
      getImage = () => lateImage.future;
      await paste(t);
      await show('another');
      lateImage.complete(png);
      await t.pumpAndSettle();
      expect(staged, ['dm']);
      final afterBlur = Completer<Uint8List?>();
      getImage = () => afterBlur.future;
      await paste(t);
      await t.tap(find.byType(TextField).first);
      await t.pump();
      await t.tap(find.byType(TextField).last);
      await t.pump();
      afterBlur.complete(png);
      await t.pumpAndSettle();
      expect(staged, ['dm']);
      getImage = () async => Uint8List(1048577)..setAll(0, png);
      await paste(t);
      expect(find.textContaining('Screenshot too large'), findsOneWidget);
      await show('another', enabled: false);
      await paste(t);
      expect(reads, 6);
      expect(staged, ['dm']);
      await t.pumpWidget(const SizedBox());
      controller.dispose();
      focus.dispose();
    },
  );

  testWidgets(
    'Pasted OpenVerse image survives a saved draft without a path and uploads only on confirmation',
    (t) async {
      t.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        channel,
        (_) async => png,
      );
      final uploads = <List<int>>[];
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        client: MockClient((req) async {
          if (req.headers['content-type'] == 'image/png') {
            uploads.add(req.bodyBytes);
          }
          return http.Response(
            '{"writable":true,"rules":true,"posts":[]}',
            200,
          );
        }),
      );
      await t.pumpWidget(
        MaterialApp(
          theme: desktopTheme(),
          home: Scaffold(
            body: VerseFeed(
              api: api,
              game: CatalogItem(id: '11', kind: 'title', name: 'Race'),
              votes: const SizedBox.shrink(),
            ),
          ),
        ),
      );
      await t.pumpAndSettle();
      Future<void> tap(Finder f) async {
        await t.ensureVisible(f);
        await t.tap(f);
        await t.pumpAndSettle();
      }

      await tap(find.text('New post'));
      await t.enterText(find.byType(TextField), 'Track');
      await paste(t);
      expect(find.byTooltip('Remove attachment'), findsOneWidget);
      await tap(find.byTooltip('Close composer'));
      await tap(find.text('Save draft'));
      await tap(find.byTooltip('OpenVerse drafts'));
      await tap(find.text('Race'));
      expect(uploads, isEmpty);
      await tap(find.text('Post to OpenVerse'));
      expect(uploads.single, png);
    },
  );
}
