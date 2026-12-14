import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';

import 'api.dart';
import 'open_sites.dart';
import 'open_url.dart';
import 'pakka_page.dart';
import 'support_page.dart';

/// Uses the same baseline and bottom border as the right-pane app bars.
class CommunityHeader extends StatelessWidget {
  const CommunityHeader({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      height: theme.appBarTheme.toolbarHeight ?? kToolbarHeight,
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(
            color: theme.dividerTheme.color ?? theme.dividerColor,
          ),
        ),
      ),
      child: child,
    );
  }
}

class CommunityPage extends StatefulWidget {
  const CommunityPage({
    super.key,
    required this.api,
    this.sidebar,
    this.contentPane,
    this.commands,
    this.onUnread,
  });
  final Widget Function(
    List<Map> channels,
    String current,
    ValueChanged<String> select,
  )?
  sidebar;
  final Widget Function(Widget channel)? contentPane;
  final Stream<String>? commands;
  final ValueChanged<int>? onUnread;
  final OpenPakApi api;

  @override
  State<CommunityPage> createState() => _CommunityPageState();
}

class _CommunityPageState extends State<CommunityPage> {
  final timeline = ScrollController();
  final composer = FocusNode();
  Completer<void>? activeRequest;
  void jumpToLatest() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && timeline.hasClients) {
        timeline.jumpTo(timeline.position.maxScrollExtent);
      }
    });
  }

  final draft = TextEditingController();
  late final Timer timer;
  StreamSubscription<String>? commands;
  late final Future<List<CatalogItem>> catalogue;
  final target = TextEditingController();
  final role = TextEditingController();
  late final Future<List<NewsArticle>> articles;
  Map<String, dynamic>? snapshot;
  bool reviewing = false, retrySend = false;
  bool unavailable = false;
  String channel = 'updates';
  String? nonce, eventID;
  int capacity = 0, reply = 0, before = 0;
  String search = '',
      scope = 'channel',
      capability = 'view',
      effect = 'inherit',
      kind = 'role',
      inspection = '';
  final category = TextEditingController();

  @override
  void initState() {
    super.initState();
    articles = widget.api.news().catchError((Object _) => <NewsArticle>[]);
    catalogue = widget.api.requests().catchError((Object _) => <CatalogItem>[]);
    commands = widget.commands?.listen((cmd) {
      if (cmd == 'updates') {
        refresh('list', {'channel': 'updates'});
      } else if (cmd == 'read_all') {
        refresh('read_all');
      } else {
        refresh();
      }
    });
    refresh();
    timer = Timer.periodic(const Duration(seconds: 8), (_) {
      if (WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed &&
          ModalRoute.of(context)?.isCurrent == true) {
        refresh();
      }
    });
  }

  @override
  void dispose() {
    commands?.cancel();
    timer.cancel();
    timeline.dispose();
    composer.dispose();
    draft.dispose();
    target.dispose();
    role.dispose();
    category.dispose();
    super.dispose();
  }

  Future<void> refresh([
    String action = 'list',
    Map<String, Object> args = const {},
  ]) async {
    final origin = channel;
    while (activeRequest != null) {
      if (action == 'list' && args.isEmpty) return;
      await activeRequest!.future;
      if (!mounted || origin != channel && args['channel'] == null) return;
      if (action == 'send' && (nonce != args['nonce'] || snapshot == null)) {
        return;
      }
    }
    activeRequest = Completer<void>();
    if (reviewing && action == 'list' && args.isEmpty) action = 'queue';
    if ((args['channel'] != null && args['channel'] != channel) ||
        action == 'send' ||
        action == 'queue') {
      search = '';
      before = 0;
    }
    final text = draft.text;
    try {
      final result = await widget.api.community({
        'action': action,
        if (before > 0) 'before': before,
        if (search.isNotEmpty) 'search': search,
        'channel': channel,
        ...args,
      });
      if (!mounted) return;
      setState(() {
        if (action == 'preview' || action == 'audit') {
          final v = result['preview'] as Map?;
          inspection = v != null
              ? (v['name'] == ''
                    ? 'Hidden'
                    : [
                        'Can view',
                        for (final k in ['history', 'write', 'react', 'manage'])
                          if (v[k] == true) k,
                      ].join(' · '))
              : (result['audit'] as List? ?? [])
                    .map(
                      (a) =>
                          "${a['at']} · ${a['actor']} · ${a['action']} ${a['subject'] ?? ''}",
                    )
                    .join('\n');
          if (inspection.isEmpty) inspection = 'No changes';
          return;
        }
        if (channel != result['channel'] ||
            action == 'override' ||
            action == 'category' ||
            !(result['roles'] as List).contains('admin')) {
          inspection = '';
          target.clear();
          role.clear();
          category.clear();
        }
        if (channel != result['channel'] ||
            !(result['channels'] as List).any(
              (c) => c['name'] == result['channel'] && c['write'] == true,
            ) ||
            (action == 'send' && draft.text == text)) {
          retrySend = false;
          draft.clear();
          resetFile();
          nonce = null;
          eventID = null;
          capacity = reply = 0;
        }
        if (eventID != null &&
            !(result['events'] as List? ?? []).any(
              (e) =>
                  e['id'] == eventID &&
                  DateTime.parse(e['end']).isAfter(DateTime.now()),
            )) {
          eventID = null;
          nonce = null;
          capacity = reply = 0;
          draft.clear();
          resetFile();
        }
        final changed = channel != result['channel'];
        if (changed) toolsOpen = false;
        final wasAtBottom =
            timeline.hasClients && timeline.position.extentAfter < 60;
        final newPosts = result['posts'] as List? ?? [];
        final oldPosts = snapshot?['posts'] as List? ?? [];
        if (action == 'send' ||
            (newPosts.isNotEmpty &&
                result['channel'] != 'updates' &&
                before == 0 &&
                search.isEmpty &&
                !toolsOpen &&
                (changed ||
                    wasAtBottom &&
                        newPosts.last['id'] != oldPosts.lastOrNull?['id']))) {
          jumpToLatest();
        }
        channel = result['channel'] as String;
        reviewing = action == 'queue';
        snapshot = result;
        unavailable = false;
      });
      if (result['channels'] is List) {
        widget.onUnread?.call(
          (result['channels'] as List)
              .where((c) => c['unread'] == true && c['muted'] != true)
              .length,
        );
      }
      if (action == 'report' && mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Report submitted')));
      }
    } catch (e) {
      if (!mounted) return;
      widget.onUnread?.call(0);
      final transient = e is! ApiException || e.statusCode >= 500;
      setState(() {
        reviewing = false;
        snapshot = null;
        unavailable = true;
        if (transient &&
            (action == 'send' || retrySend) &&
            nonce != null &&
            draft.text == text) {
          retrySend = true;
          inspection = '';
          target.clear();
          role.clear();
          category.clear();
          return;
        }
        retrySend = false;
        draft.clear();
        resetFile();
        target.clear();
        role.clear();
        category.clear();
        inspection = '';
        search = '';
        before = 0;
        eventID = null;
        channel = 'updates';
        nonce = null;
        capacity = reply = 0;
      });
    } finally {
      activeRequest!.complete();
      activeRequest = null;
    }
  }

  Future<void> findPosts() async {
    var query = search;
    final term = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Search #$channel'),
        content: TextFormField(
          initialValue: search,
          autofocus: true,
          maxLength: 120,
          onChanged: (v) => query = v,
          onFieldSubmitted: (v) => Navigator.pop(ctx, v),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, query),
            child: const Text('Search'),
          ),
        ],
      ),
    );
    if (mounted && term != null) {
      before = 0;
      search = term.trim();
      await refresh();
    }
  }

  Widget choice(
    String label,
    String current,
    List<String> options,
    ValueChanged<String> change,
  ) => DropdownButtonFormField<String>(
    decoration: InputDecoration(labelText: label),
    initialValue: current,
    items: [
      for (final option in options)
        DropdownMenuItem(value: option, child: Text(option)),
    ],
    onChanged: (v) {
      if (v != null) setState(() => change(v));
    },
  );

  String? filename, fileData;
  bool toolsOpen = false;
  void resetFile() {
    filename = null;
    fileData = null;
  }

  void notify(String message) {
    if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(message)));
    }
  }

  Future<void> attach() async {
    final room = channel;
    try {
      final file = (await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['png', 'jpg', 'jpeg', 'log', 'txt'],
        withData: false,
      ))?.files.single;
      if (file == null) return;
      if (file.size == 0 ||
          file.size > 1048576 ||
          !RegExp(
            r'^[a-zA-Z0-9][a-zA-Z0-9_. ()-]{0,95}$',
          ).hasMatch(file.name)) {
        notify('Choose a file up to 1 MiB with a short, simple filename.');
        return;
      }
      final bytes = file.bytes ?? await File(file.path!).readAsBytes();
      if (!mounted || room != channel || snapshot == null || capacity != 0) {
        return;
      }
      setState(() {
        filename = file.name;
        fileData = base64Encode(bytes);
        nonce = null;
        retrySend = false;
      });
    } catch (_) {
      notify('Unable to open the file.');
    }
  }

  Future<void> download(Map p) async {
    try {
      final room = channel;
      final data = await widget.api.community({
        'action': 'download',
        'post': p['id'],
        'channel': room,
      });
      if (!mounted || channel != room || snapshot == null) return;
      final bytes = base64Decode(data['attachment']);
      final path = await FilePicker.platform.saveFile(
        fileName: p['filename'],
        bytes: bytes,
      );
      if (path != null && !(Platform.isAndroid || Platform.isIOS)) {
        await File(path).writeAsBytes(bytes);
      }
      if (path != null) notify('Attachment saved');
    } catch (_) {
      notify(
        'Cannot save this attachment. Check channel access and try again.',
      );
    }
  }

  void send() {
    if (draft.text.trim().isEmpty && filename == null) return;
    final random = Random.secure();
    nonce ??= List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
    if (widget.sidebar != null) composer.requestFocus();
    refresh('send', {
      'body': draft.text.trim().isEmpty ? 'Attachment' : draft.text,
      if (filename != null) ...{'filename': filename!, 'attachment': fileData!},
      'nonce': nonce!,
      'post': reply,
      'capacity': capacity,
      if (eventID != null) 'event': eventID!,
    });
  }

  Widget eventCard(Map e, bool writable) {
    final now = DateTime.now(),
        start = DateTime.parse(e['start']).toLocal(),
        end = DateTime.parse(e['end']).toLocal();
    final live = !now.isBefore(start) && now.isBefore(end);
    final muted = (snapshot?['channels'] as List? ?? []).any(
      (c) => c['name'] == e['channel'] && c['muted'] == true,
    );
    final due = e['remind'] == true && live && !muted;
    if (channel != 'updates' && channel != e['channel'] && !due) {
      return const SizedBox.shrink();
    }
    final local = MaterialLocalizations.of(context);
    String date(DateTime dt) => local.formatShortDate(dt);
    String time(DateTime dt) => local.formatTimeOfDay(
      TimeOfDay.fromDateTime(dt),
      alwaysUse24HourFormat: true,
    );
    final when =
        '${date(start)}  ·  ${time(start)} – ${DateUtils.isSameDay(start, end) ? "" : "${date(end)} "}${time(end)}';
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      color: live ? const Color(0xff123436) : const Color(0xff162534),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: live ? const Color(0xff317368) : const Color(0xff283a4b),
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 10,
              runSpacing: 4,
              children: [
                Text(
                  due
                      ? 'REMINDER'
                      : live
                      ? '●  LIVE NOW'
                      : now.isBefore(start)
                      ? 'UPCOMING'
                      : 'ENDED',
                  style: const TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 1,
                    color: Color(0xff70e5d3),
                  ),
                ),
                Text(
                  when,
                  style: const TextStyle(
                    fontSize: 13,
                    color: Color(0xffbbcbd7),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              "${e['game']} · ${e['title']}",
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
            if (e['detail'] != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  e['detail'],
                  style: const TextStyle(fontSize: 14, height: 1.55),
                ),
              ),
            if (now.isBefore(end) && e['code'] != null)
              SelectableText(
                "Room code  ${e['code']}",
                style: const TextStyle(fontSize: 14),
              ),
            Wrap(
              children: [
                if (now.isBefore(end))
                  TextButton(
                    onPressed: () => refresh(
                      e['remind'] == true ? 'forget' : 'remind',
                      {'event': e['id'] as String},
                    ),
                    child: Text(
                      e['remind'] == true ? 'Remove reminder' : 'Remind me',
                    ),
                  ),
                if (channel != e['channel'])
                  TextButton(
                    onPressed: () =>
                        refresh('list', {'channel': e['channel'] as String}),
                    child: const Text('Find players'),
                  ),
                if (channel == e['channel'] && writable && live)
                  TextButton(
                    onPressed: () => setState(() {
                      resetFile();
                      eventID = e['id'];
                      draft.text = e['title'];
                      capacity = 4;
                      nonce = null;
                      reply = 0;
                    }),
                    child: const Text('Plan a room'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget post(Map p, bool mod, bool writable, bool react) {
    final id = p['id'] as int;
    final author = p['author'] as String;
    final size = p['capacity'] as int? ?? 0;
    Widget act(String title, String action) => TextButton(
      onPressed: () => refresh(action, {'post': id}),
      child: Text(title),
    );
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              "${p['own'] == true ? 'You' : 'Player ${author.substring(0, min(8, author.length))}'} · #$id${p['created'] == null ? '' : '  ·  ${MaterialLocalizations.of(context).formatTimeOfDay(TimeOfDay.fromDateTime(DateTime.parse(p['created']).toLocal()))}'}",
              style: Theme.of(context).textTheme.labelLarge,
            ),
            if (p['pinned'] == true) const Text('Pinned'),
            if (mod && p['review'] != null) Text("Pakka · ${p['review']}"),
            if (p['reply'] != null) Text('Reply to #${p['reply']}'),
            SelectableText(
              p['body'] as String,
              style: const TextStyle(fontSize: 15, height: 1.45),
            ),

            if (p['filename'] != null)
              TextButton.icon(
                onPressed: () => download(p),
                icon: const Icon(Icons.download),
                label: Text(
                  "${p['filename']} · ${((p['size'] as int) / 1024).ceil()} KB",
                ),
              ),
            if (size > 0)
              Text(
                "${p['players'] ?? 0}/$size players · ${p['expires'] == null ? '2h room' : 'until ${DateTime.parse(p['expires']).toLocal()}'}",
              ),
            Wrap(
              children: [
                if (size > 0 && p['joined'] == true)
                  act(p['own'] == true ? 'Close room' : 'Leave', 'leave')
                else if (size > 0 && writable && (p['players'] ?? 0) < size)
                  act('Join room', 'join'),
                if (writable)
                  TextButton(
                    onPressed: () => setState(() {
                      reply = id;
                      nonce = null;
                    }),
                    child: const Text('Reply'),
                  ),
                if (react)
                  act(
                    "${p['liked'] == true ? '♥' : '♡'} ${p['likes'] ?? 0}",
                    p['liked'] == true ? 'unlike' : 'like',
                  ),
                if (mod)
                  act(
                    p['pinned'] == true ? 'Unpin' : 'Pin',
                    p['pinned'] == true ? 'unpin' : 'pin',
                  ),
                if (p['own'] != true) act('Report', 'report'),
                if (mod || p['own'] == true) act('Remove', 'remove'),
                if (mod && p['reported'] == true)
                  act('Dismiss report', 'dismiss'),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final channels = (snapshot?['channels'] as List? ?? []).cast<Map>();
    final posts = (snapshot?['posts'] as List? ?? []).cast<Map>();
    final roles = snapshot?['roles'] as List? ?? [];
    final selected = channels.where((c) => c['name'] == channel).firstOrNull;
    final write = !reviewing && selected?['write'] == true;
    final desktop = widget.sidebar != null;

    final now = DateTime.now();
    final events = (snapshot?['events'] as List? ?? [])
        .cast<Map>()
        .where(
          (e) =>
              DateTime.parse(e['end']).isAfter(now) &&
              (channel == 'updates' ||
                  channel == e['channel'] ||
                  e['remind'] == true &&
                      !DateTime.parse(e['start']).isAfter(now)),
        )
        .toList();
    final upcoming = events
        .where((e) => DateTime.parse(e['start']).isAfter(now))
        .toList();
    final page = Scaffold(
      appBar: desktop
          ? null
          : AppBar(
              title: const Text('Community'),
              actions: [
                IconButton(
                  tooltip: 'Help & tickets',
                  icon: const Icon(Icons.support_agent),
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => SupportPage(api: widget.api),
                    ),
                  ),
                ),
              ],
            ),
      body: SafeArea(
        child: Column(
          children: [
            Material(
              color: const Color(0xff111e2a),
              child: CommunityHeader(
                key: const ValueKey("room-header"),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 6, 0),
                  child: Row(
                    children: [
                      Icon(
                        channel == 'updates'
                            ? Icons.campaign_outlined
                            : selected?['private'] == true
                            ? Icons.lock_outline
                            : Icons.tag,
                        color: const Color(0xff70e5d3),
                        size: 23,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          reviewing
                              ? 'Report queue'
                              : channel == 'updates'
                              ? 'Updates'
                              : channel,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 19,
                          ),
                        ),
                      ),
                      if (selected != null) ...[
                        if (!reviewing && selected['history'] != false)
                          IconButton(
                            tooltip: 'Search',
                            onPressed: findPosts,
                            icon: const Icon(Icons.search, size: 21),
                          ),
                        IconButton(
                          tooltip: selected['muted'] == true
                              ? 'Unmute'
                              : 'Mute',
                          onPressed: () => refresh(
                            selected['muted'] == true ? 'unmute' : 'mute',
                          ),
                          icon: Icon(
                            selected['muted'] == true
                                ? Icons.notifications_off_outlined
                                : Icons.notifications_outlined,
                            size: 21,
                          ),
                        ),
                        IconButton(
                          tooltip: 'Channel settings',
                          isSelected: toolsOpen,
                          onPressed: () {
                            setState(() => toolsOpen = !toolsOpen);
                            if (toolsOpen && timeline.hasClients) {
                              timeline.jumpTo(0);
                            }
                          },
                          icon: const Icon(Icons.more_horiz),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
            Expanded(
              child: RefreshIndicator(
                onRefresh: () => refresh(),
                child: ListView(
                  key: ValueKey(channel),
                  controller: timeline,
                  padding: const EdgeInsets.all(16),
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: [
                    if (!desktop)
                      ListTile(
                        leading: const Icon(Icons.how_to_vote_outlined),
                        title: const Text('Did online play work?'),
                        onTap: () => Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => GameResults(api: widget.api),
                          ),
                        ),
                      ),
                    if (!desktop && channels.isNotEmpty)
                      DropdownButton<String>(
                        isExpanded: true,
                        value: channel,
                        items: [
                          for (final c in channels)
                            DropdownMenuItem(
                              value: c['name'] as String,
                              child: Text(
                                "${c['following'] == true ? '★ ' : ''}${c['private'] == true ? 'Private · ' : '# '}${c['name']}${c['unread'] == true && c['muted'] != true ? ' •' : ''}",
                              ),
                            ),
                        ],
                        onChanged: (v) {
                          if (v != null) refresh('list', {'channel': v});
                        },
                      ),

                    if (toolsOpen) ...[
                      if (selected != null) ...[
                        Wrap(
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 12,
                          runSpacing: 8,
                          children: [
                            TextButton(
                              onPressed: () => refresh(
                                selected['following'] == true
                                    ? 'unfollow'
                                    : 'follow',
                              ),
                              child: Text(
                                selected['following'] == true
                                    ? 'Unfollow'
                                    : 'Follow',
                              ),
                            ),
                            if (snapshot?['older'] != null)
                              TextButton(
                                onPressed: () {
                                  before = snapshot!['older'] as int;
                                  refresh();
                                },
                                child: const Text('Older messages'),
                              ),
                            if (before != 0 || search != '')
                              TextButton(
                                onPressed: () {
                                  before = 0;
                                  search = '';
                                  refresh();
                                },
                                child: const Text('Latest'),
                              ),
                            if (selected['manage'] == true)
                              PopupMenuButton<int>(
                                onSelected: (n) =>
                                    refresh('slow', {'seconds': n}),
                                itemBuilder: (_) => [
                                  for (final n in [0, 5, 15, 30, 60, 300])
                                    PopupMenuItem(
                                      value: n,
                                      child: Text(
                                        n == 0 ? 'Off' : '$n seconds',
                                      ),
                                    ),
                                ],
                                child: Text(
                                  "Slow mode · ${selected['slow'] ?? 0}s",
                                ),
                              ),
                            if (selected['manage'] == true)
                              Text(
                                "${selected['pending'] ?? 0} awaiting Pakka",
                              ),
                            if (selected['manage'] == true)
                              TextButton(
                                onPressed: () => refresh(
                                  reviewing ? 'list' : 'queue',
                                  {'channel': channel},
                                ),
                                child: Text(
                                  reviewing
                                      ? 'Back to chat'
                                      : "Review reports (${selected['reports'] ?? 0})",
                                ),
                              ),
                            if (!reviewing &&
                                posts.isNotEmpty &&
                                selected['unread'] == true)
                              TextButton(
                                onPressed: () => refresh('read', {
                                  'post': posts
                                      .map((p) => p['id'] as int)
                                      .reduce(max),
                                }),
                                child: const Text('Mark read'),
                              ),
                          ],
                        ),
                      ],
                      if (roles.contains('admin'))
                        ExpansionTile(
                          title: const Text('Roles & private channels'),
                          children: [
                            TextField(
                              controller: target,
                              decoration: const InputDecoration(
                                labelText: 'Member ID or channel slug',
                              ),
                            ),
                            TextField(
                              controller: role,
                              decoration: const InputDecoration(
                                labelText: 'Role',
                              ),
                            ),
                            Wrap(
                              children: [
                                for (final entry in const {
                                  'grant': 'Grant',
                                  'revoke': 'Revoke',
                                  'create_private': 'Create private',
                                  'allow_role': 'Allow role',
                                  'deny_role': 'Remove role',
                                }.entries)
                                  TextButton(
                                    onPressed: () {
                                      final isMember = [
                                        'grant',
                                        'revoke',
                                      ].contains(entry.key);
                                      refresh(entry.key, {
                                        (isMember ? 'target' : 'channel'):
                                            target.text.trim(),
                                        'role': role.text.trim(),
                                      });
                                    },
                                    child: Text(entry.value),
                                  ),
                              ],
                            ),
                          ],
                        ),
                      if (roles.contains('admin') && selected != null)
                        ExpansionTile(
                          title: Text('Permissions · $channel'),
                          children: [
                            TextField(
                              controller: category,
                              decoration: InputDecoration(
                                labelText:
                                    "Category · ${selected['category'] ?? ''}",
                              ),
                            ),
                            TextButton(
                              onPressed: () => refresh('category', {
                                'category': category.text.trim(),
                              }),
                              child: const Text('Move channel'),
                            ),
                            choice('Applies to', kind, [
                              'role',
                              'member',
                            ], (v) => kind = v),
                            TextField(
                              controller: kind == 'role' ? role : target,
                              decoration: InputDecoration(
                                labelText: kind == 'role'
                                    ? 'Role slug'
                                    : 'Member ID',
                              ),
                            ),
                            choice('Scope', scope, [
                              'channel',
                              'category',
                            ], (v) => scope = v),
                            choice('Permission', capability, [
                              'view',
                              'history',
                              'send',
                              'react',
                              'manage',
                            ], (v) => capability = v),
                            choice('Decision', effect, [
                              'inherit',
                              'deny',
                              'allow',
                            ], (v) => effect = v),
                            Wrap(
                              children: [
                                for (final action in ['preview', 'override'])
                                  TextButton(
                                    onPressed: () => refresh(action, {
                                      if (kind == 'role')
                                        'role': role.text.trim()
                                      else
                                        'target': target.text.trim(),
                                      'scope': scope,
                                      'capability': capability,
                                      'effect': effect,
                                    }),
                                    child: Text(
                                      action == 'preview'
                                          ? 'Check current access'
                                          : 'Save rule',
                                    ),
                                  ),
                                TextButton(
                                  onPressed: () => refresh('audit'),
                                  child: const Text('Recent changes'),
                                ),
                              ],
                            ),
                            if (inspection.isNotEmpty)
                              SelectableText(inspection),
                          ],
                        ),

                      const Divider(height: 24),
                    ],
                    if (!toolsOpen && reviewing)
                      TextButton(
                        onPressed: () => refresh('list', {'channel': channel}),
                        child: const Text('Back to chat'),
                      ),
                    if (!toolsOpen && (before > 0 || search != ''))
                      TextButton(
                        onPressed: () {
                          before = 0;
                          search = '';
                          refresh();
                        },
                        child: const Text('Latest'),
                      ),
                    for (final n in (snapshot?['notices'] as List? ?? []))
                      Card(
                        child: ListTile(
                          title: Text(
                            "Private · Pakka #${n['post']} · ${n['status']}",
                          ),
                          subtitle: Text(
                            "${n['category']} · ${n['count']} of 3 at issue · ${n['issued']}${n['until'] == null ? '' : ' · Original timeout end ${n['until']}'}",
                          ),
                          trailing: n['status'] == 'issued'
                              ? TextButton(
                                  onPressed: () => refresh('appeal', {
                                    'post': n['post'] as int,
                                  }),
                                  child: const Text('Appeal'),
                                )
                              : null,
                        ),
                      ),
                    for (final n in (snapshot?['appeals'] as List? ?? []))
                      Card(
                        child: Column(
                          children: [
                            Text(
                              "Private appeal #${n['post']} · ${n['category']}",
                            ),
                            Wrap(
                              children: [
                                for (final action in ['reverse', 'uphold'])
                                  TextButton(
                                    onPressed: () => refresh(action, {
                                      'post': n['post'] as int,
                                    }),
                                    child: Text(action),
                                  ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    if (channel == 'updates') ...[
                      for (final game in snapshot?['offline'] as List? ?? [])
                        Text('$game · schedule unavailable'),
                      Wrap(
                        spacing: 8,
                        children: [
                          for (final site in openSites)
                            ActionChip(
                              label: Text(site.name),
                              onPressed: () => openExternalUrl(
                                Uri.parse(
                                  site.key == 'openkart'
                                      ? '${site.url}/cups'
                                      : site.url,
                                ),
                              ),
                            ),
                        ],
                      ),

                      const SizedBox(height: 14),
                    ],
                    if (!reviewing && before == 0 && search.isEmpty) ...[
                      for (final ev in events)
                        if (!DateTime.parse(ev['start']).isAfter(now))
                          eventCard(ev, write),
                      if (upcoming.isNotEmpty)
                        ExpansionTile(
                          tilePadding: const EdgeInsets.symmetric(
                            horizontal: 8,
                          ),
                          leading: const Icon(Icons.calendar_month_outlined),
                          title: Text('Upcoming events (${upcoming.length})'),
                          children: [
                            for (final ev in upcoming) eventCard(ev, write),
                          ],
                        ),
                      if (channel == 'updates')
                        for (final item
                            in snapshot?['announcements'] as List? ?? [])
                          Card(
                            child: ListTile(
                              leading: const PakkaAvatar(size: 36),
                              title: Text("Pakka · ${item['title']}"),
                              subtitle: SelectableText(
                                "${item['body']}\n${item['key']} · revision ${item['revision']}",
                              ),
                            ),
                          ),
                      if (channel == 'updates') ...[
                        FutureBuilder<List<CatalogItem>>(
                          future: catalogue,
                          builder: (_, state) {
                            final games = {
                              for (final g in state.data ?? <CatalogItem>[])
                                if (g.isTitle &&
                                    g.verseUrl.startsWith(
                                      'https://verse.openpak.org/communities/',
                                    ))
                                  g.name: g.verseUrl,
                            };
                            if (games.isEmpty) return const SizedBox.shrink();
                            return ExpansionTile(
                              title: const Text('OpenVerse game communities'),
                              children: [
                                for (final g in games.entries)
                                  ListTile(
                                    title: Text(g.key),
                                    onTap: () =>
                                        openExternalUrl(Uri.parse(g.value)),
                                  ),
                              ],
                            );
                          },
                        ),
                        FutureBuilder<List<NewsArticle>>(
                          future: articles,
                          builder: (_, state) => Column(
                            children: [
                              for (final a in state.data ?? <NewsArticle>[])
                                Card(
                                  child: ListTile(
                                    title: Text(a.title),
                                    subtitle: Text(a.summary),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ],
                    if (posts.isEmpty &&
                        selected != null &&
                        (channel != 'updates' || events.isEmpty))
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          vertical: 32,
                          horizontal: 10,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(
                              selected['private'] == true
                                  ? Icons.lock_outline
                                  : Icons.chat_bubble_outline,
                              size: 32,
                              color: const Color(0xff70e5d3),
                            ),
                            const SizedBox(height: 12),
                            Text(
                              reviewing
                                  ? 'No reports to review'
                                  : search.isNotEmpty
                                  ? 'No matching messages'
                                  : 'Welcome to #$channel',
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 21,
                              ),
                            ),
                            if (!reviewing && search.isEmpty)
                              Text(
                                switch (channel) {
                                  'bugs' =>
                                    'Describe what happened and include your device and game version.',
                                  'help' => 'Ask a question in English.',
                                  'ayuda' => 'Pregúntanos en español.',
                                  'ajuda' =>
                                    'Faça a sua pergunta em português.',
                                  _ =>
                                    write
                                        ? 'Start the conversation.'
                                        : 'This channel is read-only.',
                                },
                                style: const TextStyle(
                                  fontSize: 15,
                                  color: Color(0xffadbed0),
                                ),
                              ),
                          ],
                        ),
                      ),
                    if (unavailable && retrySend)
                      TextButton(
                        onPressed: () => refresh(),
                        child: const Text('Check delivery access'),
                      ),
                    if (unavailable)
                      const Text(
                        'Community pilot unavailable. Pull down to retry.',
                      ),
                    for (final p in posts)
                      post(
                        p,
                        selected?['manage'] == true,
                        write,
                        selected?['react'] == true,
                      ),
                  ],
                ),
              ),
            ),
            if (write) ...[
              if (retrySend)
                TextButton(
                  onPressed: send,
                  child: const Text('Delivery unconfirmed · Retry send'),
                ),
              if (eventID != null)
                TextButton(
                  onPressed: () => setState(() {
                    eventID = null;
                    nonce = null;
                    capacity = 0;
                    draft.clear();
                    resetFile();
                  }),
                  child: const Text('Cancel event room'),
                ),
              if (reply != 0)
                TextButton(
                  onPressed: () => setState(() {
                    reply = 0;
                    nonce = null;
                  }),
                  child: Text('Cancel reply to #$reply'),
                ),

              if (filename != null)
                ListTile(
                  dense: true,
                  title: Text(filename!, overflow: TextOverflow.ellipsis),
                  trailing: IconButton(
                    tooltip: 'Remove attachment',
                    onPressed: () => setState(() {
                      resetFile();
                      nonce = null;
                      retrySend = false;
                    }),
                    icon: const Icon(Icons.close),
                  ),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(6, 6, 6, 12),
                child: Row(
                  children: [
                    if (capacity == 0)
                      IconButton(
                        tooltip: 'Attach file · PNG, JPEG, TXT or LOG · 1 MiB',
                        onPressed: attach,
                        icon: const Icon(Icons.attach_file),
                      ),
                    if (filename == null)
                      PopupMenuButton<int>(
                        tooltip: 'Room size',
                        icon: Icon(Icons.sports_esports_outlined),
                        onSelected: (n) => setState(() {
                          capacity = n;
                          if (n == 0) eventID = null;
                          nonce = null;
                        }),
                        itemBuilder: (_) => [
                          for (final n in [0, 2, 4, 8, 12])
                            PopupMenuItem(
                              value: n,
                              child: Text(n == 0 ? 'Message' : '$n players'),
                            ),
                        ],
                      ),
                    Expanded(
                      child: TextField(
                        controller: draft,
                        focusNode: composer,
                        onEditingComplete: () {},
                        onChanged: (_) {
                          nonce = null;
                          if (retrySend) setState(() => retrySend = false);
                        },
                        maxLength: 1000,
                        onSubmitted: (_) => send(),
                        decoration: InputDecoration(
                          counterText: '',
                          hintText: capacity == 0
                              ? 'Message #$channel'
                              : 'Room for $capacity',
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Send',
                      onPressed: send,
                      icon: const Icon(Icons.send),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
    if (!desktop) return page;
    return Row(
      children: [
        widget.sidebar!(
          channels,
          channel,
          (next) => refresh('list', {'channel': next}),
        ),
        const VerticalDivider(width: 1),
        Expanded(child: widget.contentPane?.call(page) ?? page),
      ],
    );
  }
}

class GameResults extends StatefulWidget {
  const GameResults({super.key, required this.api});
  final OpenPakApi api;
  @override
  State<GameResults> createState() => _GameResultsState();
}

class _GameResultsState extends State<GameResults> {
  List<Map<String, dynamic>> rows = [];
  String filter = '';
  bool busy = true, failed = false;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load([Map<String, dynamic>? row, bool? works]) async {
    setState(() {
      busy = true;
      failed = false;
    });
    try {
      final next = await widget.api.gameResults({
        if (row != null) ...{
          'game': row['game'] as int,
          'client': row['client'] as String,
          'os': row['os'] as String,
          'works': works!,
        },
      });
      if (!mounted) return;
      setState(() {
        rows = next;
        busy = false;
      });
      if (row != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              "Result saved for ${row['name']} · ${row['client']} / ${row['os']}",
            ),
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          busy = false;
          failed = true;
          rows = [];
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final visible = rows
        .where(
          (r) => "${r['name']} ${r['console']} ${r['client']} ${r['os']}"
              .toLowerCase()
              .contains(filter),
        )
        .toList();
    return Scaffold(
      appBar: AppBar(title: const Text('Online play results')),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              const Text(
                'Report your latest test. Voting again replaces your result for that setup. Player reports are separate from verification.',
              ),
              TextField(
                decoration: const InputDecoration(
                  labelText: 'Find game or device',
                ),
                onChanged: (v) =>
                    setState(() => filter = v.trim().toLowerCase()),
              ),
              if (busy) const LinearProgressIndicator(),
              if (failed)
                TextButton(
                  onPressed: () => load(),
                  child: const Text('Results unavailable · Retry'),
                ),
              if (!failed && !busy && visible.isEmpty)
                const Text('No matching games'),
              Expanded(
                child: ListView.builder(
                  itemCount: visible.length,
                  itemBuilder: (_, i) {
                    final r = visible[i];
                    return Card(
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "${r['name']} (${r['console']})",
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                            Text("${r['client']} / ${r['os']}"),
                            Text(
                              "${r['works']} worked · ${r['broken']} didn’t work",
                            ),
                            Wrap(
                              children: [
                                TextButton(
                                  onPressed: busy ? null : () => load(r, true),
                                  child: const Text('Worked'),
                                ),
                                TextButton(
                                  onPressed: busy ? null : () => load(r, false),
                                  child: const Text('Didn’t work'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
