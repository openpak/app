import 'photo_viewer.dart';
import 'file_drop.dart';
import 'mention_picker.dart';
import 'dart:async';
import 'package:file_picker/file_picker.dart';
import 'clip_dialog.dart';
import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart' show listEquals;
import 'package:flutter/services.dart';
import 'theme.dart';
import 'api.dart';
import 'message_body.dart';
import 'emoji_picker.dart';
import 'live.dart';
import 'player_avatar.dart';
import 'open_url.dart';

part 'verse_share.dart';
part 'verse_report.dart';
part 'verse_drafts.dart';

Map<String, Object> _destination(CatalogItem item) =>
    item.kind == 'room' ? {'channel': item.id} : {'game': int.parse(item.id)};

/// OpenVerse posts have their own permissions and audience. Never use a
/// Community channel draft or the chat send command to publish here.
class VerseFeed extends StatefulWidget {
  const VerseFeed({
    super.key,
    required this.api,
    required this.game,
    required this.votes,
    this.initialThread,
    this.searchSignal,
    this.shared = false,
    this.mention,
  });
  final OpenPakApi api;
  final CatalogItem game;
  final Widget votes;
  final String? initialThread, mention;
  final Listenable? searchSignal;
  final bool shared;
  @override
  State<VerseFeed> createState() => _VerseFeedState();
}

class _VerseFeedState extends State<VerseFeed> {
  Map<String, dynamic>? feed;
  bool loading = false, error = false, popular = false;
  int page = 1;
  String? thread;
  final revealed = <String>{};
  bool finding = false;
  String query = '';
  String? selectedMatch;

  void toggleSearch() => setState(() {
    finding = !finding;
    query = '';
    selectedMatch = null;
  });

  @override
  void didUpdateWidget(VerseFeed oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.searchSignal != oldWidget.searchSignal) {
      oldWidget.searchSignal?.removeListener(toggleSearch);
      widget.searchSignal?.addListener(toggleSearch);
    }
  }

  bool matches(Map item) {
    if ((item['author'] as String? ?? '').toLowerCase().contains(query)) {
      return true;
    }
    if (item['spoiler'] == true && !revealed.contains(item['id'])) return false;
    return (item['body'] as String? ?? '').toLowerCase().contains(query);
  }

  late StreamSubscription<String> live;
  Timer? fallback, debounce;
  bool pending = false;
  void changed() {
    debounce?.cancel();
    debounce = Timer(const Duration(milliseconds: 200), () {
      if (loading) {
        pending = true;
      } else {
        load();
      }
    });
  }

  @override
  void dispose() {
    widget.searchSignal?.removeListener(toggleSearch);
    live.cancel();
    fallback?.cancel();
    debounce?.cancel();
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    widget.searchSignal?.addListener(toggleSearch);
    thread = widget.initialThread;
    live = LiveChanges.of(widget.api).events.listen((event) {
      if (event == 'verse' || event == 'ready') changed();
    });
    fallback = Timer.periodic(const Duration(seconds: 30), (_) {
      if (WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed &&
          ModalRoute.of(context)?.isCurrent == true) {
        changed();
      }
    });
    load();
  }

  Future<void> load({int searchDirection = 0}) async {
    final needle = query;
    var candidate = page;
    setState(() {
      loading = true;
      error = false;
    });
    try {
      for (var attempt = 0; ; attempt++) {
        final result = await widget.api.verse({
          ..._destination(widget.game),
          'action': thread != null
              ? 'thread'
              : popular
              ? 'popular'
              : 'fresh',
          if (thread != null) 'post': thread!,
          'page': candidate,
        });
        if (!mounted) return;
        if (searchDirection != 0 &&
            query == needle &&
            needle.isNotEmpty &&
            attempt < 4 &&
            (searchDirection < 0
                ? candidate > 1
                : result['more'] == true && candidate < 10000) &&
            !(result['posts'] as List? ?? []).cast<Map>().any(matches)) {
          candidate += searchDirection;
          continue;
        }
        setState(() {
          page = candidate;
          feed = result;
        });
        break;
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          error = true;
          feed = null;
        });
      }
    } finally {
      if (mounted) {
        setState(() => loading = false);
        if (pending) {
          pending = false;
          changed();
        }
      }
    }
  }

  Future<void> openDrafts() async {
    final posts = _postsFor(widget.api);
    final selection = await showDialog<(_SavedPost, String?)>(
      context: context,
      useRootNavigator: false,
      builder: (_) => _DraftList(widget.api),
    );
    if (!mounted || posts != _postsFor(widget.api)) return;
    setState(() {});
    if (selection == null) return;
    final (saved, source) = selection;
    if (!posts.contains(saved)) return;
    final posted = await showDialog<bool>(
      context: context,
      useRootNavigator: false,
      barrierDismissible: false,
      builder: (_) => _Composer(
        api: widget.api,
        game: saved.game,
        parent: saved.parent,
        authors: const {},
        saved: saved,
        source: source,
      ),
    );
    if (!mounted) return;
    setState(() {});
    if (posted == true) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Published to ${saved.game.name}')),
      );
      if (widget.game.id == saved.game.id &&
          widget.game.kind == saved.game.kind &&
          !loading) {
        await load();
      }
    }
  }

  Future<void> compose() async {
    final posted = await showDialog<bool>(
      context: context,
      useRootNavigator: false,
      barrierDismissible: false,
      builder: (_) => _Composer(
        api: widget.api,
        game: widget.game,
        parent: thread,
        authors: {
          for (final p in feed?['posts'] ?? const [])
            if (p['author'] is String && p['official'] != true)
              p['author']: media(p['avatar']),
        },
      ),
    );
    if (!mounted) return;
    if (posted != true) {
      setState(() {});
      return;
    }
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

  final reacting = <String>{};

  Future<void> chooseReaction(Map post) async {
    final emoji = await pickReaction(context, widget.api);
    if (!mounted || emoji == null || feed?['canReactEmoji'] != true) return;
    for (final item in feed?['posts'] ?? const []) {
      if (item['id'] == post['id']) {
        await react(item, emoji);
        return;
      }
    }
  }

  Future<void> react(Map post, [String? emoji]) async {
    final heart = emoji == null || emoji == '❤️';
    final selected = heart
        ? post['yeahed'] == true
        : (post['myReactions'] as Map?)?[emoji] == true;
    final id = post['id'] as String;
    if (!reacting.add(id)) return;
    setState(() {});
    try {
      final result = await widget.api.verse({
        ..._destination(widget.game),
        'action': heart
            ? (selected ? 'unyeah' : 'yeah')
            : (selected ? 'unreact' : 'react'),
        if (!heart) 'emoji': emoji,
        'post': id,
      });
      final updated = (result['posts'] as List).singleWhere(
        (item) => item['id'] == id,
      );
      if (!mounted) return;
      for (final item in feed?['posts'] ?? const []) {
        if (item['id'] == id) {
          item['yeahed'] = updated['yeahed'];
          item['yeahs'] = updated['yeahs'];
          item['reactions'] = updated['reactions'];
          item['myReactions'] = updated['myReactions'];
        }
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Couldn’t update your reaction. Refresh and try again.',
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => reacting.remove(id));
    }
  }

  final reported = <String>{};

  Future<void> reportPost(String id) async {
    final token = widget.api.token;
    final sent = await showDialog<bool>(
      context: context,
      useRootNavigator: false,
      barrierDismissible: false,
      builder: (_) => _VerseReport(
        api: widget.api,
        token: token,
        destination: widget.game,
        post: id,
        reply: thread != null && id != thread,
      ),
    );
    if (!mounted || sent != true || widget.api.token != token) return;
    setState(() => reported.add(id));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Report received by OpenVerse.')),
    );
  }

  Future<void> removePost(String id) async {
    final reply = thread != null && id != thread;
    final destination = widget.game;
    final token = widget.api.token;
    final accepted = await showDialog<bool>(
      context: context,
      useRootNavigator: false,
      builder: (ctx) => AlertDialog(
        title: Text(reply ? 'Delete your reply?' : 'Delete your post?'),
        content: Text(
          reply
              ? 'This removes your reply from OpenVerse. You can’t undo this.'
              : 'This removes your post from OpenVerse. The discussion and links to it will no longer open in Community. You can’t undo this.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(ctx).colorScheme.error,
              foregroundColor: Theme.of(ctx).colorScheme.onError,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            icon: const Icon(Icons.delete_outline),
            label: const Text('Delete'),
          ),
        ],
      ),
    );
    if (!mounted ||
        accepted != true ||
        token != widget.api.token ||
        destination.id != widget.game.id ||
        destination.kind != widget.game.kind) {
      return;
    }
    if (loading ||
        feed?['writable'] != true ||
        !(feed?['posts'] as List? ?? []).any(
          (p) =>
              p['id'] == id && p['canDelete'] == true && p['official'] != true,
        )) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('The discussion changed. Review it and try again.'),
        ),
      );
      return;
    }
    setState(() => loading = true);
    var removed = false;
    try {
      final result = await widget.api.verse({
        ..._destination(destination),
        'action': 'delete',
        'post': id,
      });
      removed = result['deleted'] == id;
    } catch (_) {
      // A lost response can also mean the deletion succeeded. Read back once.
    }
    if (!mounted) return;
    if (removed) {
      revealed.remove(id);
      if (thread == id) {
        thread = null;
        if (finding) toggleSearch();
      }
      if (selectedMatch == id) selectedMatch = null;
      feed = null;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          removed
              ? (reply ? 'Reply deleted' : 'Post deleted')
              : 'Deletion unconfirmed. Check the refreshed discussion.',
        ),
      ),
    );
    await load();
  }

  Future<void> share(String id) async {
    final ref = _Reference(widget.game, thread ?? id, id);
    final dest = await showDialog<CatalogItem>(
      context: context,
      useRootNavigator: false,
      builder: (_) => _ShareVerse(widget.api, ref),
    );
    if (!mounted || dest == null) return;
    final posted = await showDialog<bool>(
      context: context,
      useRootNavigator: false,
      barrierDismissible: false,
      builder: (_) => _Composer(
        api: widget.api,
        game: dest,
        parent: null,
        authors: const {},
        initialLink: ref.uri.toString(),
      ),
    );
    if (mounted && posted != true) setState(() {});
    if (mounted && posted == true) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Shared to ${dest.name}')));
    }
  }

  Widget post(Map p) {
    final id = p['id'] as String;
    final liked = p['yeahed'] == true;
    final counts = (p['reactions'] as Map? ?? const {}).cast<String, int>();
    final choices = (p['myReactions'] as Map? ?? const {}).keys
        .cast<String>()
        .toList();
    final allowEmoji = feed?['canReactEmoji'] == true;
    final writable = feed?['writable'] == true;
    final hidden = p['spoiler'] == true && !revealed.contains(id);
    final timestamp = DateTime.tryParse(p['created'] ?? '')?.toLocal();
    final loc = MaterialLocalizations.of(context);
    final desktop = DesktopChrome.of(context);
    return Card(
      color: desktop ? Colors.transparent : null,
      shape: desktop
          ? Border(bottom: BorderSide(color: Theme.of(context).dividerColor))
          : null,
      margin: EdgeInsets.only(bottom: desktop ? 0 : 10),
      child: Padding(
        padding: desktop
            ? const EdgeInsets.symmetric(horizontal: 4, vertical: 16)
            : const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                PlayerAvatar(
                  api: widget.api,
                  name: '',
                  lookup: () => widget.api.verse({
                    ..._destination(widget.game),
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
                MessageBody(
                  p['body'],
                  key: ValueKey(id),
                  style: const TextStyle(fontSize: 14, height: 1.45),
                ),
              _LinkPreview(p['body'] ?? '', api: widget.api, key: ObjectKey(p)),
              if (p['attachment'] == true &&
                  RegExp(r'^[a-zA-Z0-9_-]{1,128}$').hasMatch(id))
                _PostImage(
                  NetworkImage('https://verse.openpak.org/posts/$id/media'),
                ),
              if (p['video'] == true &&
                  RegExp(r'^[a-zA-Z0-9_-]{1,128}$').hasMatch(id))
                _WatchClip(source: 'https://verse.openpak.org/posts/$id/video'),
              for (final path in [p['drawing'], p['image']])
                if (media(path) != null) _PostImage(NetworkImage(media(path)!)),
            ],
            Wrap(
              spacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                if (feed?['canReact'] == true || (p['yeahs'] ?? 0) > 0)
                  Semantics(
                    toggled: liked,
                    child: Tooltip(
                      message: feed?['canReact'] != true
                          ? 'Hearts'
                          : liked
                          ? 'Remove heart'
                          : 'Add heart',
                      child: TextButton.icon(
                        style: TextButton.styleFrom(
                          foregroundColor: liked
                              ? const Color(0xffff8095)
                              : null,
                        ),
                        onPressed:
                            feed?['canReact'] != true ||
                                reacting.contains(id) ||
                                loading
                            ? null
                            : () => react(p),
                        icon: Icon(
                          liked ? Icons.favorite : Icons.favorite_border,
                          size: 17,
                        ),
                        label: Text("${p['yeahs'] ?? 0}"),
                      ),
                    ),
                  ),
                if (allowEmoji || counts.isNotEmpty)
                  ReactionStrip(
                    counts: counts,
                    selected: choices,
                    enabled: allowEmoji && !reacting.contains(id) && !loading,
                    toggle: (e) => react(p, e),
                    more: () => chooseReaction(p),
                  ),
                IconButton(
                  tooltip: 'Share post',
                  icon: const Icon(Icons.shortcut_outlined, size: 18),
                  onPressed: () => share(id),
                ),
                if (p['canReport'] == true && p['canDelete'] != true)
                  IconButton(
                    tooltip: reported.contains(id)
                        ? 'Reported'
                        : thread != null && id != thread
                        ? 'Report reply'
                        : 'Report post',
                    icon: Icon(
                      reported.contains(id) ? Icons.flag : Icons.outlined_flag,
                      size: 18,
                    ),
                    onPressed: loading || reported.contains(id)
                        ? null
                        : () => reportPost(id),
                  ),
                if (writable && p['canDelete'] == true && p['official'] != true)
                  IconButton(
                    tooltip: thread != null && id != thread
                        ? 'Delete reply'
                        : 'Delete post',
                    icon: const Icon(Icons.delete_outline, size: 18),
                    onPressed: loading || reacting.contains(id)
                        ? null
                        : () => removePost(id),
                  ),
                if (thread == null && (writable || (p['replies'] ?? 0) > 0))
                  TextButton.icon(
                    icon: Icon(
                      writable
                          ? Icons.chat_bubble_outline
                          : Icons.forum_outlined,
                      size: 16,
                    ),
                    label: Text(
                      writable
                          ? "Replies (${p['replies'] ?? 0})"
                          : "View discussion (${p['replies']})",
                    ),
                    onPressed: loading
                        ? null
                        : () {
                            if (finding) toggleSearch();
                            thread = id;
                            feed = null;
                            load();
                          },
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final posts = (feed?['posts'] as List? ?? []).cast<Map>();
    final target = thread != null && thread == widget.initialThread
        ? widget.mention
        : null;
    final highlighted = target == null
        ? null
        : posts.where((p) => p['id'] == target).firstOrNull;
    final filtering = finding && query.isNotEmpty;
    final results = filtering ? posts.where(matches).toList() : const <Map>[];
    final current = results.indexWhere((p) => p['id'] == selectedMatch);
    final index = current < 0 ? 0 : current;
    final active = results.isEmpty ? null : results[index];
    void move(int delta) {
      if (results.isEmpty) return;
      setState(
        () => selectedMatch = results[(index + delta) % results.length]['id'],
      );
    }

    final list = ListView(
      key: ValueKey((
        widget.game.id,
        thread,
        page,
        popular,
        filtering,
        active?['id'],
      )),
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 18),
      children: [
        if (!filtering && thread == null) widget.votes,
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
                        if (finding) toggleSearch();
                        thread = null;
                        feed = null;
                        load();
                      },
              )
            else ...[
              if (!DesktopChrome.of(context))
                const Text(
                  'OpenVerse',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
              for (final order in [false, true])
                SectionTab(
                  icon: order
                      ? Icons.local_fire_department_outlined
                      : Icons.schedule,
                  label: order ? 'Popular' : 'Latest',
                  selected: popular == order,
                  onTap: loading
                      ? null
                      : () {
                          popular = order;
                          page = 1;
                          feed = null;
                          load();
                        },
                ),
            ],
            if (widget.searchSignal == null && !finding)
              IconButton(
                tooltip: 'Search posts',
                onPressed: toggleSearch,
                icon: const Icon(Icons.search, size: 19),
              ),
            IconButton(
              tooltip: 'Refresh posts',
              onPressed: loading ? null : load,
              icon: const Icon(Icons.refresh, size: 18),
            ),
            IconButton(
              tooltip: 'OpenVerse drafts',
              icon: Badge.count(
                count: _postsFor(widget.api).length,
                isLabelVisible: _postsFor(widget.api).isNotEmpty,
                child: const Icon(Icons.drafts_outlined, size: 18),
              ),
              onPressed: openDrafts,
            ),
            if (feed?['writable'] == true)
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  minimumSize: const Size(0, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  textStyle: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                  ),
                ),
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
          ),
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
        else if (!loading &&
            !error &&
            posts.isEmpty &&
            widget.game.id != 'rules' &&
            widget.game.id != 'welcome')
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 28),
            child: Center(child: Text('No posts yet in this community.')),
          ),
        if (filtering) ...[
          if (active != null)
            post(active)
          else if (!loading && !error && posts.isNotEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 22),
              child: Center(
                child: Text(
                  thread == null
                      ? 'No matches on this page'
                      : 'No matches in this discussion',
                ),
              ),
            ),
        ] else if (highlighted != null) ...[
          Text(
            widget.shared ? 'Shared post' : 'Mentioned you',
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
          ColoredBox(
            color: Theme.of(context).colorScheme.primary.withValues(alpha: .08),
            child: post(highlighted),
          ),
          if (posts.length > 1)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 10),
              child: Text(
                'Thread',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
            ),
        ] else if (target != null && !loading && !error)
          Text(
            widget.shared
                ? 'Original unavailable'
                : 'This mention is no longer available.',
          ),
        if (!filtering)
          for (final item in posts)
            if (item != highlighted) post(item),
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
                          load(searchDirection: filtering ? -1 : 0);
                        },
                  child: const Text('Newer'),
                ),
              const Spacer(),
              if (feed?['more'] == true && page < 10000)
                TextButton(
                  onPressed: loading
                      ? null
                      : () {
                          page++;
                          feed = null;
                          load(searchDirection: filtering ? 1 : 0);
                        },
                  child: const Text('Older'),
                ),
            ],
          ),
      ],
    );
    return CallbackShortcuts(
      bindings: {
        for (final shortcut in [
          const SingleActivator(LogicalKeyboardKey.keyF, control: true),
          const SingleActivator(LogicalKeyboardKey.keyF, meta: true),
        ])
          shortcut: () {
            if (!finding) toggleSearch();
          },
        if (finding) ...{
          const SingleActivator(LogicalKeyboardKey.escape): toggleSearch,
          const SingleActivator(LogicalKeyboardKey.enter): () => move(1),
          const SingleActivator(LogicalKeyboardKey.enter, shift: true): () =>
              move(-1),
          const SingleActivator(LogicalKeyboardKey.arrowDown): () => move(1),
          const SingleActivator(LogicalKeyboardKey.arrowUp): () => move(-1),
        },
      },
      child: Focus(
        autofocus: true,
        child: Column(
          children: [
            ClipRect(
              child: AnimatedSwitcher(
                duration: const Duration(milliseconds: 170),
                transitionBuilder: (child, anim) => SlideTransition(
                  position: Tween<Offset>(
                    begin: const Offset(0, -1),
                    end: Offset.zero,
                  ).animate(anim),
                  child: child,
                ),
                child: !finding
                    ? const SizedBox.shrink()
                    : Material(
                        color: Theme.of(context).colorScheme.surfaceContainer,
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(12, 6, 8, 6),
                          child: Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  autofocus: true,
                                  maxLength: 120,
                                  decoration: InputDecoration(
                                    isDense: true,
                                    counterText: '',
                                    hintText: thread == null
                                        ? 'Search posts · page $page'
                                        : 'Search discussion',
                                  ),
                                  onChanged: (text) {
                                    if (!finding) return;
                                    setState(() {
                                      query = text.trim().toLowerCase();
                                      selectedMatch = null;
                                    });
                                  },
                                  onSubmitted: (_) => move(1),
                                  onEditingComplete: () {},
                                ),
                              ),
                              const SizedBox(width: 8),
                              Text(
                                results.isEmpty
                                    ? '0/0'
                                    : '${index + 1}/${results.length}',
                                style: Theme.of(context).textTheme.labelSmall,
                              ),
                              for (final delta in [-1, 1])
                                IconButton(
                                  visualDensity: VisualDensity.compact,
                                  tooltip: delta < 0
                                      ? 'Previous match'
                                      : 'Next match',
                                  onPressed: results.length < 2
                                      ? null
                                      : () => move(delta),
                                  icon: Icon(
                                    delta < 0
                                        ? Icons.keyboard_arrow_up
                                        : Icons.keyboard_arrow_down,
                                  ),
                                ),
                              IconButton(
                                visualDensity: VisualDensity.compact,
                                tooltip: 'Close search',
                                onPressed: toggleSearch,
                                icon: const Icon(Icons.close, size: 18),
                              ),
                            ],
                          ),
                        ),
                      ),
              ),
            ),
            Expanded(child: list),
          ],
        ),
      ),
    );
  }
}

class _Composer extends StatefulWidget {
  const _Composer({
    required this.api,
    required this.game,
    required this.parent,
    required this.authors,
    this.initialLink,
    this.saved,
    this.source,
  });
  final OpenPakApi api;
  final CatalogItem game;
  final String? parent;
  final Map<String, String?> authors;
  final String? initialLink;
  final _SavedPost? saved;
  final String? source;
  @override
  State<_Composer> createState() => _ComposerState();
}

class _ComposerState extends State<_Composer> {
  final mentionFocus = FocusNode();
  final draft = TextEditingController();
  late final List<_SavedPost> posts;
  Uint8List? savedVideo;
  @override
  void initState() {
    super.initState();
    posts = _postsFor(widget.api);
    final saved = widget.saved;
    if (saved != null && posts.contains(saved)) {
      draft.text = saved.text;
      draft.selection = TextSelection.collapsed(offset: draft.text.length);
      spoiler = saved.spoiler;
      clip = saved.file;
      type = saved.mime;
      if (type == 'video/mp4') {
        savedVideo = saved.bytes;
      } else {
        imageBytes = saved.bytes;
      }
    } else if (widget.initialLink != null) {
      draft.text = '\n${widget.initialLink}';
      draft.selection = const TextSelection.collapsed(offset: 0);
    }
    draft.addListener(_refresh);
  }

  void _refresh() => setState(() {});
  bool spoiler = false, sending = false;
  String? problem;
  @override
  void dispose() {
    mentionFocus.dispose();
    draft.dispose();
    super.dispose();
  }

  PlatformFile? clip;
  Uint8List? imageBytes;
  String type = 'video/mp4';
  static const types = {
    'mp4': 'video/mp4',
    'gif': 'image/gif',
    'png': 'image/png',
    'jpeg': 'image/jpeg',
    'jpg': 'image/jpeg',
  };
  Future<void> pickClip([PlatformFile? dropped]) async {
    try {
      final result = dropped == null
          ? await FilePicker.platform.pickFiles(
              type: FileType.custom,
              allowedExtensions: types.keys.toList(),
            )
          : null;
      if (!mounted || sending) return;
      final file = dropped ?? result?.files.single;
      if (file == null) return;
      final mime = types[file.extension?.toLowerCase()];
      final image = mime != 'video/mp4';
      if (mime == null ||
          file.size < 1 ||
          file.size > (image ? 8 : 16) * 1024 * 1024 ||
          (file.path == null && (!image || file.bytes == null))) {
        setState(
          () => problem =
              'Choose a GIF, PNG or JPEG up to 8 MiB or MP4 up to 16 MiB.',
        );
        return;
      }
      final bytes = image ? file.bytes ?? await file.xFile.readAsBytes() : null;
      if (!mounted || sending) return;
      setState(() {
        savedVideo = null;
        imageBytes = bytes;
        type = mime;
        clip = file;
        problem = null;
      });
    } catch (_) {
      if (mounted) setState(() => problem = 'Could not open this attachment.');
    }
  }

  Future<void> publish() async {
    if (sending || draft.text.trim().isEmpty || draft.text.runes.length > 280) {
      return;
    }
    setState(() {
      sending = true;
      problem = null;
    });
    try {
      if (posts != _postsFor(widget.api)) throw StateError('Session changed');
      final command = <String, Object>{
        ..._destination(widget.game),
        'action': widget.parent == null ? 'post' : 'reply',
        if (widget.parent != null) 'post': widget.parent!,
        'body': draft.text.trim(),
        'spoiler': spoiler,
      };
      if (clip == null) {
        await widget.api.verse(command);
      } else {
        if (imageBytes == null &&
            await clip!.xFile.length() > 16 * 1024 * 1024) {
          throw const FormatException();
        }
        final bytes = imageBytes ?? await clip!.xFile.readAsBytes();
        if (savedVideo != null && !listEquals(savedVideo, bytes)) {
          if (mounted) {
            setState(() {
              sending = false;
              problem = 'Video changed. Remove it and select it again.';
            });
          }
          return;
        }
        if (posts != _postsFor(widget.api)) throw StateError('Session changed');
        await widget.api.verseClip(command, bytes, type: type);
      }
      posts.remove(widget.saved);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          sending = false;
          problem = e is ApiException && [413, 422].contains(e.statusCode)
              ? imageBytes != null
                    ? 'Use a smaller GIF, JPEG or PNG up to 8 MiB.'
                    : 'Use a 60s MP4 up to 16 MiB, H.264 up to 1080p with optional AAC audio.'
              : e is ApiException && e.statusCode < 500
              ? 'OpenVerse declined the post. Check the rules or try again later.'
              : 'Publication unconfirmed. Check the feed before retrying.';
        });
      }
    }
  }

  bool preview = false, revealed = false;
  bool saving = false;
  Future<void> save() async {
    setState(() {
      saving = true;
      sending = true;
    });
    try {
      final others = posts.where((d) => d != widget.saved);
      if (others.length >= 32 ||
          others.fold<int>(0, (n, d) => n + (d.bytes?.length ?? 0)) +
                  (clip?.size ?? 0) >
              32 * 1024 * 1024) {
        setState(
          () => problem =
              'Drafts are full. Delete another draft or remove the attachment.',
        );
        return;
      }
      if (clip != null &&
          imageBytes == null &&
          savedVideo == null &&
          await clip!.xFile.length() != clip!.size) {
        throw const FormatException();
      }
      final bytes = imageBytes ?? savedVideo ?? await clip?.xFile.readAsBytes();
      if (!mounted || posts != _postsFor(widget.api)) return;
      if (bytes != null && bytes.length != clip!.size) {
        throw const FormatException();
      }
      posts.remove(widget.saved);
      posts.insert(
        0,
        _SavedPost(
          widget.game,
          widget.parent,
          draft.text,
          spoiler,
          clip,
          type,
          bytes,
        ),
      );
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('OpenVerse draft saved')));
      Navigator.pop(context);
    } catch (_) {
      if (mounted) {
        setState(
          () => problem =
              'Could not save this attachment. Remove it or choose it again.',
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          saving = false;
          sending = false;
        });
      }
    }
  }

  Future<void> close() async {
    if (sending) return;
    if (widget.saved != null || clip != null || draft.text.trim().isNotEmpty) {
      final action = await showDialog<String>(
        context: context,
        useRootNavigator: false,
        builder: (ctx) => AlertDialog(
          title: const Text('Save draft?'),
          content: const Text(
            'Keep this draft until you sign out or quit. Nothing will be posted.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Keep editing'),
            ),
            TextButton(
              onPressed: () => Navigator.pop(ctx, 'discard'),
              child: const Text('Discard'),
            ),
            FilledButton(
              onPressed: clip == null && draft.text.trim().isEmpty
                  ? null
                  : () => Navigator.pop(ctx, 'save'),
              child: const Text('Save draft'),
            ),
          ],
        ),
      );
      if (!mounted || action == null) return;
      if (action == 'save') {
        await save();
        return;
      }
      posts.remove(widget.saved);
    }
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final game = widget.game;
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final count = draft.text.runes.length;
    final valid = draft.text.trim().isNotEmpty && count <= 280;
    final reply = widget.parent != null;
    final muted = colors.onSurfaceVariant;
    final fallback = ColoredBox(
      color: colors.primaryContainer,
      child: Icon(
        reply ? Icons.reply : Icons.sports_esports_outlined,
        color: colors.onPrimaryContainer,
      ),
    );
    final compact = MediaQuery.sizeOf(context).width < 450;
    final pad = compact ? 12.0 : 20.0;
    return PopScope(
      canPop:
          widget.saved == null &&
          !sending &&
          clip == null &&
          draft.text.trim().isEmpty,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) close();
      },
      child: Dialog(
        insetPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
        clipBehavior: Clip.antiAlias,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 540),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Flexible(
                child: SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(pad, pad, pad, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(11),
                            child: SizedBox.square(
                              dimension: 46,
                              child:
                                  game.artUrl.startsWith('/') &&
                                      !game.artUrl.startsWith('//')
                                  ? Image.network(
                                      widget.api.absolute(game.artUrl),
                                      fit: BoxFit.cover,
                                      errorBuilder: (_, _, _) => fallback,
                                    )
                                  : fallback,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  preview
                                      ? 'Post preview'
                                      : reply
                                      ? 'Reply on OpenVerse'
                                      : 'New OpenVerse post',
                                  style: const TextStyle(
                                    fontSize: 17,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  [
                                    game.name,
                                    game.console,
                                  ].where((s) => s.isNotEmpty).join('  ·  '),
                                  style: TextStyle(color: muted, fontSize: 13),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            tooltip: 'Close composer',
                            onPressed: sending ? null : close,
                            icon: const Icon(Icons.close, size: 20),
                          ),
                        ],
                      ),
                      if (widget.source != null)
                        Text(
                          'Replying to ${widget.source}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: muted),
                        ),
                      const SizedBox(height: 16),
                      Container(
                        decoration: BoxDecoration(
                          color: theme.scaffoldBackgroundColor,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: colors.outlineVariant),
                        ),
                        padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (preview)
                              ConstrainedBox(
                                constraints: const BoxConstraints(
                                  minHeight: 120,
                                ),
                                child: spoiler && !revealed
                                    ? Center(
                                        child: TextButton.icon(
                                          onPressed: () =>
                                              setState(() => revealed = true),
                                          icon: const Icon(
                                            Icons.visibility_outlined,
                                          ),
                                          label: const Text('Reveal spoiler'),
                                        ),
                                      )
                                    : MessageBody(
                                        draft.text.trim(),
                                        style: const TextStyle(
                                          fontSize: 15,
                                          height: 1.5,
                                        ),
                                      ),
                              )
                            else
                              MentionPicker(
                                api: widget.api,
                                controller: draft,
                                focus: mentionFocus,
                                authors: widget.authors,
                                child: MessageShortcuts(
                                  child: EmojiComposer(
                                    api: widget.api,
                                    maxBytes: 1120,
                                    maxRunes: 280,
                                    child: TextField(
                                      autofocus: true,
                                      focusNode: mentionFocus,
                                      contextMenuBuilder: messageSelectionMenu,
                                      controller: draft,
                                      readOnly: sending,
                                      maxLength: 280,
                                      minLines: 5,
                                      maxLines: 8,
                                      style: const TextStyle(
                                        fontSize: 15,
                                        height: 1.5,
                                      ),
                                      decoration:
                                          const InputDecoration.collapsed(
                                            hintText: 'Write a public message',
                                          ).copyWith(
                                            counterText: '',
                                            filled: false,
                                            focusedBorder: InputBorder.none,
                                            enabledBorder: InputBorder.none,
                                          ),
                                    ),
                                  ),
                                ),
                              ),
                            if (!preview)
                              const Text(
                                'Mention someone with @handle',
                                style: TextStyle(fontSize: 12),
                              ),
                            if (preview && (!spoiler || revealed))
                              _LinkPreview(draft.text),
                            if (clip == null && !preview)
                              TextButton.icon(
                                onPressed: sending ? null : pickClip,
                                icon: const Icon(Icons.attach_file, size: 18),
                                label: const Text('Add video, GIF or photo'),
                              )
                            else if (clip != null &&
                                (!preview || !spoiler || revealed))
                              Row(
                                children: [
                                  Expanded(
                                    child: imageBytes != null
                                        ? _PostImage(MemoryImage(imageBytes!))
                                        : _WatchClip(
                                            source: clip!.path!,
                                            label: clip!.name,
                                          ),
                                  ),
                                  if (!preview)
                                    IconButton(
                                      tooltip: 'Remove attachment',
                                      onPressed: sending
                                          ? null
                                          : () => setState(() {
                                              savedVideo = null;
                                              clip = null;
                                              imageBytes = null;
                                            }),
                                      icon: const Icon(Icons.close),
                                    ),
                                ],
                              ),
                            const Divider(height: 16),
                            Row(
                              children: [
                                Flexible(
                                  child: FilterChip(
                                    avatar: Icon(
                                      spoiler
                                          ? Icons.visibility_off
                                          : Icons.visibility_outlined,
                                      size: 16,
                                    ),
                                    showCheckmark: false,
                                    selected: spoiler,
                                    label: const Text('Spoiler'),
                                    onSelected: sending || preview
                                        ? null
                                        : (v) => setState(() => spoiler = v),
                                  ),
                                ),
                                const Spacer(),
                                Text(
                                  '$count / 280',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: count > 280 ? colors.error : muted,
                                  ),
                                ),
                                const SizedBox(width: 9),
                                SizedBox.square(
                                  dimension: 16,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    value: (count / 280).clamp(0, 1),
                                    backgroundColor: colors.outlineVariant,
                                    color: count > 280
                                        ? colors.error
                                        : colors.primary,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Icon(Icons.public, size: 16, color: muted),
                          const SizedBox(width: 7),
                          Expanded(
                            child: Text(
                              spoiler
                                  ? 'Public · Message hidden until revealed'
                                  : 'Public · Anyone on OpenVerse can read this',
                              style: TextStyle(color: muted, fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                      if (count > 280)
                        Text(
                          'Some emoji count as multiple characters. Shorten your message.',
                          style: TextStyle(color: colors.error),
                        ),
                      if (problem != null)
                        Text(problem!, style: TextStyle(color: colors.error)),
                    ],
                  ),
                ),
              ),
              const Divider(height: 1),
              Padding(
                padding: EdgeInsets.symmetric(horizontal: pad, vertical: 12),
                child: OverflowBar(
                  alignment: MainAxisAlignment.spaceBetween,
                  overflowAlignment: OverflowBarAlignment.end,
                  spacing: 4,
                  children: [
                    TextButton.icon(
                      onPressed: sending || !valid
                          ? null
                          : () => setState(() {
                              preview = !preview;
                              revealed = false;
                            }),
                      icon: Icon(
                        preview
                            ? Icons.edit_outlined
                            : Icons.visibility_outlined,
                        size: 17,
                      ),
                      label: Text(preview ? 'Edit' : 'Preview'),
                    ),
                    FilledButton.icon(
                      onPressed: sending || !valid ? null : publish,
                      icon: const Icon(Icons.send_rounded, size: 17),
                      label: Text(
                        sending
                            ? saving
                                  ? 'Saving…'
                                  : 'Posting…'
                            : reply
                            ? 'Post reply'
                            : compact
                            ? 'Post'
                            : 'Post to OpenVerse',
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    ).withFileDrop(
      editor: mentionFocus,
      destination: (widget.api.token, widget.game, widget.parent),
      enabled: !sending && !preview && clip == null,
      media: true,
      attach: pickClip,
    );
  }
}

class _WatchClip extends StatelessWidget {
  const _WatchClip({required this.source, this.label = 'Play video'});
  final String source, label;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 6),
    child: FilledButton.tonalIcon(
      icon: const Icon(Icons.play_circle_outline),
      label: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
      onPressed: () => showDialog<void>(
        context: context,
        builder: (_) => ClipDialog(source),
      ),
    ),
  );
}

class _PostImage extends StatelessWidget {
  const _PostImage(this.image);
  final ImageProvider image;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 10),
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxHeight: 250),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          onTap: () => showDialog<void>(
            context: context,
            useRootNavigator: false,
            builder: (_) => PhotoViewer(
              title: 'OpenVerse',
              picture: Image(
                image: image,
                fit: BoxFit.contain,
                errorBuilder: (_, _, _) =>
                    const Center(child: Text('Image unavailable')),
              ),
            ),
          ),
          child: Image(
            image: image,
            fit: BoxFit.contain,
            errorBuilder: (_, _, _) => const Text('Image unavailable'),
          ),
        ),
      ),
    ),
  );
}

class _LinkPreview extends StatelessWidget {
  const _LinkPreview(this.body, {this.api, super.key});
  final OpenPakApi? api;
  final String body;
  @override
  Widget build(BuildContext context) {
    if (body.contains('||') || body.contains(String.fromCharCode(96))) {
      return const SizedBox.shrink();
    }
    for (final match in RegExp(r"""https?://[^\s<>"']+""").allMatches(body)) {
      final raw = match.group(0)!.replaceFirst(RegExp(r'[.,;:!?)]+$'), '');
      final uri = messageLink(raw);
      if (uri == null ||
          uri.host.isEmpty ||
          uri.userInfo.isNotEmpty ||
          raw.contains('\\')) {
        continue;
      }
      final ref = _Reference.parse(uri);
      if (ref != null && api != null) {
        return _SourceCard(api!, ref, key: ValueKey(uri));
      }
      final label = uri.path
          .split('/')
          .where((p) => p.isNotEmpty)
          .lastOrNull
          ?.replaceAll(RegExp('[-_]'), ' ')
          .trim();
      return Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Material(
          color: Theme.of(context).colorScheme.primary.withValues(alpha: .09),
          borderRadius: BorderRadius.circular(12),
          child: ListTile(
            dense: true,
            leading: const Icon(Icons.link),
            title: Text(
              uri.authority,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            subtitle: Text(
              label == null || label.isEmpty ? 'Open website' : label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            trailing: const Icon(Icons.open_in_new, size: 16),
            onTap: () => confirmMessageLink(context, uri),
          ),
        ),
      );
    }
    return const SizedBox.shrink();
  }
}
