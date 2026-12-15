import 'package:share_plus/share_plus.dart' show XFile;
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:community/main.dart';
import 'package:community/shared/api.dart';
import 'package:community/shared/verse_feed.dart';

void main() {
  for (final width in [360.0, 941.0]) {
    testWidgets(
      'Save a reply and resume in the original thread from another feed $width',
      (tester) async {
        await tester.binding.setSurfaceSize(Size(width, 640));
        addTearDown(() => tester.binding.setSurfaceSize(null));
        final sent = <Map>[];
        bool allowed = true;
        final api = OpenPakApi(
          baseUrl: 'https://test.invalid',
          client: MockClient((req) async {
            final cmd = jsonDecode(req.body);
            if (['post', 'reply'].contains(cmd['action'])) sent.add(cmd);
            return http.Response(
              jsonEncode({
                'writable': allowed,
                'rules': true,
                'posts': [
                  {
                    'id': 'p1',
                    'body': 'Race today?',
                    'author': '@one',
                    'replies': 0,
                  },
                ],
              }),
              200,
            );
          }),
        );
        Future<void> room(String id) async {
          await tester.pumpWidget(
            MaterialApp(
              theme: desktopTheme(),
              home: Scaffold(
                body: VerseFeed(
                  key: ValueKey(id),
                  api: api,
                  game: CatalogItem(id: id, kind: 'room', name: '#$id'),
                  votes: const SizedBox.shrink(),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
        }

        Future<void> tap(Finder f) async {
          await tester.ensureVisible(f);
          await tester.tap(f);
          await tester.pumpAndSettle();
        }

        await room('english');
        await tap(find.text('Replies (0)'));
        await tap(find.text('Reply'));
        await tester.enterText(
          find.byType(TextField),
          'Keep this private until posted',
        );
        await tap(find.byType(FilterChip));
        await tap(find.byTooltip('Close composer'));
        await tap(find.text('Save draft'));
        expect(sent, isEmpty);
        await room('help');
        await tap(find.byTooltip('OpenVerse drafts'));
        expect(find.textContaining('Keep this private'), findsNothing);
        allowed = false;
        await tap(find.text('#english'));
        expect(find.textContaining('no longer available'), findsOneWidget);
        allowed = true;
        await tap(find.text('#english'));
        expect(find.text('Replying to Race today?'), findsOneWidget);
        expect(
          tester.widget<FilterChip>(find.byType(FilterChip)).selected,
          isTrue,
        );
        expect(sent, isEmpty);
        await tap(find.text('Post reply'));
        expect(sent.single['channel'], 'english');
        expect(sent.single['post'], 'p1');
        expect(sent.single['spoiler'], true);
        expect(sent.single['body'], 'Keep this private until posted');
        await tap(find.byTooltip('OpenVerse drafts'));
        expect(find.text('No saved posts or replies'), findsOneWidget);
        await tap(find.text('Close'));
        await tap(find.text('New post'));
        await tester.enterText(find.byType(TextField), 'original session only');
        await tap(find.byTooltip('Close composer'));
        await tap(find.text('Save draft'));
        await tap(find.byTooltip('OpenVerse drafts'));
        await tap(find.byTooltip('Delete draft'));
        await tap(find.text('Cancel'));
        await tap(find.text('#help'));
        await tester.enterText(find.byType(TextField), 'revised');
        await tap(find.byTooltip('Close composer'));
        await tap(find.text('Save draft'));
        await tap(find.byTooltip('OpenVerse drafts'));
        expect(find.byTooltip('Delete draft'), findsOneWidget);
        expect(find.textContaining('revised'), findsOneWidget);
        await tap(find.byTooltip('Delete draft'));
        await tap(find.text('Delete'));
        expect(find.text('No saved posts or replies'), findsOneWidget);
        await tap(find.text('Close'));
        await tap(find.text('New post'));
        await tester.enterText(find.byType(TextField), 'original session only');
        await tap(find.byTooltip('Close composer'));
        await tap(find.text('Save draft'));
        api.token = 'another';
        await room('second');
        await tap(find.byTooltip('OpenVerse drafts'));
        expect(find.text('No saved posts or replies'), findsOneWidget);
        expect(find.textContaining('original session'), findsNothing);
      },
    );
  }
  testWidgets(
    'Save the image locally and upload the original bytes only on publication',
    (tester) async {
      final fixture = File('assets/openpak.png');
      final bytes = fixture.readAsBytesSync();
      FilePicker.platform = _ImagePicker(_FixtureImage(fixture));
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
      await tester.pumpWidget(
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
      await tester.pumpAndSettle();
      Future<void> tap(Finder f) async {
        await tester.ensureVisible(f);
        await tester.tap(f);
        await tester.pumpAndSettle();
      }

      await tap(find.text('New post'));
      await tester.enterText(find.byType(TextField), 'Logo');
      await tap(find.textContaining('Add video'));
      await tester.pumpAndSettle();
      await tap(find.byTooltip('Close composer'));
      await tap(find.text('Save draft'));
      await tap(find.byTooltip('OpenVerse drafts'));
      expect(find.textContaining('Attachment'), findsOneWidget);
      await tap(find.text('Race'));
      expect(uploads, isEmpty);
      await tap(find.text('Post to OpenVerse'));
      expect(uploads.single, bytes);
    },
  );
}

class _ImagePicker extends FilePicker {
  _ImagePicker(this.file);
  final PlatformFile file;
  @override
  Future<FilePickerResult?> pickFiles({
    String? dialogTitle,
    String? initialDirectory,
    FileType type = FileType.any,
    List<String>? allowedExtensions,
    Function(FilePickerStatus)? onFileLoading,
    bool allowCompression = false,
    int compressionQuality = 0,
    bool allowMultiple = false,
    bool withData = false,
    bool withReadStream = false,
    bool lockParentWindow = false,
    bool readSequential = false,
  }) async => FilePickerResult([file]);
}

class _FixtureImage extends PlatformFile {
  _FixtureImage(File file)
    : super(
        name: 'logo.png',
        path: file.path,
        size: file.lengthSync(),
        bytes: file.readAsBytesSync(),
      );
  @override
  XFile get xFile => XFile.fromData(bytes!);
}
