import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';

import 'api.dart';
import 'open_sites.dart';
import 'open_url.dart';
import 'pakka_page.dart';
import 'support_page.dart';

class CommunityPage extends StatefulWidget {
  const CommunityPage({
    super.key,
    required this.api,
    this.sidebar,
    this.commands,
    this.onUnread,
  });
  final Widget Function(
    List<Map> channels,
    String current,
    ValueChanged<String> select,
  )?
  sidebar;
  final Stream<String>? commands;
  final ValueChanged<int>? onUnread;
  final OpenPakApi api;

  @override
  State<CommunityPage> createState() => _CommunityPageState();
}

class _CommunityPageState extends State<CommunityPage> {
  final draft = TextEditingController();
  late final Timer timer;
  StreamSubscription<String>? commands;
  late final Future<List<CatalogItem>> catalogue;
  final target = TextEditingController();
  final role = TextEditingController();
  late final Future<List<NewsArticle>> articles;
  Map<String, dynamic>? snapshot;
  bool reviewing = false, retrySend = false;
  bool busy = false, assistant = false, unavailable = false;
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
    widget.api
        .pakkaState()
        .then((state) {
          if (mounted) setState(() => assistant = state.visible);
        })
        .catchError((Object _) {});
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
    if (busy) return;
    busy = true;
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
      busy = false;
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

  void send() {
    if (draft.text.trim().isEmpty) return;
    final random = Random.secure();
    nonce ??= List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
    refresh('send', {
      'body': draft.text,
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
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              "${due ? 'Reminder · ' : ''}${e['game']} · ${e['title']}",
              style: Theme.of(context).textTheme.titleMedium,
            ),
            Text(
              "${live
                  ? 'Live'
                  : now.isBefore(start)
                  ? 'Upcoming'
                  : 'Ended'} · $start – $end",
            ),
            if (e['detail'] != null) Text(e['detail']),
            if (now.isBefore(end) && e['code'] != null)
              SelectableText(e['code']),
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
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Player ${author.substring(0, min(8, author.length))} · #$id',
              style: Theme.of(context).textTheme.labelLarge,
            ),
            if (p['pinned'] == true) const Text('Pinned'),
            if (mod && p['review'] != null) Text("Pakka · ${p['review']}"),
            if (p['reply'] != null) Text('Reply to #${p['reply']}'),
            SelectableText(p['body'] as String),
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
            Expanded(
              child: RefreshIndicator(
                onRefresh: () => refresh(),
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: [
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const PakkaAvatar(size: 48),
                      title: const Text('Pakka · Official'),
                      subtitle: const Text('Updates and community support'),
                      trailing: assistant
                          ? TextButton(
                              onPressed: () => Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => PakkaPage(api: widget.api),
                                ),
                              ),
                              child: const Text('Ask Pakka'),
                            )
                          : null,
                    ),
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
                                      (isMember ? 'target' : 'channel'): target
                                          .text
                                          .trim(),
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
                          if (inspection.isNotEmpty) SelectableText(inspection),
                        ],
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
                    for (final ev in snapshot?['events'] as List? ?? [])
                      eventCard(ev, write),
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
                    if (unavailable && retrySend)
                      TextButton(
                        onPressed: () => refresh(),
                        child: const Text('Check delivery access'),
                      ),
                    if (unavailable)
                      const Text(
                        'Community pilot unavailable. Pull down to retry.',
                      ),
                    if (selected != null) ...[
                      const Text(
                        'Pakka screens community posts for staff review.',
                      ),
                      Wrap(
                        children: [
                          TextButton(
                            onPressed: () => refresh(
                              selected['muted'] == true ? 'unmute' : 'mute',
                            ),
                            child: Text(
                              selected['muted'] == true ? 'Unmute' : 'Mute',
                            ),
                          ),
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
                          if (!reviewing && selected['history'] != false)
                            TextButton(
                              onPressed: findPosts,
                              child: const Text('Search'),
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
                                    child: Text(n == 0 ? 'Off' : '$n seconds'),
                                  ),
                              ],
                              child: Text(
                                "Slow mode · ${selected['slow'] ?? 0}s",
                              ),
                            ),
                          if (selected['manage'] == true)
                            Text("${selected['pending'] ?? 0} awaiting Pakka"),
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
              Row(
                children: [
                  PopupMenuButton<int>(
                    tooltip: 'Room size',
                    icon: Icon(
                      capacity == 0 ? Icons.add : Icons.sports_esports,
                    ),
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
                      onChanged: (_) {
                        nonce = null;
                        if (retrySend) setState(() => retrySend = false);
                      },
                      maxLength: 1000,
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
        Expanded(child: page),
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
