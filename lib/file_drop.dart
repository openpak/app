import 'package:file_picker/file_picker.dart';
import 'package:flutter/widgets.dart';

// Desktop preparation substitutes the native implementation.
extension FileDrop on Widget {
  Widget withFileDrop({
    required Object destination,
    required FocusNode editor,
    required bool enabled,
    required Future<void> Function(PlatformFile) attach,
    bool media = false,
  }) => this;
}

VoidCallback? pasteImageAction(EditableTextState state) => null;
