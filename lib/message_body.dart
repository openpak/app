import 'file_drop.dart';
import 'package:flutter/services.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'open_url.dart';

// Redact even an unfinished pair in a server-truncated excerpt.
final _spoiler = RegExp(r'\|\|([\s\S]*?)(?:\|\||$)');
String messagePreview(String text) => text.replaceAll(_spoiler, '[spoiler]');

Uri? messageLink(String raw) {
  if (RegExp(r'[\s\\\x00-\x1f\u202a-\u202e\u2066-\u2069]').hasMatch(raw)) {
    return null;
  }
  final uri = Uri.tryParse(raw);
  if (uri == null ||
      !['https', 'http'].contains(uri.scheme) ||
      uri.host.isEmpty ||
      uri.authority.contains('@') ||
      uri.userInfo.isNotEmpty) {
    return null;
  }
  return uri;
}

Future<void> confirmMessageLink(BuildContext context, Uri uri) async {
  final yes = await showDialog<bool>(
    context: context,
    useRootNavigator: false,
    builder: (ctx) => AlertDialog(
      title: const Text('Open external link?'),
      scrollable: true,
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            uri.authority,
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          SelectableText(uri.toString(), textDirection: TextDirection.ltr),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx, false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(ctx, true),
          child: const Text('Open link'),
        ),
      ],
    ),
  );
  if (yes == true && context.mounted) {
    try {
      await openExternalUrl(uri);
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.maybeOf(
          context,
        )?.showSnackBar(const SnackBar(content: Text('Could not open link')));
      }
    }
  }
}

void _apply(EditableTextState state, TextEditingValue value, String mark) {
  final s = value.selection;
  if (!s.isValid ||
      s.isCollapsed ||
      !value.composing.isCollapsed ||
      state.widget.readOnly) {
    return;
  }
  state.hideToolbar();
  if (state.textEditingValue != value) return;
  final token = mark == "`" && s.textInside(value.text).contains('\n')
      ? '```'
      : mark;
  final text = value.text.replaceRange(
    s.start,
    s.end,
    '$token${s.textInside(value.text)}$token',
  );
  final next = TextEditingValue(
    text: text,
    selection: TextSelection.collapsed(offset: s.end + 2 * token.length),
  );
  if (state.widget.inputFormatters?.any(
        (f) => f.formatEditUpdate(value, next).text != text,
      ) ??
      false) {
    ScaffoldMessenger.maybeOf(state.context)?.showSnackBar(
      const SnackBar(content: Text('Formatting exceeds the message limit')),
    );
    return;
  }
  state.userUpdateTextEditingValue(next, SelectionChangedCause.toolbar);
}

class MessageShortcuts extends StatelessWidget {
  const MessageShortcuts({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Focus(
    canRequestFocus: false,
    skipTraversal: true,
    onKeyEvent: (_, event) {
      final keys = HardwareKeyboard.instance;
      if (event is! KeyDownEvent ||
          keys.isAltPressed ||
          !(keys.isControlPressed || keys.isMetaPressed)) {
        return KeyEventResult.ignored;
      }
      final mark = (keys.isShiftPressed
          ? {LogicalKeyboardKey.keyS: '||', LogicalKeyboardKey.keyX: '~~'}
          : {
              LogicalKeyboardKey.keyB: '**',
              LogicalKeyboardKey.keyI: '*',
              LogicalKeyboardKey.keyU: '__',
              LogicalKeyboardKey.keyE: '`',
            })[event.logicalKey];
      final state = FocusManager.instance.primaryFocus?.context
          ?.findAncestorStateOfType<EditableTextState>();
      if (mark == null ||
          state == null ||
          state.textEditingValue.selection.isCollapsed) {
        return KeyEventResult.ignored;
      }
      _apply(state, state.textEditingValue, mark);
      return KeyEventResult.handled;
    },
    child: child,
  );
}

/// Adds formatting to the platform's standard selection menu. Apply the edit
/// through EditableText so length limits, undo, drafts and retry state agree.
Widget messageSelectionMenu(BuildContext context, EditableTextState state) {
  final value = state.textEditingValue;
  final s = value.selection;
  return AdaptiveTextSelectionToolbar.buttonItems(
    anchors: state.contextMenuAnchors,
    buttonItems: [
      ...state.contextMenuButtonItems,
      if (pasteImageAction(state) case final paste?)
        ContextMenuButtonItem(label: 'Paste image', onPressed: paste),
      if (s.isValid && !s.isCollapsed && !state.widget.readOnly)
        for (final (label, mark) in const [
          ('Bold', '**'),
          ('Italic', '*'),
          ('Underline', '__'),
          ('Strike', '~~'),
          ('Code', '`'),
          ('Spoiler', '||'),
        ])
          ContextMenuButtonItem(
            label: label,
            onPressed: () {
              _apply(state, value, mark);
            },
          ),
    ],
  );
}

class MessageBody extends StatefulWidget {
  const MessageBody(this.text, {super.key, this.style});
  final String text;
  final TextStyle? style;
  @override
  State<MessageBody> createState() => _MessageBodyState();
}

class _MessageBodyState extends State<MessageBody> {
  final revealed = <int>{};
  final taps = <TapGestureRecognizer>[];
  static final _tokens = RegExp(
    r'```[\s\S]+?```|`[^`\n]+`|'
    r'\[[^\]\n]+\]\(https?://[^\s)]+\)|https?://[^\s<>]+|'
    r'\*\*\*[^\n]+?\*\*\*|\*\*[^\n]+?\*\*|__[^\n]+?__|~~[^\n]+?~~|\*[^*\n]+\*|'
    r'(?<!\w)_[^_\n]+_(?!\w)|^> |^#{1,3} |^[-*] ',
    multiLine: true,
    caseSensitive: false,
  );
  @override
  void didUpdateWidget(MessageBody old) {
    super.didUpdateWidget(old);
    if (old.text != widget.text) revealed.clear();
  }

  void resetTaps() {
    for (final t in taps) {
      t.dispose();
    }
    taps.clear();
  }

  @override
  void dispose() {
    resetTaps();
    super.dispose();
  }

  TapGestureRecognizer tap(VoidCallback action) {
    final t = TapGestureRecognizer()..onTap = action;
    taps.add(t);
    return t;
  }

  // Use only text and explicit link actions. Never fetch embedded resources.
  List<InlineSpan> format(String source, ColorScheme colors, [int depth = 0]) {
    if (depth >= 4) return [TextSpan(text: source)];
    final spans = <InlineSpan>[];
    int at = 0;
    for (final m in _tokens.allMatches(source)) {
      if (m.start < at) continue;
      if (m.start > at) {
        spans.add(TextSpan(text: source.substring(at, m.start)));
      }
      final raw = m[0]!;
      at = m.end;
      if (raw.startsWith('`')) {
        final n = raw.startsWith('```') && raw.length >= 7 ? 3 : 1;
        spans.add(
          TextSpan(
            text: raw.substring(n, raw.length - n),
            style: TextStyle(
              fontFamily: 'monospace',
              backgroundColor: colors.surfaceContainerHighest,
            ),
          ),
        );
      } else if (raw.startsWith('[') || raw.toLowerCase().startsWith('http')) {
        final masked = raw.startsWith('[');
        final labelEnd = raw.indexOf('](');
        final target = masked
            ? raw.substring(labelEnd + 2, raw.length - 1)
            : raw.replaceFirst(RegExp(r'[.,;:!?)]+$'), '');
        final uri = messageLink(target);
        if (uri == null) {
          spans.add(TextSpan(text: raw));
          continue;
        }
        spans.add(
          TextSpan(
            text: masked ? '${raw.substring(1, labelEnd)} ↗' : target,
            style: TextStyle(
              color: colors.primary,
              decoration: TextDecoration.underline,
            ),
            recognizer: tap(() => confirmMessageLink(context, uri)),
            mouseCursor: SystemMouseCursors.click,
          ),
        );
        if (!masked && target.length != raw.length) {
          spans.add(TextSpan(text: raw.substring(target.length)));
        }
      } else if (raw.endsWith(' ') &&
          (raw.startsWith('>') || raw.startsWith('#'))) {
        final end = source.indexOf('\n', at);
        final line = source.substring(at, end == -1 ? source.length : end);
        final quote = raw.startsWith('>');
        spans.add(
          TextSpan(
            text: quote ? '▎ ' : null,
            children: format(line, colors, depth + 1),
            style: quote
                ? TextStyle(
                    color: colors.onSurfaceVariant,
                    fontStyle: FontStyle.italic,
                  )
                : TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 21 - raw.length * 1.5,
                  ),
          ),
        );
        at += line.length;
      } else if (raw == '- ' || raw == '* ') {
        spans.add(const TextSpan(text: '• '));
      } else {
        final count =
            raw.length >= 7 && raw.startsWith('***') && raw.endsWith('***')
            ? 3
            : raw.startsWith('**') ||
                  raw.startsWith('__') ||
                  raw.startsWith('~~')
            ? 2
            : 1;
        spans.add(
          TextSpan(
            children: format(
              raw.substring(count, raw.length - count),
              colors,
              depth + 1,
            ),
            style: TextStyle(
              fontWeight: raw.startsWith('**') ? FontWeight.bold : null,
              fontStyle: count.isOdd ? FontStyle.italic : null,
              decoration: raw.startsWith('~~')
                  ? TextDecoration.lineThrough
                  : raw.startsWith('__')
                  ? TextDecoration.underline
                  : null,
            ),
          ),
        );
      }
    }
    if (at < source.length) spans.add(TextSpan(text: source.substring(at)));
    return spans;
  }

  @override
  Widget build(BuildContext context) {
    resetTaps();
    final body = widget.text;
    if (!body.contains('||') && !_tokens.hasMatch(body)) {
      return SelectableText(body, style: widget.style);
    }
    final colors = Theme.of(context).colorScheme;
    final parts = <InlineSpan>[];
    int at = 0;
    for (final m in _spoiler.allMatches(body)) {
      parts.addAll(format(body.substring(at, m.start), colors));
      final shown = revealed.contains(m.start);
      parts.add(
        TextSpan(
          text: shown ? '[hide] ' : '[spoiler]',
          semanticsLabel: shown ? 'Hide spoiler' : 'Show spoiler',
          recognizer: tap(
            () => setState(() {
              if (shown) {
                revealed.remove(m.start);
              } else {
                revealed.add(m.start);
              }
            }),
          ),
          mouseCursor: SystemMouseCursors.click,
          style: TextStyle(
            fontWeight: FontWeight.w600,
            color: colors.onSecondaryContainer,
            backgroundColor: colors.secondaryContainer,
          ),
        ),
      );
      if (shown) parts.addAll(format(m[1]!, colors));
      at = m.end;
    }
    parts.addAll(format(body.substring(at), colors));
    return SelectionArea(
      child: Text.rich(TextSpan(children: parts), style: widget.style),
    );
  }
}
