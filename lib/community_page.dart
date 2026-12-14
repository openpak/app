import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';

import 'api.dart';
import 'open_sites.dart';
import 'open_url.dart';
import 'pakka_page.dart';
import 'support_page.dart';

class CommunityPage extends StatefulWidget {
  const CommunityPage({super.key, required this.api});
  final OpenPakApi api;

  @override
  State<CommunityPage> createState() => _CommunityPageState();
}

class _CommunityPageState extends State<CommunityPage> {
  final draft = TextEditingController();
  late final Timer timer;
  late final Future<List<CatalogItem>> catalogue;
  final target = TextEditingController();
  final role = TextEditingController();
  late final Future<List<NewsArticle>> articles;
  Map<String, dynamic>? snapshot;
  bool reviewing = false;
  bool busy = false, assistant = false, unavailable = false;
  String channel = 'updates';
  String? nonce;
  int capacity = 0, reply = 0;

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
    timer.cancel();
    draft.dispose();
    target.dispose();
    role.dispose();
    super.dispose();
  }

  Future<void> refresh([
    String action = 'list',
    Map<String, Object> args = const {},
  ]) async {
    if (busy) return;
    busy = true;
    if (reviewing && action == 'list' && args.isEmpty) action = 'queue';
    final text = draft.text;
    try {
      final result = await widget.api.community({
        'action': action,
        'channel': channel,
        ...args,
      });
      if (!mounted) return;
      setState(() {
        if (channel != result['channel'] ||
            (action == 'send' && draft.text == text)) {
          draft.clear();
          nonce = null;
          capacity = reply = 0;
        }
        channel = result['channel'] as String;
        reviewing = action == 'queue';
        snapshot = result;
        unavailable = false;
      });
      if (action == 'report' && mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Report submitted')));
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        reviewing = false;
        snapshot = null;
        unavailable = true;
        if (channel != 'updates') draft.clear();
        channel = 'updates';
        nonce = null;
        capacity = reply = 0;
      });
    } finally {
      busy = false;
    }
  }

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
    });
  }

  Widget post(Map p, bool mod, bool writable) {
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
            if (size > 0) Text('${p['players'] ?? 0}/$size players · 2h room'),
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
                if (writable)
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
    return Scaffold(
      appBar: AppBar(
        title: const Text('Community'),
        actions: [
          IconButton(
            tooltip: 'Help & tickets',
            icon: const Icon(Icons.support_agent),
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => SupportPage(api: widget.api)),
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
                    if (channels.isNotEmpty)
                      DropdownButton<String>(
                        isExpanded: true,
                        value: channel,
                        items: [
                          for (final c in channels)
                            DropdownMenuItem(
                              value: c['name'] as String,
                              child: Text(
                                "${c['private'] == true ? 'Private · ' : '# '}${c['name']}${c['unread'] == true && c['muted'] != true ? ' •' : ''}",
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
                    if (channel == 'updates') ...[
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
                          if (roles.contains('admin') ||
                              roles.contains('moderator'))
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
                        roles.contains('admin') || roles.contains('moderator'),
                        write,
                      ),
                  ],
                ),
              ),
            ),
            if (write) ...[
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
                      onChanged: (_) => nonce = null,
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
