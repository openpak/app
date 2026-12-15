part of 'verse_feed.dart';

final _verseId = RegExp(r'^[a-zA-Z0-9_-]{1,128}$');

class _Reference {
  const _Reference(this.source, this.root, this.target);
  final CatalogItem source;
  final String root, target;

  Uri get uri => Uri.https('verse.openpak.org', '/posts/$root', {
    source.kind == 'room' ? 'channel' : 'game': source.id,
  }).replace(fragment: target == root ? null : 'post-$target');

  static _Reference? parse(Uri uri) {
    if (uri.scheme != 'https' ||
        uri.authority != 'verse.openpak.org' ||
        uri.pathSegments.length != 2 ||
        uri.pathSegments.first != 'posts') {
      return null;
    }
    final root = uri.pathSegments.last;
    if (!_verseId.hasMatch(root) || uri.queryParametersAll.length != 1) {
      return null;
    }
    final key = uri.queryParametersAll.keys.single;
    final id = uri.queryParameters[key]!;
    if (key == 'game') {
      if (int.tryParse(id) == null || int.parse(id) <= 0) return null;
    } else if (key != 'channel' || !RegExp(r'^[a-z0-9-]{1,64}$').hasMatch(id)) {
      return null;
    }
    final target = uri.hasFragment
        ? uri.fragment.replaceFirst(RegExp('^post-'), '')
        : root;
    if (!_verseId.hasMatch(target)) return null;
    final ref = _Reference(
      CatalogItem(
        id: id,
        kind: key == 'channel' ? 'room' : 'title',
        name: 'OpenVerse',
      ),
      root,
      target,
    );
    return ref.uri == uri ? ref : null;
  }
}

class _ShareVerse extends StatefulWidget {
  const _ShareVerse(this.api, this.ref);
  final OpenPakApi api;
  final _Reference ref;
  @override
  State<_ShareVerse> createState() => _ShareVerseState();
}

class _ShareVerseState extends State<_ShareVerse> {
  String query = '';
  bool checking = false;
  String? error;
  late Future<List<CatalogItem>> choices = destinations();
  Future<List<CatalogItem>> destinations() async {
    final results = await Future.wait([
      widget.api
          .community({'action': 'list', 'channel': 'updates'})
          .then(
            (snapshot) => [
              for (final row in snapshot['channels'] as List)
                if (row['history'] == true &&
                    row['private'] == false &&
                    row['verse_url'] != null &&
                    !{
                      'updates',
                      'rules',
                      'welcome',
                      'status',
                    }.contains(row['name']))
                  CatalogItem(
                    id: row['name'],
                    kind: 'room',
                    name: "#${row['name']}",
                    verseUrl: row['verse_url'],
                  ),
            ],
          )
          .catchError((_) => <CatalogItem>[]),
      widget.api
          .requests()
          .then(
            (items) => items
                .where(
                  (g) =>
                      g.kind == 'title' &&
                      int.tryParse(g.id) != null &&
                      g.verseUrl.startsWith(
                        'https://verse.openpak.org/communities/',
                      ),
                )
                .toList(),
          )
          .catchError((_) => <CatalogItem>[]),
    ]);
    final source = widget.ref.source;
    final seen = <String>{source.verseUrl};
    return [
      for (final group in results)
        for (final g in group)
          if ((g.id != source.id || g.kind != source.kind) &&
              seen.add(g.verseUrl))
            g,
    ];
  }

  Future<void> select(CatalogItem game) async {
    setState(() {
      checking = true;
      error = null;
    });
    try {
      final result = await widget.api.verse({
        ..._destination(game),
        'action': 'fresh',
        'page': 1,
      });
      if (!mounted) return;
      if (result['writable'] != true) {
        setState(() => error = 'You cannot post in this community.');
        return;
      }
      Navigator.pop(context, game);
    } catch (_) {
      if (mounted) {
        setState(() => error = 'Could not check posting access. Try again.');
      }
    } finally {
      if (mounted) setState(() => checking = false);
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
    title: const Text('Share to OpenVerse'),
    content: SizedBox(
      width: 390,
      height: 350,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          TextField(
            enabled: !checking,
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              hintText: 'Find a channel or game',
            ),
            onChanged: (s) => setState(() => query = s.trim().toLowerCase()),
          ),
          if (checking) const LinearProgressIndicator(),
          if (error != null)
            Text(
              error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          Expanded(
            child: FutureBuilder<List<CatalogItem>>(
              future: choices,
              builder: (ctx, snap) {
                if (!snap.hasData) {
                  return const Center(child: CircularProgressIndicator());
                }
                final items = snap.data!
                    .where(
                      (g) => '${g.name} ${g.console}'.toLowerCase().contains(
                        query,
                      ),
                    )
                    .toList();
                if (items.isEmpty) {
                  return Center(
                    child: TextButton(
                      onPressed: () => setState(() => choices = destinations()),
                      child: const Text('No destinations found · Retry'),
                    ),
                  );
                }
                return SizedBox(
                  width: 390,
                  child: ListView.builder(
                    itemCount: items.length,
                    itemBuilder: (_, i) {
                      final game = items[i];
                      return ListTile(
                        dense: true,
                        enabled: !checking,
                        title: Text(game.name),
                        subtitle: game.console.isEmpty
                            ? null
                            : Text(game.console),
                        leading: Icon(
                          game.kind == 'room'
                              ? Icons.tag
                              : Icons.sports_esports_outlined,
                        ),
                        onTap: () => select(game),
                      );
                    },
                  ),
                );
              },
            ),
          ),
        ],
      ),
    ),
    actions: [
      TextButton.icon(
        icon: const Icon(Icons.link),
        label: const Text('Copy link'),
        onPressed: () async {
          await Clipboard.setData(
            ClipboardData(text: widget.ref.uri.toString()),
          );
          if (context.mounted) {
            ScaffoldMessenger.of(
              context,
            ).showSnackBar(const SnackBar(content: Text('Post link copied')));
            Navigator.pop(context);
          }
        },
      ),
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('Cancel'),
      ),
    ],
  );
}

class _SourceCard extends StatefulWidget {
  const _SourceCard(this.api, this.ref, {required super.key});
  final OpenPakApi api;
  final _Reference ref;
  @override
  State<_SourceCard> createState() => _SourceCardState();
}

class _SourceCardState extends State<_SourceCard> {
  late final preview = fetch();
  Future<(String, String)> fetch() async {
    final ref = widget.ref;
    final result = await widget.api.verse({
      ..._destination(ref.source),
      'action': 'thread',
      'post': ref.root,
      'page': 1,
    });
    final posts = result['posts'] as List;
    if (!posts.any((p) => p['id'] == ref.root)) {
      throw const FormatException();
    }
    final post = posts.firstWhere((p) => p['id'] == ref.target);
    final body = post['body'] as String? ?? '';
    return (
      result['name'] as String? ?? 'OpenVerse',
      post['spoiler'] == true || body.contains('||')
          ? 'Spoiler · Open to view'
          : body.isEmpty
          ? 'View attachment'
          : messagePreview(body),
    );
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<(String, String)>(
    future: preview,
    builder: (context, snapshot) {
      final data = snapshot.data;
      return Card(
        child: ListTile(
          dense: true,
          leading: const Icon(Icons.forum_outlined),
          title: Text(
            data?.$1 ?? 'OpenVerse',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          subtitle: Text(
            data?.$2 ??
                (snapshot.hasError
                    ? 'Original unavailable'
                    : 'Loading original…'),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          trailing: const Icon(Icons.chevron_right),
          onTap: data == null
              ? null
              : () {
                  final ref = widget.ref;
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => Scaffold(
                        appBar: AppBar(title: Text(data.$1)),
                        body: VerseFeed(
                          api: widget.api,
                          game: CatalogItem(
                            id: ref.source.id,
                            kind: ref.source.kind,
                            name: data.$1,
                            verseUrl: ref.uri.toString(),
                          ),
                          votes: const SizedBox.shrink(),
                          initialThread: ref.root,
                          mention: ref.target,
                          shared: true,
                        ),
                      ),
                    ),
                  );
                },
        ),
      );
    },
  );
}
