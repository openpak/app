import 'dart:async';
import 'package:flutter/material.dart';
import 'api.dart';
import 'message_body.dart';
import 'live.dart';
import 'chat_page.dart';
import 'group_messages.dart';
import 'verse_feed.dart';

class MentionsPage extends StatefulWidget {
  const MentionsPage({super.key, required this.api});
  final OpenPakApi api;
  @override
  State<MentionsPage> createState() => _MentionsPageState();
}

class _MentionsPageState extends State<MentionsPage>
    with WidgetsBindingObserver {
  late final String? session = widget.api.token;
  late final StreamSubscription<String> live;
  List<Map> rows = [];
  bool unread = false, more = false, busy = false, error = false;
  int offset = 0, version = 0;
  Timer? refresh;
  bool get active => mounted && session == widget.api.token;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    live = LiveChanges.of(widget.api).events.listen((event) {
      if (event == 'mentions' ||
          event == 'ready' ||
          event == 'verse' ||
          event == 'groups' ||
          event == 'dm') {
        refresh?.cancel();
        refresh = Timer(const Duration(milliseconds: 250), () {
          if (active) load();
        });
      }
    });
    load();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && active) load();
  }

  @override
  void dispose() {
    refresh?.cancel();
    live.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> load({int? start, bool? filter}) async {
    final attempt = ++version;
    setState(() {
      offset = start ?? offset;
      unread = filter ?? unread;
      busy = true;
      error = false;
      if (start != null) rows = [];
    });
    try {
      final result = await widget.api.mentions(offset: offset, unread: unread);
      if (!active || version != attempt) return;
      setState(() {
        rows = (result['mentions'] as List).cast<Map>();
        more = result['more'] == true;
        busy = false;
      });
    } catch (_) {
      if (active && version == attempt) {
        setState(() {
          rows = [];
          error = true;
          busy = false;
          more = false;
        });
      }
    }
  }

  Future<void> mark(List<String> ids) async {
    if (!active || ids.isEmpty) return;
    try {
      await widget.api.readMentions(ids);
      if (active) await load(start: unread ? 0 : null);
    } catch (_) {
      if (mounted && active) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not mark mentions read.')),
        );
      }
    }
  }

  Future<void> open(Map row) async {
    if (!active) return;
    if (row['source'] == 'dm' || row['source'] == 'group') {
      if (row['seen'] != true) unawaited(mark([row['post']]));
      final String peer = row['peer'];
      final String author = row['author'];
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => row['source'] == 'dm'
              ? ChatPage(
                  api: widget.api,
                  peer: peer,
                  name: author,
                  mention: row['message'],
                )
              : GroupConversation(
                  api: widget.api,
                  id: row['room'],
                  title: row['name'],
                  names: {peer: author},
                  mention: row['message'],
                ),
        ),
      );
      if (active) await load();
      return;
    }
    final channel = row['channel'] as String;
    final game = CatalogItem(
      id: channel.isEmpty ? row['game'].toString() : channel,
      kind: channel.isEmpty ? 'title' : 'room',
      name: row['name'],
      verseUrl: row['url'],
    );
    if (row['seen'] != true) unawaited(mark([row['post']]));
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(game.name)),
          body: SafeArea(
            child: VerseFeed(
              api: widget.api,
              game: game,
              votes: const SizedBox.shrink(),
              initialThread: row['root'],
              mention: row['post'],
            ),
          ),
        ),
      ),
    );
    if (active) await load();
  }

  Widget tile(Map row) {
    final fresh = row['seen'] != true;
    final started = DateTime.parse(row['created']).toLocal();
    final local = MaterialLocalizations.of(context);
    return InkWell(
      onTap: () => open(row),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 8, 12),
        child: Row(
          children: [
            Icon(
              switch (row['source']) {
                'dm' => Icons.chat_bubble_outline,
                'group' => Icons.groups_outlined,
                _ => Icons.alternate_email,
              },
              size: 20,
              color: fresh
                  ? Theme.of(context).colorScheme.primary
                  : Theme.of(context).disabledColor,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${row['author']}  ·  ${row['name']}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontWeight: fresh ? FontWeight.bold : FontWeight.normal,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    row['spoiler'] == true
                        ? 'Spoiler · Open thread to reveal'
                        : messagePreview(row['preview']),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${local.formatShortDate(started)}  ·  ${local.formatTimeOfDay(TimeOfDay.fromDateTime(started))}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
            ),
            if (fresh)
              IconButton(
                tooltip: 'Mark read',
                icon: const Icon(Icons.done, size: 18),
                onPressed: () => mark([row['post']]),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ids = rows
        .where((m) => m['seen'] != true)
        .map((m) => m['post'] as String)
        .toList();
    return Scaffold(
      appBar: AppBar(
        title: const Text('Mentions'),
        actions: [
          IconButton(
            tooltip: 'Mark page read',
            onPressed: ids.isEmpty || busy ? null : () => mark(ids),
            icon: const Icon(Icons.done_all),
          ),
          IconButton(
            tooltip: 'Refresh mentions',
            onPressed: busy ? null : load,
            icon: const Icon(Icons.refresh),
          ),
          const SizedBox(width: 12),
        ],
      ),
      body: !active
          ? const SizedBox.shrink()
          : SafeArea(
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 6,
                    ),
                    child: Row(
                      children: [
                        for (final flag in [false, true])
                          Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: ChoiceChip(
                              label: Text(flag ? 'Unread' : 'All'),
                              selected: unread == flag,
                              onSelected: (_) => load(start: 0, filter: flag),
                            ),
                          ),
                      ],
                    ),
                  ),
                  if (busy) const LinearProgressIndicator(),
                  Expanded(
                    child: error
                        ? Center(
                            child: TextButton.icon(
                              onPressed: load,
                              icon: const Icon(Icons.refresh),
                              label: const Text(
                                'Could not load mentions. Retry',
                              ),
                            ),
                          )
                        : rows.isEmpty
                        ? Center(
                            child: busy
                                ? const SizedBox.shrink()
                                : Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(
                                        Icons.alternate_email,
                                        size: 34,
                                      ),
                                      const SizedBox(height: 10),
                                      Text(
                                        unread
                                            ? 'No unread mentions'
                                            : 'No mentions here',
                                      ),
                                      const Padding(
                                        padding: EdgeInsets.all(12),
                                        child: Text(
                                          'Your @mentions in Community posts, replies, DMs and groups appear here for 30 days.',
                                          textAlign: TextAlign.center,
                                        ),
                                      ),
                                    ],
                                  ),
                          )
                        : ListView.separated(
                            key: ValueKey((offset, unread)),
                            itemCount: rows.length,
                            itemBuilder: (_, i) => tile(rows[i]),
                            separatorBuilder: (_, _) =>
                                const Divider(height: 1),
                          ),
                  ),
                  if (more || offset > 0)
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                      children: [
                        if (offset > 0)
                          TextButton(
                            onPressed: busy
                                ? null
                                : () => load(start: offset - 10),
                            child: const Text('Newer'),
                          ),
                        if (more)
                          TextButton(
                            onPressed: busy
                                ? null
                                : () => load(start: offset + 10),
                            child: const Text('Older'),
                          ),
                      ],
                    ),
                ],
              ),
            ),
    );
  }
}
