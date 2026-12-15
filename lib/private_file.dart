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
  const PrivateDownload({super.key, required this.name, required this.fetch});
  final String name;
  final Future<Map<String, dynamic>> Function() fetch;
  @override
  State<PrivateDownload> createState() => _PrivateDownloadState();
}

class _PrivateDownloadState extends State<PrivateDownload> {
  bool busy = false;
  Future<void> save() async {
    final name = widget.name;
    setState(() => busy = true);
    try {
      final data = await widget.fetch();
      if (!mounted || name != widget.name) return;
      if (data['filename'] != name || !_filename.hasMatch(name)) {
        throw const FormatException();
      }
      final bytes = base64Decode(data['attachment']);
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
  Widget build(BuildContext context) => TextButton.icon(
    onPressed: busy ? null : save,
    icon: const Icon(Icons.download_outlined, size: 18),
    label: Text(
      busy ? 'Downloading…' : widget.name,
      overflow: TextOverflow.ellipsis,
      maxLines: 1,
    ),
  );
}
