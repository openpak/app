import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'api.dart';
import 'emoji_data.dart';

void registerEmojiLicense() {
  LicenseRegistry.addLicense(() async* {
    yield const LicenseEntryWithLineBreaks(['Unicode Emoji'], emojiLicense);
  });
}

class _Emoji {
  _Emoji(this.group, this.symbol, this.label);
  final String group, symbol, label;
  static const aliases = {
    '😂': 'joy lol tears',
    '🤣': 'rofl',
    '❤️': 'heart love',
    '👍': '+1 like approve',
    '👎': '-1 dislike',
    '🎉': 'party tada celebrate',
    '🎮': 'controller gaming gamepad',
    '😍': 'heart eyes',
    '😄': 'smile happy',
    '😆': 'laughing',
    '🙏': 'pray thanks',
    '💯': '100',
    '👋': 'wave hello',
    '🔥': 'lit',
    '🏆': 'winner trophy',
    '💀': 'skull dead',
    '😭': 'sob',
    '😊': 'blush',
    '✅': 'check done',
    '🫡': 'salute',
    '💔': 'broken heart',
  };
  late final String search = ('$label $symbol ${aliases[symbol] ?? ''}')
      .toLowerCase();
}

final _catalog = emojiRows
    .split('\n')
    .map((line) {
      final fields = line.split('|');
      return _Emoji(fields[0], fields[1], fields[2]);
    })
    .toList(growable: false);
final _categories = _catalog.map((e) => e.group).toSet();
final _history = Expando<List<_Emoji>>();

List<_Emoji> _find(String input) {
  final terms = input
      .toLowerCase()
      .replaceAll('_', ' ')
      .trim()
      .split(RegExp(r'\s+'));
  final results = _catalog.where((e) => terms.every(e.search.contains));
  final exact = terms.join(' ');
  return {
    for (final e in results)
      if (e.label.toLowerCase() == exact ||
          e.symbol == exact ||
          (_Emoji.aliases[e.symbol] ?? '').split(' ').contains(exact))
        e,
    ...results,
  }.toList();
}

class EmojiComposer extends StatefulWidget {
  const EmojiComposer({
    super.key,
    required this.api,
    required this.child,
    required this.maxBytes,
    this.maxRunes,
  });
  final OpenPakApi api;
  final TextField child;
  final int maxBytes;
  final int? maxRunes;
  @override
  State<EmojiComposer> createState() => _EmojiComposerState();
}

class _EmojiComposerState extends State<EmojiComposer> {
  static final _code = RegExp(r'(?:^|\s)(:[A-Za-z0-9_+\-]{2,40}:?)$');
  TextEditingController get input => widget.child.controller!;
  FocusNode get focus => widget.child.focusNode!;
  String? query;
  int selected = 0;
  List<_Emoji> options = [];
  List<_Emoji> get recent => _history[widget.api.drafts] ??= <_Emoji>[];

  @override
  void initState() {
    super.initState();
    input.addListener(changed);
    focus.addListener(changed);
  }

  @override
  void didUpdateWidget(EmojiComposer old) {
    super.didUpdateWidget(old);
    if (old.child.controller != input || old.child.focusNode != focus) {
      old.child.controller!.removeListener(changed);
      old.child.focusNode!.removeListener(changed);
      input.addListener(changed);
      focus.addListener(changed);
      query = null;
      options = [];
    }
  }

  @override
  void dispose() {
    focus.removeListener(changed);
    input.removeListener(changed);
    super.dispose();
  }

  void changed() {
    final v = input.value;
    final next =
        focus.hasFocus &&
            v.selection.isValid &&
            v.selection.isCollapsed &&
            v.composing.isCollapsed
        ? _code.firstMatch(v.selection.textBefore(v.text))?.group(1)
        : null;
    if (next == query) return;
    setState(() {
      selected = 0;
      query = next;
      options = next == null
          ? []
          : _find(next.replaceAll(':', '')).take(6).toList();
    });
  }

  void insert(_Emoji item, TextEditingValue draft, String? prefix) {
    if (widget.child.readOnly || draft.text != input.text) return;
    final s = draft.selection.isValid
        ? draft.selection
        : TextSelection.collapsed(offset: draft.text.length);
    final start = s.start - (prefix?.length ?? 0);
    final text = draft.text.replaceRange(start, s.end, item.symbol);
    if (utf8.encode(text).length > widget.maxBytes ||
        (widget.maxRunes != null && text.runes.length > widget.maxRunes!) ||
        (widget.child.maxLength != null &&
            text.characters.length > widget.child.maxLength!)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Emoji exceeds the message limit')),
      );
      return;
    }
    recent
      ..remove(item)
      ..insert(0, item);
    if (recent.length > 24) recent.removeLast();
    input.value = TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: start + item.symbol.length),
    );
    widget.child.onChanged?.call(text);
    focus.requestFocus();
  }

  Future<void> open() async {
    if (widget.child.readOnly) return;
    final draft = input.value;
    final prefix = query;
    final session = widget.api.drafts;
    final result = await showDialog<_Emoji>(
      context: context,
      useRootNavigator: false,
      builder: (_) => _EmojiDialog(
        recent: recent,
        initial: prefix?.replaceAll(':', '') ?? '',
      ),
    );
    if (!mounted || session != widget.api.drafts) return;
    if (result != null) insert(result, draft, prefix);
    focus.requestFocus();
  }

  KeyEventResult key(FocusNode _, KeyEvent event) {
    if (event is KeyUpEvent || widget.child.readOnly) {
      return KeyEventResult.ignored;
    }
    final k = event.logicalKey;
    final kb = HardwareKeyboard.instance;
    if (k == LogicalKeyboardKey.keyE &&
        kb.isShiftPressed &&
        (kb.isMetaPressed || kb.isControlPressed)) {
      if (event is KeyDownEvent) open();
      return KeyEventResult.handled;
    }
    if (options.isEmpty ||
        kb.isAltPressed ||
        kb.isShiftPressed ||
        kb.isControlPressed ||
        kb.isMetaPressed) {
      return KeyEventResult.ignored;
    }
    if (k == LogicalKeyboardKey.escape) {
      setState(() => options = []);
    } else if (k == LogicalKeyboardKey.arrowDown ||
        k == LogicalKeyboardKey.arrowUp) {
      setState(
        () => selected =
            (selected + (k == LogicalKeyboardKey.arrowDown ? 1 : -1)) %
            options.length,
      );
    } else if (k == LogicalKeyboardKey.tab ||
        k == LogicalKeyboardKey.enter ||
        k == LogicalKeyboardKey.numpadEnter) {
      insert(options[selected], input.value, query);
    } else {
      return KeyEventResult.ignored;
    }
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) => Focus(
    canRequestFocus: false,
    skipTraversal: true,
    onKeyEvent: key,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (options.isNotEmpty && !widget.child.readOnly)
          TextFieldTapRegion(
            child: Row(
              children: [
                for (int i = 0; i < options.length; i++)
                  Flexible(
                    child: _Tile(
                      item: options[i],
                      selected: selected == i,
                      onTap: () => insert(options[i], input.value, query),
                    ),
                  ),
              ],
            ),
          ),
        Row(
          children: [
            Expanded(child: widget.child),
            TextFieldTapRegion(
              child: IconButton(
                visualDensity: VisualDensity.compact,
                tooltip: 'Insert emoji',
                onPressed: widget.child.readOnly ? null : open,
                icon: const Icon(Icons.emoji_emotions_outlined, size: 20),
              ),
            ),
          ],
        ),
      ],
    ),
  );
}

class _Tile extends StatelessWidget {
  const _Tile({
    required this.item,
    required this.selected,
    required this.onTap,
  });
  final _Emoji item;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Tooltip(
    message: item.label,
    child: Material(
      color: selected
          ? Theme.of(context).colorScheme.secondaryContainer
          : Colors.transparent,
      borderRadius: BorderRadius.circular(9),
      child: InkWell(
        onTap: onTap,
        canRequestFocus: false,
        borderRadius: BorderRadius.circular(9),
        child: SizedBox.square(
          dimension: 42,
          child: Padding(
            padding: const EdgeInsets.all(4),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                item.symbol,
                semanticsLabel: item.label,
                style: const TextStyle(
                  fontSize: 24,
                  fontFamilyFallback: [
                    'Noto Color Emoji',
                    'Apple Color Emoji',
                    'Segoe UI Emoji',
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

Future<String?> pickReaction(BuildContext context, OpenPakApi api) async {
  final session = api.drafts;
  final recent = _history[session] ??= <_Emoji>[];
  final choice = await showDialog<_Emoji>(
    context: context,
    useRootNavigator: false,
    builder: (_) => _EmojiDialog(recent: recent, initial: ''),
  );
  if (choice == null || api.drafts != session) return null;
  recent
    ..remove(choice)
    ..insert(0, choice);
  if (recent.length > 24) recent.removeLast();
  return choice.symbol;
}

class ReactionStrip extends StatelessWidget {
  const ReactionStrip({
    super.key,
    required this.counts,
    this.enabled = true,
    required this.selected,
    required this.toggle,
    required this.more,
  });
  final bool enabled;
  final Map<String, int> counts;
  final List<String> selected;
  final ValueChanged<String> toggle;
  final VoidCallback more;
  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 4,
    crossAxisAlignment: WrapCrossAlignment.center,
    children: [
      for (final entry in counts.entries)
        Tooltip(
          message: !enabled
              ? entry.key
              : selected.contains(entry.key)
              ? 'Remove ${entry.key}'
              : 'React ${entry.key}',
          child: FilterChip(
            showCheckmark: false,
            visualDensity: VisualDensity.compact,
            label: Text(
              '${entry.key} ${entry.value}',
              style: const TextStyle(
                fontFamilyFallback: [
                  'Noto Color Emoji',
                  'Apple Color Emoji',
                  'Segoe UI Emoji',
                ],
              ),
            ),
            selected: selected.contains(entry.key),
            onSelected: enabled ? (_) => toggle(entry.key) : null,
          ),
        ),
      if (enabled && counts.length < 20)
        IconButton(
          tooltip: 'Add reaction',
          visualDensity: VisualDensity.compact,
          icon: const Icon(Icons.add_reaction_outlined, size: 17),
          onPressed: more,
        ),
    ],
  );
}

class _EmojiDialog extends StatefulWidget {
  const _EmojiDialog({required this.recent, required this.initial});
  final List<_Emoji> recent;
  final String initial;
  @override
  State<_EmojiDialog> createState() => _EmojiDialogState();
}

class _EmojiDialogState extends State<_EmojiDialog> {
  late final search = TextEditingController(text: widget.initial);
  final scroll = ScrollController();
  String category = 'All';
  int selected = 0;
  late List<_Emoji> items = widget.initial.isEmpty
      ? _catalog
      : _find(widget.initial);
  @override
  void dispose() {
    search.dispose();
    scroll.dispose();
    super.dispose();
  }

  void filter(String group) {
    if (scroll.hasClients) scroll.jumpTo(0);
    setState(() {
      category = group;
      selected = 0;
      items = search.text.trim().isNotEmpty
          ? _find(search.text)
          : group == 'All'
          ? _catalog
          : group == 'Recent'
          ? widget.recent
          : _catalog.where((e) => e.group == group).toList();
    });
  }

  double rowHeight(double viewport) =>
      viewport <= 0 ? 44 : viewport / (viewport / 44).round().clamp(1, 12);

  void choose(_Emoji e) => Navigator.pop(context, e);
  @override
  Widget build(BuildContext context) => Dialog(
    insetPadding: const EdgeInsets.all(10),
    child: SizedBox(
      width: 416,
      height: 428,
      child: Padding(
        padding: const EdgeInsets.all(10),
        child: LayoutBuilder(
          builder: (_, box) {
            final columns = (box.maxWidth / 44).floor().clamp(1, 10);
            return Focus(
              canRequestFocus: false,
              skipTraversal: true,
              onKeyEvent: (_, event) {
                final k = event.logicalKey;
                if (event is KeyUpEvent) return KeyEventResult.ignored;
                if (k == LogicalKeyboardKey.enter ||
                    k == LogicalKeyboardKey.numpadEnter) {
                  if (items.isNotEmpty && event is KeyDownEvent) {
                    choose(items[selected]);
                  }
                  return KeyEventResult.handled;
                }
                if (items.isEmpty) {
                  return KeyEventResult.ignored;
                }
                final rowStep = search.text.isEmpty ? columns : 1;
                final step = k == LogicalKeyboardKey.arrowUp
                    ? -rowStep
                    : k == LogicalKeyboardKey.arrowDown
                    ? rowStep
                    : k == LogicalKeyboardKey.arrowLeft && search.text.isEmpty
                    ? -1
                    : k == LogicalKeyboardKey.arrowRight && search.text.isEmpty
                    ? 1
                    : 0;
                if (step == 0) return KeyEventResult.ignored;
                setState(
                  () => selected = (selected + step).clamp(0, items.length - 1),
                );
                if (scroll.hasClients) {
                  final view = scroll.position.viewportDimension;
                  final extent = rowHeight(view);
                  final row = selected ~/ columns * extent;
                  if (row < scroll.offset ||
                      row + extent > scroll.offset + view) {
                    scroll.jumpTo(
                      (row < scroll.offset ? row : row + extent - view).clamp(
                        0,
                        scroll.position.maxScrollExtent,
                      ),
                    );
                  }
                }
                return KeyEventResult.handled;
              },
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          autofocus: true,
                          controller: search,
                          onChanged: (_) => filter('All'),
                          onSubmitted: (_) {
                            if (items.isNotEmpty) choose(items[selected]);
                          },
                          decoration: const InputDecoration(
                            hintText: 'Search emoji',
                            isDense: true,
                            prefixIcon: Icon(Icons.search, size: 19),
                          ),
                        ),
                      ),
                      IconButton(
                        tooltip: 'Close emoji picker',
                        onPressed: () => Navigator.pop(context),
                        icon: const Icon(Icons.close, size: 19),
                      ),
                    ],
                  ),
                  if (box.maxHeight > 170 && search.text.trim().isEmpty)
                    SizedBox(
                      height: 48,
                      child: Row(
                        children: [
                          for (final group in [
                            'All',
                            if (widget.recent.isNotEmpty) 'Recent',
                          ])
                            Padding(
                              padding: const EdgeInsets.only(right: 5),
                              child: ChoiceChip(
                                showCheckmark: false,
                                label: Text(group),
                                selected: category == group,
                                onSelected: (_) => filter(group),
                              ),
                            ),
                          Expanded(
                            child: PopupMenuButton<String>(
                              tooltip: 'Emoji categories',
                              onSelected: filter,
                              itemBuilder: (_) => [
                                for (final group in _categories)
                                  CheckedPopupMenuItem(
                                    value: group,
                                    checked: category == group,
                                    child: Text(group),
                                  ),
                              ],
                              child: Padding(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 8,
                                  horizontal: 6,
                                ),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.end,
                                  children: [
                                    Flexible(
                                      child: Text(
                                        _categories.contains(category)
                                            ? category
                                            : 'Categories',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                    const Icon(Icons.expand_more, size: 18),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  Expanded(
                    child: items.isEmpty
                        ? const Center(child: Text('No emoji found'))
                        : LayoutBuilder(
                            builder: (_, grid) => GridView.builder(
                              controller: scroll,
                              itemCount: items.length,
                              gridDelegate:
                                  SliverGridDelegateWithFixedCrossAxisCount(
                                    crossAxisCount: columns,
                                    mainAxisExtent: rowHeight(grid.maxHeight),
                                  ),
                              itemBuilder: (_, i) => _Tile(
                                item: items[i],
                                selected: selected == i,
                                onTap: () => choose(items[i]),
                              ),
                            ),
                          ),
                  ),
                  if (items.isNotEmpty && box.maxHeight > 200)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text(
                        items[selected].label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
              ),
            );
          },
        ),
      ),
    ),
  );
}
