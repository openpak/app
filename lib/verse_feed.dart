import 'package:flutter/material.dart';
import 'api.dart';
import 'player_avatar.dart';
import 'open_url.dart';

/// OpenVerse posts have their own permissions and audience. Never use a
/// Community channel draft or the chat send command to publish here.
class VerseFeed extends StatefulWidget {
  const VerseFeed({
    super.key,
    required this.api,
    required this.game,
    required this.votes,
  });
  final OpenPakApi api;
  final CatalogItem game;
  final Widget votes;
  @override
  State<VerseFeed> createState() => _VerseFeedState();
}

class _VerseFeedState extends State<VerseFeed> {
  Map<String, dynamic>? feed;
  bool loading = false, error = false, popular = false;
  int page = 1;
  String? thread;
  final revealed = <String>{};
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    setState(() {
      loading = true;
      error = false;
    });
    try {
      final result = await widget.api.verse({
        'game': int.parse(widget.game.id),
        'action': thread != null
            ? 'thread'
            : popular
            ? 'popular'
            : 'fresh',
        if (thread != null) 'post': thread!,
        'page': page,
      });
      if (mounted) setState(() => feed = result);
    } catch (_) {
      if (mounted) {
        setState(() {
          error = true;
          feed = null;
        });
      }
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> compose() async {
    final posted = await showDialog<bool>(
      context: context,
      useRootNavigator: false,
      barrierDismissible: false,
      builder: (_) =>
          _Composer(api: widget.api, game: widget.game, parent: thread),
    );
    if (!mounted || posted != true) return;
    if (thread == null) {
      popular = false;
      page = 1;
    }
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Published to OpenVerse')));
    await load();
  }

  String? media(dynamic path) {
    if (path is! String ||
        !['/cdn/', '/avatars/', '/static/'].any(path.startsWith)) {
      return null;
    }
    return 'https://verse.openpak.org$path';
  }

  Widget post(Map p) {
    final id = p['id'] as String;
    final hidden = p['spoiler'] == true && !revealed.contains(id);
    final timestamp = DateTime.tryParse(p['created'] ?? '')?.toLocal();
    final loc = MaterialLocalizations.of(context);
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                PlayerAvatar(
                  api: widget.api,
                  name: '',
                  lookup: () => widget.api.verse({
                    'game': int.parse(widget.game.id),
                    'action': 'profile',
                    'post': id,
                  }),
                  avatarUrl: media(p['avatar']),
                  contextLabel: p['official'] == true
                      ? 'Official account'
                      : 'OpenVerse member',
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        "${p['author']}${p['official'] == true ? ' · Official' : ''}",
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                        ),
                      ),
                      if (timestamp != null)
                        Text(
                          '${loc.formatShortDate(timestamp)} · ${loc.formatTimeOfDay(TimeOfDay.fromDateTime(timestamp))}',
                          style: const TextStyle(
                            color: Color(0xff99acbf),
                            fontSize: 12,
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            if (hidden)
              TextButton.icon(
                icon: const Icon(Icons.visibility_outlined),
                label: const Text('Reveal spoiler'),
                onPressed: () => setState(() => revealed.add(id)),
              )
            else ...[
              if ((p['body'] ?? '') != '')
                SelectableText(
                  p['body'],
                  style: const TextStyle(fontSize: 14, height: 1.45),
                ),
              for (final path in [p['drawing'], p['image']])
                if (media(path) != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxHeight: 250),
                      child: Image.network(
                        media(path)!,
                        fit: BoxFit.contain,
                        errorBuilder: (_, _, _) =>
                            const Text('Image unavailable'),
                      ),
                    ),
                  ),
            ],
            if (thread == null)
              TextButton.icon(
                icon: const Icon(Icons.chat_bubble_outline, size: 16),
                label: Text("Replies (${p['replies'] ?? 0})"),
                onPressed: loading
                    ? null
                    : () {
                        thread = id;
                        feed = null;
                        load();
                      },
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final posts = (feed?['posts'] as List? ?? []).cast<Map>();
    return ListView(
      key: ValueKey((widget.game.id, thread, page, popular)),
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 18),
      children: [
        if (thread == null) widget.votes,
        Wrap(
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          runSpacing: 4,
          children: [
            if (thread != null)
              TextButton.icon(
                icon: const Icon(Icons.arrow_back, size: 16),
                label: const Text('Back to posts'),
                onPressed: loading
                    ? null
                    : () {
                        thread = null;
                        feed = null;
                        load();
                      },
              )
            else ...[
              const Text(
                'OpenVerse',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              for (final order in [false, true])
                ChoiceChip(
                  label: Text(order ? 'Popular' : 'Latest'),
                  selected: popular == order,
                  onSelected: loading
                      ? null
                      : (_) {
                          popular = order;
                          page = 1;
                          feed = null;
                          load();
                        },
                ),
            ],
            IconButton(
              tooltip: 'Refresh posts',
              onPressed: loading ? null : load,
              icon: const Icon(Icons.refresh, size: 18),
            ),
            if (feed?['writable'] == true)
              TextButton.icon(
                icon: const Icon(Icons.edit_outlined, size: 16),
                label: Text(thread == null ? 'New post' : 'Reply'),
                onPressed: loading ? null : compose,
              ),
          ],
        ),
        if (feed?['rules'] == false)
          TextButton(
            onPressed: () => openExternalUrl(Uri.parse(widget.game.verseUrl)),
            child: const Text('Review the OpenVerse rules before posting ↗'),
          )
        else if (feed?['writable'] == false)
          const Text('This community is read-only.'),
        if (loading) const LinearProgressIndicator(),
        if (error)
          TextButton(
            onPressed: load,
            child: const Text('OpenVerse unavailable · Retry'),
          ),
        const SizedBox(height: 8),
        if ((feed?['unavailable'] as int? ?? 0) > 0)
          const Text(
            'Some posts are unavailable while their authors are verified.',
          )
        else if (!loading && !error && posts.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 28),
            child: Center(child: Text('No posts yet in this community.')),
          ),
        for (final item in posts) post(item),
        if (thread == null)
          Row(
            children: [
              if (page > 1)
                TextButton(
                  onPressed: loading
                      ? null
                      : () {
                          page--;
                          feed = null;
                          load();
                        },
                  child: const Text('Newer'),
                ),
              const Spacer(),
              if (feed?['more'] == true)
                TextButton(
                  onPressed: loading
                      ? null
                      : () {
                          page++;
                          feed = null;
                          load();
                        },
                  child: const Text('Older'),
                ),
            ],
          ),
      ],
    );
  }
}

class _Composer extends StatefulWidget {
  const _Composer({
    required this.api,
    required this.game,
    required this.parent,
  });
  final OpenPakApi api;
  final CatalogItem game;
  final String? parent;
  @override
  State<_Composer> createState() => _ComposerState();
}

class _ComposerState extends State<_Composer> {
  final draft = TextEditingController();
  bool spoiler = false, sending = false;
  String? problem;
  @override
  void dispose() {
    draft.dispose();
    super.dispose();
  }

  Future<void> publish() async {
    if (sending || draft.text.trim().isEmpty) return;
    setState(() {
      sending = true;
      problem = null;
    });
    try {
      await widget.api.verse({
        'game': int.parse(widget.game.id),
        'action': widget.parent == null ? 'post' : 'reply',
        if (widget.parent != null) 'post': widget.parent!,
        'body': draft.text.trim(),
        'spoiler': spoiler,
      });
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          sending = false;
          problem = e is ApiException && e.statusCode < 500
              ? 'OpenVerse declined the post. Check the rules or try again later.'
              : 'Publication unconfirmed. Check the feed before retrying.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(
      widget.parent == null ? 'New OpenVerse post' : 'Reply on OpenVerse',
    ),
    content: SingleChildScrollView(
      child: SizedBox(
        width: 400,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Public · ${widget.game.name} (${widget.game.console})'),
            const SizedBox(height: 12),
            TextField(
              autofocus: true,
              controller: draft,
              readOnly: sending,
              maxLength: 280,
              minLines: 3,
              maxLines: 6,
              decoration: const InputDecoration(
                hintText: 'Write a public message',
              ),
              onChanged: (_) => setState(() {}),
            ),
            CheckboxListTile(
              value: spoiler,
              onChanged: sending
                  ? null
                  : (v) => setState(() => spoiler = v == true),
              title: const Text('Contains spoilers'),
            ),
            if (problem != null) Text(problem!),
          ],
        ),
      ),
    ),
    actions: [
      TextButton(
        onPressed: sending ? null : () => Navigator.pop(context),
        child: const Text('Cancel'),
      ),
      TextButton(
        onPressed: sending || draft.text.trim().isEmpty ? null : publish,
        child: Text(sending ? 'Posting…' : 'Post to OpenVerse'),
      ),
    ],
  );
}
