import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'api.dart';
import 'open_url.dart';
import 'pakka_page.dart';

class NewsPost extends StatelessWidget {
  const NewsPost({
    super.key,
    required this.item,
    required this.api,
    this.query = '',
  });
  final Map item;
  final OpenPakApi api;
  final String query;

  @override
  Widget build(BuildContext context) {
    final date = DateTime.tryParse(item['date'] ?? '')?.toLocal();
    final text = (item['body'] as String)
        .replaceAll('**', '')
        .replaceAll(RegExp(r'^#{1,4} ', multiLine: true), '')
        .replaceAll(String.fromCharCode(96), '');
    final links = RegExp(
      r'https://[^\s<>\)\]]+',
    ).allMatches(text).map((m) => m[0]!).toSet();
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const PakkaAvatar(size: 32),
                const SizedBox(width: 10),
                const Text(
                  'Pakka',
                  style: TextStyle(
                    color: Color(0xff70e5d3),
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(width: 12),
                if (date != null)
                  Expanded(
                    child: Text(
                      DateFormat.yMMMd().add_Hm().format(date),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            HighlightedText(item['title'], query, title: true),
            const SizedBox(height: 8),
            HighlightedText(text, query),
            if (links.isNotEmpty)
              Wrap(
                spacing: 8,
                children: [
                  for (final url in links)
                    if (Uri.tryParse(url)?.hasAuthority == true)
                      Tooltip(
                        message: url,
                        child: TextButton.icon(
                          icon: const Icon(Icons.open_in_new, size: 15),
                          onPressed: () => openExternalUrl(Uri.parse(url)),
                          label: Text(
                            Uri.parse(url).host,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ),
                ],
              ),
            if (item['image'] case final String image)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(9),
                  child: Image.network(
                    api.newsImage(image),
                    headers: api.newsHeaders(),
                    fit: BoxFit.contain,
                    cacheWidth: 1100,
                    semanticLabel: item['title'],
                    errorBuilder: (_, _, _) => const Text('Image unavailable'),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class HighlightedText extends StatelessWidget {
  const HighlightedText(this.text, this.query, {super.key, this.title = false});
  final String text, query;
  final bool title;
  @override
  Widget build(BuildContext context) {
    final style = TextStyle(
      fontSize: title ? 17 : 14,
      fontWeight: title ? FontWeight.w700 : FontWeight.normal,
      height: 1.45,
    );
    if (query.isEmpty) return SelectableText(text, style: style);
    final spans = <TextSpan>[];
    int end = 0;
    for (final m in RegExp(
      RegExp.escape(query),
      caseSensitive: false,
    ).allMatches(text)) {
      spans.add(TextSpan(text: text.substring(end, m.start)));
      spans.add(
        TextSpan(
          text: m[0],
          style: const TextStyle(
            color: Colors.black,
            backgroundColor: Color(0xff83e4d7),
          ),
        ),
      );
      end = m.end;
    }
    spans.add(TextSpan(text: text.substring(end)));
    return SelectableText.rich(TextSpan(children: spans), style: style);
  }
}

class ChannelSearch extends StatefulWidget {
  const ChannelSearch({
    super.key,
    required this.channel,
    required this.api,
    required this.news,
    required this.close,
  });
  final String channel;
  final OpenPakApi api;
  final List<Map> news;
  final VoidCallback close;
  @override
  State<ChannelSearch> createState() => _ChannelSearchState();
}

class _ChannelSearchState extends State<ChannelSearch> {
  Timer? debounce;
  String term = '';
  List<Map> hits = [];
  int current = 0, request = 0, older = 0;
  bool pending = false, failed = false;
  @override
  void dispose() {
    debounce?.cancel();
    super.dispose();
  }

  void change(String value) {
    debounce?.cancel();
    final q = value.trim();
    request++;
    setState(() {
      term = q;
      current = 0;
      older = 0;
      failed = false;
      pending = false;
      hits = q.isEmpty
          ? []
          : [
              for (final item in widget.news)
                if ("${item['title']} ${item['body']}".toLowerCase().contains(
                  q.toLowerCase(),
                ))
                  item,
            ];
    });
    if (q.isEmpty) return;
    if (utf8.encode(q).length > 120) {
      setState(() => failed = true);
      return;
    }
    setState(() => pending = true);
    debounce = Timer(const Duration(milliseconds: 260), () => fetch(request));
  }

  Future<void> fetch(int version) async {
    try {
      final data = await widget.api.community({
        'action': 'list',
        'channel': widget.channel,
        'search': term,
        if (older > 0) 'before': older,
      });
      if (!mounted || version != request) return;
      final extra = (data['posts'] as List? ?? [])
          .cast<Map>()
          .reversed
          .where(
            (p) => (p['body'] as String).toLowerCase().contains(
              term.toLowerCase(),
            ),
          )
          .toList();
      setState(() {
        if (older > 0 && extra.isNotEmpty) current = hits.length;
        hits.addAll(extra);
        older = data['older'] ?? 0;
        pending = false;
      });
    } catch (_) {
      if (mounted && version == request) {
        setState(() {
          failed = true;
          pending = false;
        });
      }
    }
  }

  void move(int delta) {
    if (delta > 0 && current + 1 >= hits.length && older > 0 && !pending) {
      setState(() => pending = true);
      fetch(request);
      return;
    }
    if (hits.isNotEmpty) {
      setState(() => current = (current + delta) % hits.length);
    }
  }

  @override
  Widget build(BuildContext context) {
    final item = hits.isEmpty ? null : hits[current];
    return Focus(
      onKeyEvent: (_, event) {
        if (event is! KeyDownEvent) return KeyEventResult.ignored;
        final key = event.logicalKey;
        if (key == LogicalKeyboardKey.enter ||
            key == LogicalKeyboardKey.numpadEnter) {
          move(HardwareKeyboard.instance.isShiftPressed ? -1 : 1);
        } else if (key == LogicalKeyboardKey.escape) {
          widget.close();
        } else if (key == LogicalKeyboardKey.arrowDown ||
            key == LogicalKeyboardKey.arrowUp) {
          move(key == LogicalKeyboardKey.arrowDown ? 1 : -1);
        } else {
          return KeyEventResult.ignored;
        }
        return KeyEventResult.handled;
      },
      child: Material(
        elevation: 8,
        color: Theme.of(context).colorScheme.surface,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 14, 8),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      autofocus: true,
                      textInputAction: TextInputAction.search,
                      onEditingComplete: () {},
                      onSubmitted: (_) => move(
                        HardwareKeyboard.instance.isShiftPressed ? -1 : 1,
                      ),
                      onChanged: change,
                      decoration: InputDecoration(
                        isDense: true,
                        hintText: 'Search #${widget.channel}',
                        prefixIcon: const Icon(Icons.search, size: 18),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    '${hits.isEmpty ? 0 : current + 1} / ${hits.length}${older > 0 ? "+" : ""}',
                  ),
                  IconButton(
                    tooltip: 'Previous match',
                    onPressed: hits.isEmpty ? null : () => move(-1),
                    icon: const Icon(Icons.keyboard_arrow_up),
                  ),
                  IconButton(
                    tooltip: 'Next match',
                    onPressed: hits.isEmpty && older == 0
                        ? null
                        : () => move(1),
                    icon: const Icon(Icons.keyboard_arrow_down),
                  ),
                  IconButton(
                    tooltip: 'Close search',
                    onPressed: widget.close,
                    icon: const Icon(Icons.close, size: 18),
                  ),
                ],
              ),
            ),
            if (pending) const LinearProgressIndicator(),
            if (failed)
              Text(
                utf8.encode(term).length > 120
                    ? 'Shorten your search.'
                    : 'Could not load messages.',
              ),
            if (term.isNotEmpty && !pending && !failed && hits.isEmpty)
              const Padding(
                padding: EdgeInsets.all(12),
                child: Text('No matches'),
              ),
            if (item != null)
              Flexible(
                child: SingleChildScrollView(
                  key: ValueKey((term, current)),
                  padding: const EdgeInsets.all(12),
                  child: item['title'] != null
                      ? NewsPost(item: item, api: widget.api, query: term)
                      : Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              "Message #${item['id']}",
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                            HighlightedText(item['body'], term),
                          ],
                        ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// A private, account-scoped first visit. The server owns dismissal.
class MemberWelcome extends StatelessWidget {
  const MemberWelcome({
    super.key,
    required this.onDismiss,
    required this.openRules,
    required this.openHelp,
  });
  final VoidCallback onDismiss, openHelp;
  final VoidCallback? openRules;
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const PakkaAvatar(size: 36),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Welcome to OpenPak!',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      Text(
                        'Pakka · Only you can see this',
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            const Text(
              'Set up your console, then choose a language channel to meet players. Keep personal details and friend codes out of public posts.',
            ),
            const SizedBox(height: 10),
            Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 6,
              runSpacing: 4,
              children: [
                TextButton.icon(
                  icon: const Icon(Icons.open_in_new, size: 16),
                  label: const Text('Setup guides'),
                  onPressed: () => openExternalUrl(
                    Uri.parse('https://docs.openpak.org/players/setup/'),
                  ),
                ),
                if (openRules != null)
                  TextButton.icon(
                    icon: const Icon(Icons.rule, size: 16),
                    label: const Text('Read rules'),
                    onPressed: openRules,
                  ),
                TextButton.icon(
                  icon: const Icon(Icons.support_agent, size: 16),
                  label: const Text('Help & tickets'),
                  onPressed: openHelp,
                ),
                FilledButton(onPressed: onDismiss, child: const Text('Got it')),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
