import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'api.dart';
import 'widgets.dart';

/// Public suggestions come from the displayed posts. Private ones are
/// resolved lazily from current member IDs, never from display names.
class MentionPicker extends StatefulWidget {
  const MentionPicker({
    super.key,
    required this.api,
    required this.controller,
    required this.focus,
    required this.child,
    this.members = const [],
    this.authors = const {},
  });
  final OpenPakApi api;
  final TextEditingController controller;
  final FocusNode focus;
  final Widget child;
  final List<String> members;
  final Map<String, String?> authors;
  @override
  State<MentionPicker> createState() => _MentionPickerState();
}

class _MentionPickerState extends State<MentionPicker> {
  static final _start = RegExp(
    r'''(?:^|[\s(\[{<'" ])(@(?:[a-zA-Z][a-zA-Z0-9]{0,14})?)$''',
  );
  static final _valid = RegExp(r'^@[a-zA-Z][a-zA-Z0-9]{5,14}$');
  final _scroll = ScrollController();
  final _profiles = <String, (String, String?)>{};
  final _loading = <String>{};
  int _index = 0, _generation = 0;
  bool _closed = false;
  String? _last;

  String? get token {
    final v = widget.controller.value;
    if (!widget.focus.hasFocus ||
        !v.selection.isValid ||
        !v.selection.isCollapsed ||
        !v.composing.isCollapsed) {
      return null;
    }
    final left = v.selection.textBefore(v.text);
    if (left.split(RegExp(r'\s')).last.contains('://')) return null;
    return _start.firstMatch(left)?.group(1);
  }

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_changed);
    widget.focus.addListener(_changed);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _changed();
    });
  }

  @override
  void didUpdateWidget(MentionPicker old) {
    super.didUpdateWidget(old);
    if (old.controller != widget.controller || old.focus != widget.focus) {
      old.controller.removeListener(_changed);
      old.focus.removeListener(_changed);
      widget.controller.addListener(_changed);
      widget.focus.addListener(_changed);
    }
    if (old.api != widget.api || !listEquals(old.members, widget.members)) {
      _reset();
      _resolve();
    }
  }

  void _reset() {
    _generation++;
    _profiles.clear();
    _loading.clear();
    _index = 0;
  }

  void _changed() {
    final current = token;
    if (current == _last) return;
    _last = current;
    _closed = false;
    _index = 0;
    if (_scroll.hasClients) _scroll.jumpTo(0);
    if (current == null) {
      _reset();
    } else {
      _resolve();
    }
    setState(() {});
  }

  void _resolve() {
    if (token == null || _closed) return;
    for (final id in widget.members) {
      if (id.isNotEmpty && _loading.add(id)) _load(id, _generation);
    }
  }

  Future<void> _load(String id, int generation) async {
    try {
      final data = await widget.api.playerCard(id);
      if (!mounted ||
          generation != _generation ||
          !widget.members.contains(id)) {
        return;
      }
      final handle = data['handle'] as String?;
      final photo = data['avatar_url'] as String?;
      if (handle == null ||
          ['blocked', 'self'].contains(data['relationship'])) {
        return;
      }
      setState(
        () => _profiles[id] = (
          handle.startsWith('@') ? handle : '@$handle',
          photo != null && photo.startsWith('/')
              ? widget.api.absolute(photo)
              : null,
        ),
      );
    } catch (_) {
      // A missing profile must never block typing or expose the raw ID.
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_changed);
    widget.focus.removeListener(_changed);
    _scroll.dispose();
    super.dispose();
  }

  void _pick(String handle) {
    final prefix = token;
    if (prefix == null ||
        !handle.toLowerCase().startsWith(prefix.toLowerCase())) {
      return;
    }
    final v = widget.controller.value;
    final start = v.selection.end - prefix.length;
    final rest = v.selection.textAfter(v.text);
    final tail = rest.replaceFirst(RegExp(r'^[A-Za-z0-9]*'), '');
    final insert = tail.isEmpty ? '$handle ' : handle;
    final text = v.text.substring(0, start) + insert + tail;
    widget.controller.value = TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: start + insert.length),
    );
    setState(() => _closed = true);
    widget.focus.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    final prefix = token?.toLowerCase();
    final candidates = {
      ...widget.authors,
      for (final id in widget.members)
        if (_profiles[id] case final profile?) profile.$1: profile.$2,
    };
    final options =
        candidates.keys
            .where(
              (h) =>
                  !_closed &&
                  prefix != null &&
                  _valid.hasMatch(h) &&
                  h.toLowerCase().startsWith(prefix),
            )
            .toList()
          ..sort();
    final index = _index.clamp(0, options.isEmpty ? 0 : options.length - 1);
    return Focus(
      canRequestFocus: false,
      skipTraversal: true,
      onKeyEvent: (_, event) {
        if (options.isEmpty ||
            event is KeyUpEvent ||
            HardwareKeyboard.instance.isShiftPressed ||
            HardwareKeyboard.instance.isControlPressed ||
            HardwareKeyboard.instance.isAltPressed ||
            HardwareKeyboard.instance.isMetaPressed) {
          return KeyEventResult.ignored;
        }
        final key = event.logicalKey;
        if (key == LogicalKeyboardKey.escape) {
          setState(() => _closed = true);
        } else if (key == LogicalKeyboardKey.arrowDown ||
            key == LogicalKeyboardKey.arrowUp) {
          setState(
            () => _index =
                (index + (key == LogicalKeyboardKey.arrowDown ? 1 : -1)) %
                options.length,
          );
          if (_scroll.hasClients) {
            _scroll.jumpTo(
              (_index * 164.0).clamp(0, _scroll.position.maxScrollExtent),
            );
          }
        } else if (key == LogicalKeyboardKey.tab ||
            key == LogicalKeyboardKey.enter ||
            key == LogicalKeyboardKey.numpadEnter) {
          _pick(options[index]);
        } else {
          return KeyEventResult.ignored;
        }
        return KeyEventResult.handled;
      },
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (options.isNotEmpty)
            TextFieldTapRegion(
              child: SizedBox(
                height: 44,
                child: ListView.builder(
                  controller: _scroll,
                  scrollDirection: Axis.horizontal,
                  itemExtent: 164,
                  itemCount: options.length,
                  itemBuilder: (_, i) {
                    final h = options[i];
                    return Padding(
                      padding: const EdgeInsets.only(right: 4, bottom: 4),
                      child: Material(
                        color: i == index
                            ? Theme.of(context).colorScheme.secondaryContainer
                            : Theme.of(
                                context,
                              ).colorScheme.surfaceContainerHigh,
                        borderRadius: BorderRadius.circular(10),
                        clipBehavior: Clip.antiAlias,
                        child: Semantics(
                          selected: i == index,
                          button: true,
                          child: InkWell(
                            canRequestFocus: false,
                            onTap: () => _pick(h),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                              ),
                              child: Row(
                                children: [
                                  SizedBox.square(
                                    dimension: 24,
                                    child: FittedBox(
                                      child: Avatar(
                                        name: h.substring(1),
                                        avatarUrl: candidates[h],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: Text(
                                      h,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 13,
                                        color: i == index
                                            ? Theme.of(
                                                context,
                                              ).colorScheme.onSecondaryContainer
                                            : null,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            ),
          widget.child,
        ],
      ),
    );
  }
}
