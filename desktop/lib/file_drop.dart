import 'package:flutter/services.dart';
import 'package:flutter/gestures.dart' show HitTestResult;
import 'dart:io';
import 'package:desktop_drop/desktop_drop.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

extension FileDrop on Widget {
  Widget withFileDrop({
    required Object destination,
    required FocusNode editor,
    required bool enabled,
    required Future<void> Function(PlatformFile) attach,
    bool media = false,
  }) => _FileDrop(
    destination: destination,
    editor: editor,
    enabled: enabled,
    attach: attach,
    media: media,
    child: this,
  );
}

class _FileDrop extends StatefulWidget {
  const _FileDrop({
    required this.destination,
    required this.editor,
    required this.enabled,
    required this.attach,
    required this.media,
    required this.child,
  });
  final Object destination;
  final FocusNode editor;
  final bool enabled, media;
  final Future<void> Function(PlatformFile) attach;
  final Widget child;
  @override
  State<_FileDrop> createState() => _FileDropState();
}

class _FileDropState extends State<_FileDrop> {
  final surface = GlobalKey();
  bool hover = false, reading = false;
  int revision = 0;

  @override
  void didUpdateWidget(_FileDrop old) {
    super.didUpdateWidget(old);
    if (old.destination != widget.destination ||
        old.enabled != widget.enabled) {
      revision++;
      hover = false;
    }
  }

  // The plugin dispatches to every mounted listener, including hidden routes.
  bool visible(Offset point) {
    if (!mounted ||
        !widget.enabled ||
        ModalRoute.isCurrentOf(context) == false) {
      return false;
    }
    final hit = HitTestResult();
    WidgetsBinding.instance.hitTestInView(hit, point, View.of(context).viewId);
    final target = surface.currentContext?.findRenderObject();
    return hit.path.any((entry) => entry.target == target);
  }

  void highlight(bool value) {
    if (mounted && hover != value) setState(() => hover = value);
  }

  Future<void> drop(DropDoneDetails details) async {
    highlight(false);
    if (reading || !visible(details.globalPosition)) return;
    final stamp = revision;
    bool current() =>
        mounted && stamp == revision && visible(details.globalPosition);
    void reject(String text) {
      if (current()) {
        ScaffoldMessenger.maybeOf(
          context,
        )?.showSnackBar(SnackBar(content: Text(text)));
      }
    }

    reading = true;
    try {
      if (details.files.length != 1 || details.files.single is! DropItemFile) {
        reject('Drop one local file at a time.');
        return;
      }
      final path = details.files.single.path;
      if (!(Platform.isWindows
              ? RegExp(r'^[A-Za-z]:[\\/]').hasMatch(path)
              : path.startsWith('/')) ||
          await FileSystemEntity.type(path, followLinks: false) !=
              FileSystemEntityType.file) {
        reject('Choose a local file instead of a folder, link or shortcut.');
        return;
      }
      final file = File(path);
      final size = await file.length();
      if (!current()) return;
      await widget.attach(
        PlatformFile(name: file.uri.pathSegments.last, path: path, size: size),
      );
    } catch (_) {
      reject('Could not open this file. Try the attachment button.');
    } finally {
      reading = false;
    }
  }

  static const clipboard = MethodChannel('org.openpak.community/clipboard');

  bool accepts(EditableTextState field) =>
      mounted &&
      field.mounted &&
      widget.enabled &&
      widget.editor == field.widget.focusNode &&
      widget.editor.hasPrimaryFocus &&
      !field.widget.readOnly &&
      ModalRoute.isCurrentOf(context) != false;

  Future<void> paste(EditableTextState field, {bool imageOnly = false}) async {
    if (reading || !accepts(field)) return;
    final stamp = revision;
    final editor = widget.editor;
    var left = false;
    void trackFocus() {
      if (!editor.hasPrimaryFocus) left = true;
    }

    editor.addListener(trackFocus);
    bool current() => mounted && !left && stamp == revision && accepts(field);
    void reject(String text) {
      if (current()) {
        ScaffoldMessenger.maybeOf(
          field.context,
        )?.showSnackBar(SnackBar(content: Text(text)));
      }
    }

    reading = true;
    try {
      Uint8List? bytes;
      try {
        bytes = await clipboard
            .invokeMethod<Uint8List>('readPng')
            .timeout(const Duration(seconds: 5));
      } on PlatformException catch (e) {
        if (e.code == 'size') {
          reject('Choose a smaller screenshot, at most 4096 pixels per side.');
          return;
        }
        if (imageOnly) {
          reject('Unable to read the clipboard image.');
          return;
        }
      } catch (_) {
        if (imageOnly) {
          reject('Unable to read the clipboard image.');
          return;
        }
      }
      if (!current()) return;
      if (bytes == null) {
        if (imageOnly) {
          reject('Copy an image before pasting.');
          return;
        }
        await field.pasteText(SelectionChangedCause.keyboard);
        return;
      }
      final data = ByteData.sublistView(bytes);
      if (bytes.length < 24 ||
          data.getUint32(0) != 0x89504e47 ||
          data.getUint32(4) != 0x0d0a1a0a ||
          data.getUint32(12) != 0x49484452) {
        reject('Invalid clipboard image.');
        return;
      }
      final width = data.getUint32(16), height = data.getUint32(20);
      final limit = widget.media ? 8 : 1;
      if (width == 0 ||
          height == 0 ||
          width > 4096 ||
          height > 4096 ||
          width * height > (widget.media ? 12000000 : 8000000) ||
          bytes.length > limit * 1024 * 1024) {
        reject(
          'Screenshot too large. Crop it and try again (up to $limit MiB).',
        );
        return;
      }
      await widget.attach(
        PlatformFile(name: 'Screenshot.png', size: bytes.length, bytes: bytes),
      );
    } finally {
      editor.removeListener(trackFocus);
      reading = false;
    }
  }

  KeyEventResult handlePaste(FocusNode _, KeyEvent event) {
    final keys = HardwareKeyboard.instance;
    if (event is! KeyDownEvent ||
        event.logicalKey != LogicalKeyboardKey.keyV ||
        keys.isShiftPressed ||
        keys.isAltPressed ||
        !(Platform.isMacOS ? keys.isMetaPressed : keys.isControlPressed) ||
        !widget.editor.hasPrimaryFocus) {
      return KeyEventResult.ignored;
    }
    final field = widget.editor.context
        ?.findAncestorStateOfType<EditableTextState>();
    if (field == null || !accepts(field)) return KeyEventResult.ignored;
    paste(field);
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) {
    final active = widget.enabled && ModalRoute.isCurrentOf(context) != false;
    void move(DropEventDetails d) =>
        highlight(!reading && visible(d.globalPosition));
    final target = DropTarget(
      enable: active,
      onDragEntered: move,
      onDragUpdated: move,
      onDragExited: (_) => highlight(false),
      onDragDone: drop,
      child: Listener(
        key: surface,
        behavior: HitTestBehavior.opaque,
        child: Stack(
          fit: StackFit.passthrough,
          children: [
            widget.child,
            if (hover && active)
              Positioned.fill(
                child: IgnorePointer(
                  child: Container(
                    margin: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xf0102531),
                      border: Border.all(
                        color: const Color(0xff55dacb),
                        width: 2,
                      ),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Center(
                      child: Material(
                        type: MaterialType.transparency,
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              Icons.file_upload_outlined,
                              size: 32,
                              color: Color(0xff55dacb),
                            ),
                            const SizedBox(height: 8),
                            const Text(
                              'Drop to attach',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.bold,
                                color: Colors.white,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              widget.media
                                  ? 'GIF, PNG or JPEG · 8 MiB   /   MP4 · 16 MiB'
                                  : 'PNG, JPEG, TXT or LOG · 1 MiB',
                              textAlign: TextAlign.center,
                              style: const TextStyle(
                                fontSize: 12,
                                color: Colors.white70,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
    return Focus(
      canRequestFocus: false,
      skipTraversal: true,
      onKeyEvent: handlePaste,
      child: target,
    );
  }
}

VoidCallback? pasteImageAction(EditableTextState state) {
  final drop = state.context.findAncestorStateOfType<_FileDropState>();
  if (drop == null || !drop.accepts(state)) return null;
  return () {
    state.hideToolbar();
    drop.paste(state, imageOnly: true);
  };
}
