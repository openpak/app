part of 'verse_feed.dart';

// The key is replaced on logout or account change, like private chat drafts.
final _savedPosts = Expando<List<_SavedPost>>();
List<_SavedPost> _postsFor(OpenPakApi api) => _savedPosts[api.drafts] ??= [];

class _SavedPost {
  _SavedPost(
    this.game,
    this.parent,
    this.text,
    this.spoiler,
    this.file,
    this.mime,
    this.bytes,
  );
  final CatalogItem game;
  final String? parent;
  final String text, mime;
  final bool spoiler;
  final PlatformFile? file;
  final Uint8List? bytes;
  final saved = DateTime.now();
}

class _DraftList extends StatefulWidget {
  const _DraftList(this.api);
  final OpenPakApi api;
  @override
  State<_DraftList> createState() => _DraftListState();
}

class _DraftListState extends State<_DraftList> {
  late final drafts = _postsFor(widget.api);
  bool busy = false;
  String? error;
  Future<void> resume(_SavedPost d) async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final result = await widget.api.verse({
        ..._destination(d.game),
        'action': d.parent == null ? 'fresh' : 'thread',
        if (d.parent != null) 'post': d.parent!,
        'page': 1,
      });
      if (!mounted || drafts != _postsFor(widget.api)) return;
      if (result['writable'] != true ||
          d.parent != null &&
              !(result['posts'] as List).any((p) => p['id'] == d.parent)) {
        setState(
          () => error = 'This destination is no longer available for posting.',
        );
        return;
      }
      final parent = d.parent == null
          ? null
          : (result['posts'] as List).firstWhere((p) => p['id'] == d.parent);
      final description = parent == null
          ? null
          : parent['spoiler'] == true
          ? 'Spoiler'
          : messagePreview(parent['body'] ?? '');
      Navigator.pop(context, (d, description));
    } catch (_) {
      if (mounted) {
        setState(
          () => error =
              'Could not open this destination. Your draft is still saved.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> remove(_SavedPost d) async {
    final confirmed = await showDialog<bool>(
      context: context,
      useRootNavigator: false,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete draft?'),
        content: Text(
          'Remove this draft for ${d.game.name} from this session?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (mounted && confirmed == true) setState(() => drafts.remove(d));
  }

  @override
  Widget build(BuildContext context) {
    final loc = MaterialLocalizations.of(context);
    return AlertDialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 24),
      title: const Text('OpenVerse drafts'),
      content: SizedBox(
        width: 430,
        height: 330,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Saved on this device until you sign out or quit.'),
            if (busy) const LinearProgressIndicator(),
            if (error != null)
              Text(
                error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            Expanded(
              child: drafts != _postsFor(widget.api) || drafts.isEmpty
                  ? const Center(child: Text('No saved posts or replies'))
                  : SizedBox(
                      width: 430,
                      child: ListView.builder(
                        itemCount: drafts.length,
                        itemBuilder: (context, i) {
                          final d = drafts[i];
                          return ListTile(
                            contentPadding: EdgeInsets.zero,
                            enabled: !busy,
                            title: Text(
                              [
                                d.game.name,
                                d.game.console,
                              ].where((s) => s.isNotEmpty).join(' · '),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            subtitle: Text(
                              [
                                [
                                  d.parent == null ? 'Post' : 'Reply',
                                  if (d.file != null) 'Attachment',
                                  loc.formatTimeOfDay(
                                    TimeOfDay.fromDateTime(d.saved),
                                  ),
                                ].join(' · '),
                                if (d.text.isNotEmpty)
                                  d.spoiler
                                      ? 'Spoiler'
                                      : messagePreview(d.text),
                              ].join('\n'),
                              maxLines: 3,
                              overflow: TextOverflow.ellipsis,
                            ),
                            trailing: IconButton(
                              tooltip: 'Delete draft',
                              onPressed: busy ? null : () => remove(d),
                              icon: const Icon(Icons.delete_outline),
                            ),
                            onTap: () => resume(d),
                          );
                        },
                      ),
                    ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Close'),
        ),
      ],
    );
  }
}
