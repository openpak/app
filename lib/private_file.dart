import 'dart:typed_data';
import 'dart:ui' as ui;
import 'photo_viewer.dart';
import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'api.dart';
import 'widgets.dart';

final _filename = RegExp(
  r'^[a-zA-Z0-9][a-zA-Z0-9_. ()-]*\.(png|jpe?g|log|txt)$',
  caseSensitive: false,
);

Future<PrivateFile?> pickPrivateFile(
  BuildContext context, [
  PlatformFile? dropped,
]) async {
  try {
    final file =
        dropped ??
        (await FilePicker.platform.pickFiles(
          type: FileType.custom,
          allowedExtensions: ['png', 'jpg', 'jpeg', 'log', 'txt'],
          withData: false,
        ))?.files.single;
    if (file == null) return null;
    if (file.size < 1 ||
        file.size > 1048576 ||
        file.name.length > 96 ||
        !_filename.hasMatch(file.name)) {
      if (context.mounted) {
        showToast(
          context,
          'Choose a PNG, JPEG, TXT or LOG up to 1 MiB with a short, simple filename.',
        );
      }
      return null;
    }
    final data = file.bytes ?? await File(file.path!).readAsBytes();
    if (data.length != file.size) throw const FormatException();
    return PrivateFile(file.name, data);
  } catch (_) {
    if (context.mounted) showToast(context, 'Could not open this file.');
    return null;
  }
}

class PrivateDownload extends StatefulWidget {
  const PrivateDownload({
    super.key,
    required this.api,
    required this.name,
    required this.fetch,
    this.size,
  });
  final OpenPakApi api;
  final int? size;
  final String name;
  final Future<Map<String, dynamic>> Function() fetch;
  @override
  State<PrivateDownload> createState() => _PrivateDownloadState();
}

class _PrivateDownloadState extends State<PrivateDownload> {
  late final ConversationDrafts session;
  @override
  void initState() {
    super.initState();
    session = widget.api.drafts;
  }

  bool busy = false;
  Future<Uint8List> read() async {
    final name = widget.name;
    if (session != widget.api.drafts) throw StateError('Session changed');
    final data = await widget.fetch();
    final encoded = data['attachment'];
    if (!mounted ||
        session != widget.api.drafts ||
        data['filename'] != name ||
        !_filename.hasMatch(name) ||
        encoded is! String ||
        encoded.length > 1398104) {
      throw const FormatException();
    }
    final bytes = base64Decode(encoded);
    if (bytes.isEmpty || bytes.length > 1048576) throw const FormatException();
    return bytes;
  }

  Future<void> save() async {
    final name = widget.name;
    setState(() => busy = true);
    try {
      final bytes = await read();
      if (!mounted || name != widget.name) return;
      final path = await FilePicker.platform.saveFile(
        fileName: name,
        bytes: bytes,
      );
      if (path == null) return;
      if (!Platform.isAndroid && !Platform.isIOS) {
        await File(path).writeAsBytes(bytes);
      }
      if (mounted) showToast(context, 'Attachment saved');
    } catch (_) {
      if (mounted) {
        showToast(context, 'File unavailable or could not be saved.');
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      if (_image.hasMatch(widget.name)) _Photo(name: widget.name, read: read),
      TextButton.icon(
        onPressed: busy ? null : save,
        icon: const Icon(Icons.download_outlined, size: 18),
        label: Text(
          busy
              ? 'Downloading…'
              : widget.size == null
              ? widget.name
              : '${widget.name} · ${(widget.size! / 1024).ceil()} KB',
          overflow: TextOverflow.ellipsis,
          maxLines: 1,
        ),
      ),
    ],
  );
}

final _image = RegExp(r'\.(png|jpe?g)$', caseSensitive: false);

class DraftThumbnail extends StatelessWidget {
  const DraftThumbnail(this.file, {super.key});
  final PrivateFile file;
  @override
  Widget build(BuildContext context) => _image.hasMatch(file.name)
      ? _Photo(
          key: ObjectKey(file),
          name: file.name,
          read: () async => file.bytes,
          draft: true,
        )
      : const Icon(Icons.insert_drive_file_outlined);
}

// Private media lives only as long as its message or draft. Do not put
// authenticated images or their original bytes into Flutter's global cache.
Future<ui.Image> _decode(Uint8List bytes, int limit) async {
  final buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
  try {
    final descriptor = await ui.ImageDescriptor.encoded(buffer);
    try {
      final w = descriptor.width, h = descriptor.height;
      if (w > 4096 || h > 4096 || w * h > 8000000) {
        throw const FormatException();
      }
      final codec = await descriptor.instantiateCodec(
        targetWidth: w >= h && w > limit ? limit : null,
        targetHeight: h > w && h > limit ? limit : null,
      );
      try {
        return (await codec.getNextFrame()).image;
      } finally {
        codec.dispose();
      }
    } finally {
      descriptor.dispose();
    }
  } finally {
    buffer.dispose();
  }
}

class _Photo extends StatefulWidget {
  const _Photo({
    super.key,
    required this.name,
    required this.read,
    this.draft = false,
  });
  final String name;
  final Future<Uint8List> Function() read;
  final bool draft;
  @override
  State<_Photo> createState() => _PhotoState();
}

class _PhotoState extends State<_Photo> {
  ui.Image? thumb;
  bool loading = true;
  DialogRoute<void>? viewer;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load({bool expand = false}) async {
    try {
      final bytes = await widget.read();
      if (!mounted) return;
      final image = await _decode(
        bytes,
        expand
            ? 4096
            : widget.draft
            ? 96
            : 480,
      );
      if (!mounted) {
        image.dispose();
        return;
      }
      if (!expand) {
        thumb = image;
        return;
      }
      final route = DialogRoute<void>(
        context: context,
        builder: (_) => PhotoViewer(
          title: widget.name,
          picture: RawImage(image: image, fit: BoxFit.contain),
        ),
      );
      viewer = route;
      setState(() => loading = false);
      try {
        await Navigator.of(context).push(route);
        await route.completed;
      } finally {
        viewer = null;
        image.dispose();
      }
    } catch (_) {
      thumb?.dispose();
      thumb = null;
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  void dispose() {
    thumb?.dispose();
    thumb = null;
    final route = viewer;
    if (route != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (route.isActive) route.navigator?.removeRoute(route);
      });
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final retry = thumb == null;
    return SizedBox(
      width: widget.draft ? 40 : 244,
      height: widget.draft ? 40 : 148,
      child: Material(
        color: Colors.black26,
        borderRadius: BorderRadius.circular(9),
        clipBehavior: Clip.antiAlias,
        child: Tooltip(
          message: retry ? 'Retry image preview' : 'Open image',
          child: InkWell(
            onTap: loading || viewer != null
                ? null
                : () {
                    setState(() => loading = true);
                    load(expand: !retry);
                  },
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (thumb != null)
                  RawImage(
                    image: thumb,
                    fit: widget.draft ? BoxFit.cover : BoxFit.contain,
                  ),
                if (loading)
                  const Center(
                    child: SizedBox.square(
                      dimension: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  )
                else if (retry)
                  Center(
                    child: widget.draft
                        ? const Icon(Icons.broken_image_outlined)
                        : const Text('Preview unavailable · Retry'),
                  )
                else if (!widget.draft)
                  const Positioned(
                    right: 6,
                    bottom: 6,
                    child: CircleAvatar(
                      radius: 13,
                      backgroundColor: Colors.black54,
                      child: Icon(
                        Icons.open_in_full,
                        size: 14,
                        color: Colors.white,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
