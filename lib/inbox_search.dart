part of 'chat_page.dart';

typedef _Source = ({String id, String title, bool group});
typedef _Hit = ({
  _Source source,
  int id,
  String text,
  DateTime at,
  bool pinned,
  bool file,
});

class _InboxSearch extends StatefulWidget {
  const _InboxSearch(this.api, this.names, this.initial);
  final OpenPakApi api;
  final Map<String, String> names;
  final String initial;
  @override
  State<_InboxSearch> createState() => _InboxSearchState();
}

class _InboxSearchState extends State<_InboxSearch>
    with WidgetsBindingObserver {
  late final input = TextEditingController(text: widget.initial);
  late final StreamSubscription<String> live;
  final queue = <(_Source, int)>[];
  final hits = <_Hit>[];
  int generation = 0, failed = 0;
  bool busy = false,
      searched = false,
      stale = false,
      files = false,
      pins = false;
  String term = '';
  Timer? expiry;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    live = LiveChanges.of(widget.api).events.listen((event) {
      if (event == 'ready' || event == 'dm' || event == 'groups') invalidate();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden) {
      invalidate();
    }
  }

  void invalidate() {
    if (mounted && searched) reset(expired: true);
  }

  void reset({bool expired = false}) {
    expiry?.cancel();
    setState(() {
      generation++;
      hits.clear();
      queue.clear();
      busy = false;
      searched = false;
      failed = 0;
      stale = expired;
    });
  }

  @override
  void dispose() {
    generation++;
    WidgetsBinding.instance.removeObserver(this);
    expiry?.cancel();
    live.cancel();
    input.dispose();
    super.dispose();
  }

  Future<void> start() async {
    reset();
    term = input.text.trim().toLowerCase();
    if (term.isEmpty && !files && !pins) return;
    FocusScope.of(context).unfocus();
    final version = generation;
    setState(() {
      busy = true;
      searched = true;
    });
    final sources = <_Source>[];
    try {
      final conversations = await widget.api.conversations();
      if (version != generation) return;
      for (final c in conversations) {
        if (c.peer.isNotEmpty && widget.names.containsKey(c.peer)) {
          sources.add((id: c.peer, title: widget.names[c.peer]!, group: false));
        }
      }
    } catch (_) {
      if (version != generation) return;
      failed++;
    }
    try {
      final data = await widget.api.groupChat('list');
      if (version != generation) return;
      for (final g in data['groups'] as List? ?? const []) {
        if (g['joined'] == true && g['unavailable'] != true) {
          sources.add((
            id: g['id'] as String,
            title: g['title'] as String,
            group: true,
          ));
        }
      }
    } catch (_) {
      if (version != generation) return;
      failed++;
    }
    queue.addAll(sources.toSet().map((s) => (s, 0)));
    await scan();
  }

  Future<void> scan() async {
    expiry?.cancel();
    final version = generation;
    setState(() => busy = true);
    // Round-robin pages so long conversations cannot starve the rest.
    for (var i = 0; i < 6 && queue.isNotEmpty; i++) {
      final next = queue.take(2).toList();
      queue.removeRange(0, next.length);
      await Future.wait(next.map((job) => readPage(job.$1, job.$2, version)));
      if (version != generation) return;
      setState(() => hits.sort((a, b) => b.at.compareTo(a.at)));
    }
    setState(() => busy = false);
    expiry = Timer(const Duration(minutes: 2), invalidate);
  }

  Future<void> readPage(_Source source, int cursor, int version) async {
    final found = <_Hit>[];
    void check(int id, String body, String filename, bool pinned, DateTime at) {
      if (id < 1 || files && filename.isEmpty || pins && !pinned) return;
      final text = [
        if (filename.isNotEmpty) filename,
        if (body.isNotEmpty) messagePreview(body),
      ].join(' · ');
      if (text.toLowerCase().contains(term)) {
        found.add((
          source: source,
          id: id,
          text: text,
          at: at,
          pinned: pinned,
          file: filename.isNotEmpty,
        ));
      }
    }

    try {
      int? next;
      if (source.group) {
        final data = await widget.api.groupChat('history', {
          'room': source.id,
          'before': cursor,
        });
        if (version != generation) return;
        final rows = (data['messages'] as List? ?? const []).cast<Map>();
        for (final row in rows) {
          if (row['deleted'] == true) continue;
          check(
            row['id'],
            row['body'] ?? '',
            row['filename'] ?? '',
            row['pinned'] == true,
            DateTime.parse(row['at']).toLocal(),
          );
        }
        if (rows.length == 100) {
          final oldest = rows.map((r) => r['id'] as int).reduce(min);
          if (oldest > 0 && (cursor == 0 || oldest < cursor)) next = oldest;
        }
      } else {
        final rows = await widget.api.chatHistory(
          source.id,
          after: cursor,
          sync: true,
          fromMention: true,
        );
        if (version != generation) return;
        for (final m in rows) {
          if (!m.deleted && (m.isText || m.filename.isNotEmpty)) {
            check(
              m.id,
              m.isText ? m.body : '',
              m.filename,
              m.pinned,
              m.sentAt.toLocal(),
            );
          }
        }
        if (rows.length == 200 && rows.last.revision > cursor) {
          next = rows.last.revision;
        }
      }
      if (next != null) queue.add((source, next));
      hits.addAll(found);
    } catch (_) {
      if (version != generation) return;
      hits.removeWhere((h) => h.source == source);
      failed++;
    }
  }

  Future<void> open(_Hit h) async {
    final s = h.source;
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => s.group
            ? GroupConversation(
                api: widget.api,
                id: s.id,
                title: s.title,
                names: widget.names,
                mention: h.id,
              )
            : ChatPage(
                api: widget.api,
                peer: s.id,
                name: s.title,
                mention: h.id,
              ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final loc = MaterialLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Search messages')),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: TextField(
                autofocus: true,
                controller: input,
                maxLength: 120,
                textInputAction: TextInputAction.search,
                onSubmitted: (_) => start(),
                onChanged: (_) => reset(),
                decoration: InputDecoration(
                  counterText: '',
                  hintText: 'Message or filename',
                  suffixIcon: IconButton(
                    tooltip: 'Run search',
                    icon: const Icon(Icons.search),
                    onPressed: busy ? null : start,
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              child: Row(
                children: [
                  FilterChip(
                    label: const Text('Files'),
                    selected: files,
                    onSelected: (v) {
                      files = v;
                      start();
                    },
                  ),
                  const SizedBox(width: 8),
                  FilterChip(
                    label: const Text('Pinned'),
                    selected: pins,
                    onSelected: (v) {
                      pins = v;
                      start();
                    },
                  ),
                  const Spacer(),
                  if (searched)
                    Text(
                      '${hits.length}${queue.isEmpty ? '' : '+'}',
                      style: Theme.of(context).textTheme.labelLarge,
                    ),
                ],
              ),
            ),
            if (busy) const LinearProgressIndicator(),
            if (failed > 0)
              TextButton(
                onPressed: busy ? null : start,
                child: const Text('Some conversations unavailable · Retry'),
              ),
            Expanded(
              child: !searched
                  ? Center(
                      child: stale
                          ? TextButton(
                              onPressed: start,
                              child: const Text('Refresh search results'),
                            )
                          : const Text('Search friend DMs and joined groups'),
                    )
                  : hits.isEmpty
                  ? Center(
                      child: Text(
                        busy
                            ? 'Searching…'
                            : queue.isEmpty
                            ? 'No matches'
                            : 'No matches yet',
                      ),
                    )
                  : ListView.builder(
                      key: ValueKey(generation),
                      itemCount: hits.length,
                      itemBuilder: (_, i) {
                        final h = hits[i];
                        return ListTile(
                          onTap: () => open(h),
                          leading: Icon(
                            h.source.group
                                ? Icons.groups_outlined
                                : Icons.person_outline,
                          ),
                          title: Text(
                            h.source.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          subtitle: Text(
                            h.text,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                loc.formatShortDate(h.at),
                                style: Theme.of(context).textTheme.labelSmall,
                              ),
                              if (h.pinned || h.file)
                                Icon(
                                  h.pinned
                                      ? Icons.push_pin_outlined
                                      : Icons.attach_file,
                                  size: 15,
                                ),
                            ],
                          ),
                        );
                      },
                    ),
            ),
            if (!busy && queue.isNotEmpty)
              TextButton.icon(
                onPressed: scan,
                icon: const Icon(Icons.expand_more),
                label: const Text('Search more messages'),
              ),
          ],
        ),
      ),
    );
  }
}
