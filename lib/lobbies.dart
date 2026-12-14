import 'dart:async';
import 'dart:math';
import 'package:flutter/material.dart';
import 'api.dart';
import 'player_avatar.dart';

const _games = {
  'mario-kart': 'Mario Kart',
  'splatoon': 'Splatoon',
  'minecraft': 'Minecraft',
  'openmaker': 'Super Mario Maker',
};

// Some server labels are abbreviated or missing from the voting catalogue.
String? lobbyCover(String title, List<CatalogItem> catalogue) {
  final name = title.toLowerCase().replaceAll('’', "'");
  final id = switch (name) {
    'astroneer' => '0100E63013E60000',
    "tmnt: shredder's revenge" => '0100FE701475A000',
    _ => null,
  };
  if (id != null) return '/titles/icon/$id';
  for (final game in catalogue) {
    if (game.isTitle &&
        game.name.toLowerCase().replaceAll('’', "'") == name &&
        game.artUrl.startsWith('/') &&
        !game.artUrl.startsWith('//')) {
      return game.artUrl;
    }
  }
  return null;
}

class Lobbies extends StatefulWidget {
  const Lobbies({super.key, required this.api, required this.catalogue});
  final OpenPakApi api;
  final Future<List<CatalogItem>> catalogue;
  @override
  State<Lobbies> createState() => _LobbiesState();
}

class _LobbiesState extends State<Lobbies> {
  late final Timer timer;
  List<Map>? servers;
  int unavailable = 0;
  bool groups = false;
  String filter = '';
  Iterable<Map> get games => (servers ?? <Map>[]).where(
    (g) => g['title'].toString().toLowerCase().contains(filter),
  );
  VoiceRoom? current;
  List<Map>? rows;
  List<String> writable = [];
  List<String> friends = [];
  bool busy = false, failed = false;
  @override
  void initState() {
    super.initState();
    reload();
    timer = Timer.periodic(const Duration(seconds: 20), (_) => reload());
  }

  @override
  void dispose() {
    timer.cancel();
    super.dispose();
  }

  Future<void> reload([Map<String, Object>? command]) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      if (command != null) {
        await widget.api.community(command);
      }
      final live = await widget.api.serverLobbies().then<List<Map>?>(
        (v) => v,
        onError: (_) => null,
      );
      if (!mounted) return;
      int count(Map g) => (g['rooms'] as List?)?.length ?? 0;
      unavailable = live?.where((g) => g['available'] != true).length ?? 0;
      servers =
          live == null || live.length == unavailable
                ? null
                : [
                    for (final g in live)
                      if (g['available'] == true)
                        {
                          ...g,
                          'rooms': (g['rooms'] as List? ?? [])
                              .whereType<Map>()
                              .where(
                                (room) =>
                                    (room['players'] as List?)?.isNotEmpty ==
                                    true,
                              )
                              .toList(),
                        },
                  ]
            ?..removeWhere((g) => count(g) == 0)
            ..sort((a, b) {
              final byRooms = count(b).compareTo(count(a));
              return byRooms != 0
                  ? byRooms
                  : a['title'].toString().compareTo(b['title'].toString());
            });
      final snapshot = await widget.api.community({'action': 'lobbies'});
      final game = await widget.api.voiceCurrent().catchError((_) => null);
      final peers = await widget.api.friends().catchError((_) => <Friend>[]);
      if (!mounted) return;
      current = game?.isGame == true ? game : null;
      rows = (snapshot['lobbies'] as List? ?? []).cast<Map>();
      friends = peers.map((p) => p.accountId).toList();
      writable = [
        for (final c in snapshot['channels'])
          if (c['write'] == true &&
              c['private'] != true &&
              _games.containsKey(c['name']))
            c['name'] as String,
      ];
      failed = false;
    } catch (_) {
      current = null;
      rows = null;
      failed = true;
      writable = [];
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
  }

  Future<void> create() async {
    var room = writable.first, description = '';
    var size = 4;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, update) => AlertDialog(
          title: const Text('Host a public lobby'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButton<String>(
                  isExpanded: true,
                  value: room,
                  items: [
                    for (final k in writable)
                      DropdownMenuItem(value: k, child: Text(_games[k]!)),
                  ],
                  onChanged: (v) => update(() => room = v!),
                ),
                TextField(
                  decoration: const InputDecoration(labelText: 'Game and mode'),
                  maxLength: 100,
                  onChanged: (v) => update(() => description = v.trim()),
                ),
                DropdownButton<int>(
                  isExpanded: true,
                  value: size,
                  items: [
                    for (final n in [2, 4, 8, 12])
                      DropdownMenuItem(value: n, child: Text('$n players')),
                  ],
                  onChanged: (v) => update(() => size = v!),
                ),
                Text(
                  'Posts to #$room for up to two hours. Members are visible in Lobbies. Leave private codes out.',
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: description.isEmpty
                  ? null
                  : () => Navigator.pop(ctx, true),
              child: const Text('Host lobby'),
            ),
          ],
        ),
      ),
    );
    if (ok == true && mounted) {
      final rng = Random.secure();
      await reload({
        'action': 'send',
        'channel': room,
        'body': description,
        'capacity': size,
        'nonce': List.generate(
          16,
          (_) => rng.nextInt(256).toRadixString(16).padLeft(2, '0'),
        ).join(),
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = rows ?? [];
    return Scaffold(
      appBar: AppBar(
        title: const Text('Lobbies'),
        actions: [
          if (groups && writable.isNotEmpty)
            IconButton(
              tooltip: 'Host lobby',
              onPressed: busy ? null : create,
              icon: const Icon(Icons.add_circle_outline),
            ),
          IconButton(
            tooltip: 'Refresh lobbies',
            onPressed: busy ? null : () => reload(),
            icon: const Icon(Icons.refresh),
          ),
          const SizedBox(width: 14),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Wrap(
            spacing: 8,
            children: [
              ChoiceChip(
                label: const Text('Game servers'),
                selected: !groups,
                onSelected: (_) => setState(() => groups = false),
              ),
              ChoiceChip(
                label: const Text('Community groups'),
                selected: groups,
                onSelected: (_) => setState(() => groups = true),
              ),
            ],
          ),
          const SizedBox(height: 10),
          if (busy) const LinearProgressIndicator(),
          if (!groups) ...[
            if (!busy && servers == null)
              const Text('Game servers unavailable. Refresh to retry.'),
            if (servers?.isEmpty == true)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 48),
                child: Column(
                  children: [
                    Icon(
                      Icons.sports_esports_outlined,
                      size: 40,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'No active public lobbies',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      unavailable == 0
                          ? 'Checking again every 20 seconds.'
                          : 'Some servers are unavailable. Checking again every 20 seconds.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
            if (servers?.isNotEmpty == true) ...[
              TextFormField(
                initialValue: filter,
                onChanged: (value) =>
                    setState(() => filter = value.trim().toLowerCase()),
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  hintText: 'Search active games',
                ),
              ),
              if (games.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Text('No matching games.'),
                ),
              for (final server in games) serverGroup(server),
            ],

            if (current case final game?)
              Card(
                child: ExpansionTile(
                  key: PageStorageKey(('current', game.title)),
                  initiallyExpanded: true,
                  leading: const Icon(
                    Icons.sports_esports_outlined,
                    color: Color(0xff70e5d3),
                  ),
                  title: Text(game.title.isEmpty ? 'Current game' : game.title),
                  subtitle: Text(
                    'Your live game room · ${game.members.length}/${game.maxMembers}',
                  ),
                  children: [
                    for (final player in game.members)
                      ListTile(
                        leading: PlayerAvatar(
                          api: widget.api,
                          name: '',
                          peer: player.accountId,
                          avatarUrl: player.avatarUrl == null
                              ? null
                              : widget.api.absolute(player.avatarUrl!),
                        ),
                        title: Text(
                          "Player ${player.accountId.split('-').first}",
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (friends.contains(player.accountId))
                              const Icon(
                                Icons.star,
                                color: Colors.lightBlue,
                                size: 16,
                              ),
                            if (player.inVoice)
                              const Icon(Icons.headset_outlined, size: 16),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
          ] else ...[
            const Text(
              'Public Community groups · Join the match separately in your game.',
            ),
            if (failed)
              const Text('Could not confirm lobby status. Refresh to check.'),
            if (rows != null && list.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 42),
                child: Column(
                  children: [
                    const Icon(Icons.groups_outlined, size: 40),
                    const SizedBox(height: 12),
                    const Text('No active public lobbies'),
                    if (writable.isNotEmpty)
                      TextButton(
                        onPressed: busy ? null : create,
                        child: const Text('Host a lobby'),
                      ),
                  ],
                ),
              ),
            for (final channel
                in list.map((r) => r['channel'] as String).toSet())
              group(
                channel,
                list.where((r) => r['channel'] == channel).toList(),
              ),
          ],
        ],
      ),
    );
  }

  Widget serverGroup(Map game) {
    final rooms = (game['rooms'] as List? ?? []).cast<Map>();

    final title = game['title'] as String;
    final peers = rooms
        .expand((r) => r['players'] as List)
        .where((p) => p != 'self' && p != '')
        .toSet();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: FutureBuilder<List<CatalogItem>>(
            future: widget.catalogue,
            builder: (_, state) {
              final cover = lobbyCover(title, state.data ?? const []);
              const fallback = Icon(Icons.sports_esports_outlined, size: 34);
              return cover == null
                  ? fallback
                  : ClipRRect(
                      borderRadius: BorderRadius.circular(10),
                      child: Image.network(
                        widget.api.absolute(cover),
                        width: 46,
                        height: 46,
                        fit: BoxFit.cover,
                        errorBuilder: (_, _, _) => fallback,
                      ),
                    );
            },
          ),
          title: Text(
            title,
            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 17),
          ),
          subtitle: Wrap(
            spacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Icon(Icons.circle, size: 9, color: const Color(0xff65e39f)),

              Text(
                "${rooms.length} ${rooms.length == 1 ? 'lobby' : 'lobbies'}",
              ),
              if (peers.isNotEmpty)
                Text(
                  "${peers.length} ${peers.length == 1 ? 'friend' : 'friends'}",
                  style: const TextStyle(color: Colors.lightBlueAccent),
                ),
            ],
          ),
        ),
        for (final (i, room) in rooms.indexed)
          Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: ExpansionTile(
              title: Row(
                children: [
                  Expanded(child: Text('Lobby ${i + 1}')),
                  const Icon(Icons.group_outlined, size: 18),
                  Text(" ${room['players'].length}/${room['capacity']}"),
                ],
              ),
              subtitle: Text(
                room['players'].length >= room['capacity']
                    ? 'Public matchmaking · Full'
                    : 'Public matchmaking · Open',
              ),
              childrenPadding: const EdgeInsets.all(14),
              children: [
                LayoutBuilder(
                  builder: (_, box) => Wrap(
                    runSpacing: 10,
                    children: [
                      for (final (index, peer)
                          in (room['players'] as List).indexed)
                        SizedBox(
                          width: box.maxWidth / (box.maxWidth > 370 ? 2 : 1),
                          child: Row(
                            children: [
                              if (peer == '')
                                const CircleAvatar(
                                  radius: 18,
                                  child: Icon(Icons.person_outline, size: 18),
                                )
                              else
                                PlayerAvatar(
                                  api: widget.api,
                                  name: '',
                                  self: peer == 'self',
                                  peer: peer == 'self' ? null : peer,
                                  avatarUrl: peer == 'self'
                                      ? null
                                      : widget.api.absolute(
                                          '/media/avatars/$peer/256',
                                        ),
                                ),
                              const SizedBox(width: 8),
                              Flexible(
                                child: Text(
                                  peer == 'self'
                                      ? 'You'
                                      : peer == ''
                                      ? 'Player ${index + 1}'
                                      : 'Friend ${index + 1}',
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              if (peer != '' && peer != 'self')
                                const Icon(
                                  Icons.star,
                                  size: 16,
                                  color: Colors.lightBlueAccent,
                                ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        const Divider(),
      ],
    );
  }

  Widget group(String channel, List<Map> rooms) {
    final title = _games[channel] ?? '#$channel';
    final peers = rooms
        .expand((r) => r['members'] as List)
        .where((p) => friends.contains(p))
        .toSet();
    return Column(
      children: [
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: FutureBuilder<List<CatalogItem>>(
            future: widget.catalogue,
            builder: (_, state) {
              final g = state.data
                  ?.where(
                    (g) =>
                        g.isTitle &&
                        g.name.startsWith(title) &&
                        g.artUrl.startsWith('/') &&
                        rooms.any(
                          (r) => (r['body'] as String).toLowerCase().contains(
                            g.name.toLowerCase(),
                          ),
                        ),
                  )
                  .firstOrNull;
              const icon = Icon(Icons.sports_esports_outlined, size: 34);
              return g == null
                  ? icon
                  : ClipRRect(
                      borderRadius: BorderRadius.circular(10),
                      child: Image.network(
                        widget.api.absolute(g.artUrl),
                        width: 46,
                        height: 46,
                        fit: BoxFit.cover,
                        errorBuilder: (_, _, _) => icon,
                      ),
                    );
            },
          ),
          title: Text(
            title,
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 17),
          ),
          subtitle: Text(
            "${rooms.length} ${rooms.length == 1 ? 'lobby' : 'lobbies'} · ${peers.length} ${peers.length == 1 ? 'friend' : 'friends'}",
          ),
        ),
        for (final r in rooms)
          Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: ExpansionTile(
              key: PageStorageKey(r['id']),
              initiallyExpanded: r['joined'] == true,
              title: Row(
                children: [
                  Expanded(
                    child: Text(
                      r['body'],
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  const Icon(Icons.group_outlined, size: 17),
                  Text(" ${r['count']}/${r['capacity']}"),
                ],
              ),
              subtitle: Text(
                "${r['count'] == r['capacity'] ? 'Full' : 'Open'} · Until ${TimeOfDay.fromDateTime(DateTime.parse(r['expires']).toLocal()).format(context)}",
              ),
              childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 10),
              children: [
                const Divider(),
                LayoutBuilder(
                  builder: (_, box) => Wrap(
                    runSpacing: 10,
                    children: [
                      for (final peer in r['members'])
                        SizedBox(
                          width: box.maxWidth / (box.maxWidth > 370 ? 2 : 1),
                          child: Row(
                            children: [
                              PlayerAvatar(
                                api: widget.api,
                                name: '',
                                peer: peer,
                                self: peer == r['host'] && r['own'] == true,
                                avatarUrl: widget.api.absolute(
                                  '/media/avatars/$peer/256',
                                ),
                              ),
                              const SizedBox(width: 8),
                              Flexible(
                                child: Text(
                                  peer == r['host'] && r['own'] == true
                                      ? 'You'
                                      : "Player ${peer.toString().split('-').first}",
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              if (peer == r['host'])
                                const Padding(
                                  padding: EdgeInsets.only(left: 4),
                                  child: Text(
                                    'Host',
                                    style: TextStyle(fontSize: 11),
                                  ),
                                ),
                              if (friends.contains(peer))
                                const Icon(
                                  Icons.star,
                                  size: 16,
                                  color: Colors.lightBlue,
                                ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
                if (r['joined'] == true ||
                    r['count'] < r['capacity'] && writable.contains(channel))
                  TextButton(
                    onPressed: busy
                        ? null
                        : () => reload({
                            'action': r['joined'] == true ? 'leave' : 'join',
                            'channel': channel,
                            'post': r['id'],
                          }),
                    child: Text(
                      r['own'] == true
                          ? 'Close lobby'
                          : r['joined'] == true
                          ? 'Leave lobby'
                          : 'Join lobby',
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}
