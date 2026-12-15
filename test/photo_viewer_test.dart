import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:openpak/chat_page.dart';
import 'package:openpak/group_messages.dart';
import 'package:openpak/theme.dart';
import 'localized.dart';
import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:openpak/api.dart';
import 'package:openpak/private_file.dart';
import 'package:openpak/photo_viewer.dart';

const image =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const payload = {'filename': 'race.png', 'attachment': image};

Future<void> settlePhoto(WidgetTester t) async {
  for (int n = 0; n < 100; n++) {
    await t.pump(const Duration(milliseconds: 20));
    if (find.byType(CircularProgressIndicator).evaluate().isEmpty ||
        find.byType(PhotoViewer).evaluate().isNotEmpty) {
      break;
    }
    await t.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 10)),
    );
  }
  await t.pumpAndSettle();
}

void main() {
  for (final group in [true, false]) {
    testWidgets(
      'A received picture uses the right conversation and does not reload during zoom (group $group)',
      (t) async {
        await t.binding.setSurfaceSize(const Size(360, 640));
        addTearDown(() => t.binding.setSurfaceSize(null));
        final reads = <Map>[];
        final api = OpenPakApi(
          baseUrl: 'https://test.invalid',
          token: 'a',
          client: MockClient((req) async {
            http.Response ok(Object o) => http.Response(jsonEncode(o), 200);
            if (req.url.path.endsWith('/me')) return ok({'account_id': 'me'});
            final cmd = req.method == 'GET' ? {} : jsonDecode(req.body);
            if (cmd['action'] == (group ? 'download' : 'download_dm')) {
              reads.add(cmd);
              return ok(payload);
            }
            if (req.method == 'GET' || cmd['action'] == 'history') {
              return ok({
                'members': ['me', 'a'],
                'owner': 'a',
                'messages': [
                  if (group || req.url.queryParameters['after'] == '0')
                    {
                      'id': 17,
                      'revision': 1,
                      'author': 'a',
                      'from_account': 'a',
                      'at': '2026-01-02T03:04:05Z',
                      'body': 'Caption',
                      'filename': 'race.png',
                    },
                ],
              });
            }
            return ok({});
          }),
        );
        await t.pumpWidget(
          localizedApp(
            theme: openPakDark(),
            home: group
                ? GroupConversation(
                    api: api,
                    id: 'a',
                    title: 'Game',
                    names: const {},
                  )
                : ChatPage(api: api, peer: 'a', name: 'Friend'),
          ),
        );
        await t.pump();
        await settlePhoto(t);
        expect(reads.single[group ? 'room' : 'target'], 'a');
        expect(reads.single['message'], 17);
        await t.tap(find.byTooltip('Open image'));
        await settlePhoto(t);
        await t.tap(find.byTooltip('Zoom in'));
        await t.pump();
        expect(reads.length, 2);
        await t.tap(find.byTooltip('Close image'));
        await t.pumpAndSettle();
        await t.pumpWidget(const SizedBox());
      },
    );
  }

  for (final width in [360.0, 941.0]) {
    testWidgets(
      'Image opens with fresh access, zooms and disappears with the message at $width',
      (t) async {
        await t.binding.setSurfaceSize(Size(width, 540));
        addTearDown(() => t.binding.setSurfaceSize(null));
        final api = OpenPakApi(
          baseUrl: 'https://test.invalid',
          token: 'session',
        );
        int reads = 0;
        final present = ValueNotifier(true);
        await t.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: ValueListenableBuilder(
                valueListenable: present,
                builder: (_, exists, _) => exists
                    ? PrivateDownload(
                        api: api,
                        name: 'race.png',
                        fetch: () async {
                          reads++;
                          return payload;
                        },
                      )
                    : const SizedBox(),
              ),
            ),
          ),
        );
        await settlePhoto(t);
        expect(reads, 1);
        expect(find.byTooltip('Open image'), findsOneWidget);
        await t.tap(find.byTooltip('Open image'));
        await settlePhoto(t);
        expect(reads, 2);
        expect(find.byType(PhotoViewer), findsOneWidget);
        final viewer = t.widget<InteractiveViewer>(
          find.byType(InteractiveViewer),
        );
        double scale() =>
            viewer.transformationController!.value.getMaxScaleOnAxis();
        await t.tap(find.byTooltip('Zoom in'));
        await t.pump();
        expect(scale(), 2);
        await t.tap(find.byTooltip('Fit image'));
        await t.pump();
        expect(scale(), 1);
        present.value = false;
        await t.pumpAndSettle();
        expect(find.byType(PhotoViewer), findsNothing);
        expect(t.takeException(), isNull);
      },
    );
  }
  testWidgets(
    'Revoked opening hides preview, retries and rejects mismatched responses',
    (t) async {
      final api = OpenPakApi(baseUrl: 'https://test.invalid', token: 'one');
      var reads = 0;
      await t.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: PrivateDownload(
              api: api,
              name: 'race.png',
              fetch: () async {
                reads++;
                if (reads == 2) throw StateError('access denied');
                if (reads == 3) return {...payload, 'filename': 'other.png'};
                return payload;
              },
            ),
          ),
        ),
      );
      await settlePhoto(t);
      await t.tap(find.byTooltip('Open image'));
      await settlePhoto(t);
      expect(find.byType(PhotoViewer), findsNothing);
      expect(find.byTooltip('Retry image preview'), findsOneWidget);
      await t.tap(find.byTooltip('Retry image preview'));
      await settlePhoto(t);
      expect(find.byTooltip('Retry image preview'), findsOneWidget);
      await t.tap(find.byTooltip('Retry image preview'));
      await settlePhoto(t);
      expect(find.byTooltip('Open image'), findsOneWidget);
      expect(reads, 4);
    },
  );
  testWidgets('Never display bytes returned after a session change', (t) async {
    final api = OpenPakApi(baseUrl: 'https://test.invalid', token: 'one');
    final response = Completer<Map<String, dynamic>>();
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PrivateDownload(
            api: api,
            name: 'race.png',
            fetch: () => response.future,
          ),
        ),
      ),
    );
    api.token = 'two';
    response.complete(payload);
    await settlePhoto(t);
    expect(find.byTooltip('Retry image preview'), findsOneWidget);
  });
  testWidgets('Draft previews open locally before send', (t) async {
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: DraftThumbnail(PrivateFile('my.jpg.png', base64Decode(image))),
        ),
      ),
    );
    await settlePhoto(t);
    await t.tap(find.byTooltip('Open image'));
    await settlePhoto(t);
    expect(find.byType(PhotoViewer), findsOneWidget);
    await t.tap(find.byTooltip('Close image'));
    await t.pumpAndSettle();
    expect(find.byType(PhotoViewer), findsNothing);
  });
}
