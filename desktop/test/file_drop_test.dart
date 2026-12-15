import 'dart:convert';
import 'dart:io';
import 'package:community/main.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/chat_page.dart';
import 'package:community/shared/l10n.dart';
import 'package:community/shared/verse_feed.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  late Directory dir;
  late File text;
  setUp(() {
    dir = Directory.systemTemp.createTempSync('drop test ');
    text = File('${dir.path}/test file.txt')
      ..writeAsStringSync('private draft');
  });
  tearDown(() => dir.deleteSync(recursive: true));
  Future<void> event(WidgetTester t, String method, Object args) async {
    await t.binding.defaultBinaryMessenger.handlePlatformMessage(
      'desktop_drop',
      const StandardMethodCodec().encodeMethodCall(MethodCall(method, args)),
      (_) {},
    );
  }

  Future<void> drop(WidgetTester t, List<String> uris, {Finder? until}) async {
    await t.runAsync(() async {
      await event(t, 'performOperation_linux', [
        uris.join('\r\n'),
        [400.0, 300.0],
      ]);
      if (until == null) {
        await Future<void>.delayed(const Duration(milliseconds: 100));
      }
    });
    // The native drop callback reads files asynchronously, outside fake time.
    // Wait for the actual editor state even on a busy filesystem.
    if (until != null) {
      final watch = Stopwatch()..start();
      do {
        await t.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 25)),
        );
        await t.pump();
      } while (until.evaluate().isEmpty &&
          watch.elapsed < const Duration(seconds: 8));
    }
    await t.pumpAndSettle();
  }

  Widget app(Widget child) => MaterialApp(
    theme: desktopTheme(),
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: child,
  );
  testWidgets(
    'DM drop highlights, respects a modal, stages one file and never auto-sends',
    (t) async {
      final requests = <Map>[];
      final api = OpenPakApi(
        baseUrl: 'https://test.invalid',
        token: 'self',
        client: MockClient((req) async {
          if (req.method == 'POST') requests.add(jsonDecode(req.body));
          return http.Response('{"messages":[]}', 200);
        }),
      );
      await t.pumpWidget(
        app(ChatPage(api: api, peer: 'other', name: 'Friend')),
      );
      await t.pumpAndSettle();
      final uri = text.uri.toString();
      final context = t.element(find.byType(ChatPage));
      showDialog<void>(
        context: context,
        builder: (_) => const AlertDialog(title: Text('Above')),
      );
      await t.pumpAndSettle();
      await drop(t, [uri]);
      Navigator.pop(context);
      await t.pumpAndSettle();
      expect(find.text('test file.txt'), findsNothing);
      await event(t, 'entered', [400.0, 300.0]);
      await t.pump();
      expect(find.text('Drop to attach'), findsOneWidget);
      await drop(t, [uri], until: find.text('test file.txt'));
      expect(find.text('test file.txt'), findsOneWidget);
      expect(find.text('Drop to attach'), findsNothing);
      final other = File('${dir.path}/second.txt')
        ..writeAsStringSync('replacement');
      await drop(t, [other.uri.toString()]);
      expect(find.text('test file.txt'), findsOneWidget);
      await t.tap(find.byTooltip('Remove attachment'));
      await t.pumpAndSettle();
      await drop(t, [uri, other.uri.toString()]);
      expect(find.text('test file.txt'), findsNothing);
      expect(find.text('Drop one local file at a time.'), findsOneWidget);
      await drop(t, ['https://test.invalid/log.txt']);
      await drop(t, [dir.uri.toString()]);
      expect(find.byTooltip('Remove attachment'), findsNothing);
      expect(requests, isEmpty);
      await t.pumpWidget(const SizedBox());
    },
  );
  testWidgets('OpenVerse reply accepts media only inside the editor', (
    t,
  ) async {
    final sent = <Map>[];
    final api = OpenPakApi(
      baseUrl: 'https://test.invalid',
      client: MockClient((req) async {
        final cmd = jsonDecode(req.body);
        if (['post', 'reply'].contains(cmd['action'])) sent.add(cmd);
        return http.Response(
          jsonEncode({
            'writable': true,
            'rules': true,
            'posts': [
              {'id': 'p1', 'body': 'Hello', 'author': '@one', 'replies': 0},
            ],
          }),
          200,
        );
      }),
    );
    await t.pumpWidget(
      app(
        Scaffold(
          body: VerseFeed(
            api: api,
            game: CatalogItem(id: 'english', kind: 'room', name: '#english'),
            votes: const SizedBox.shrink(),
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
    for (final name in ['Replies (0)', 'Reply']) {
      await t.tap(find.text(name));
      await t.pumpAndSettle();
    }
    await drop(t, [
      text.uri.toString(),
    ], until: find.textContaining('Choose a GIF'));
    expect(find.textContaining('Choose a GIF'), findsOneWidget);
    final image = File('${dir.path}/image.png')
      ..writeAsBytesSync(
        base64Decode(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        ),
      );
    await drop(t, [
      image.uri.toString(),
    ], until: find.byTooltip('Remove attachment'));
    expect(find.byTooltip('Remove attachment'), findsOneWidget);
    expect(sent, isEmpty);
    await t.pumpWidget(const SizedBox());
  });
}
