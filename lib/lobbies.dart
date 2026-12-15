import 'dart:async';
import 'dart:math';
import 'package:flutter/material.dart';
import 'theme.dart';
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

// The sidebar retains a count and timestamps only. The room roster belongs
// to the open page and is never used as a fallback for an empty response.
class LobbyPulse extends ValueNotifier<int> {
  LobbyPulse() : super(0);
  DateTime? lastOccupied, checked;
  int responding = 0, total = 0;
  Future<List<Map>?>? pending;
  Future<List<Map>?> check(OpenPakApi api) =>
      pending ??= fetch(api).whenComplete(() => pending = null);

  Future<List<Map>?> fetch(OpenPakApi api) async {
    final session = api.drafts;
    try {
      final live = await api.serverLobbies().timeout(
        const Duration(seconds: 12),
      );
      if (session != api.drafts) return null;
      final available = live.where((g) => g['available'] == true).toList();
      final games = <Map>[];
      var occupied = 0;
      for (final g in available) {
        final rooms = (g['rooms'] as List? ?? [])
            .whereType<Map>()
            .where(
              (r) => r['players'] is List && (r['players'] as List).isNotEmpty,
            )
            .toList();
        if (rooms.isEmpty) continue;
        occupied += rooms.length;
        games.add({...g, 'rooms': rooms});
      }
      games.sort((a, b) {
        final order = (b['rooms'] as List).length.compareTo(
          (a['rooms'] as List).length,
        );
        return order != 0
            ? order
            : a['title'].toString().compareTo(b['title'].toString());
      });
      total = live.length;
      responding = available.length;
      checked = DateTime.now();
      if (occupied > 0) lastOccupied = checked;
      value = occupied;
      return responding == 0 ? null : games;
    } catch (_) {
      value = 0;
      responding = 0;
      return null;
    }
  }
}

class Lobbies extends StatefulWidget {
  const Lobbies({
    super.key,
    required this.api,
    required this.catalogue,
    this.pulse,
  });
  final LobbyPulse? pulse;
  final OpenPakApi api;
  final Future<List<CatalogItem>> catalogue;
  @override
  State<Lobbies> createState() => _LobbiesState();
}

class _LobbiesState extends State<Lobbies> {
  late final Timer timer;
  List<Map>? servers;
  late final pulse = widget.pulse ?? LobbyPulse();
  int get unavailable => pulse.total - pulse.responding;
  String clock(DateTime time) => [
    time.hour,
    time.minute,
    time.second,
  ].map((n) => n.toString().padLeft(2, '0')).join(':');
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
    timer = Timer.periodic(const Duration(seconds: 5), (tick) {
      if (!TickerMode.valuesOf(context).enabled ||
          ModalRoute.of(context)?.isCurrent == false) {
        return;
      }
      if (tick.tick % 4 == 0) {
        reload();
      } else if (!groups) {
        refreshServers();
      }
    });
  }

  @override
  void dispose() {
    timer.cancel();
    super.dispose();
  }

  Future<void>? pendingServers;
  Future<void> refreshServers() => pendingServers ??= fetchServers()
      .whenComplete(() => pendingServers = null);

  Future<void> fetchServers() async {
    final live = await pulse.check(widget.api);
    if (!mounted) return;
    servers = live;
    if (servers?.isEmpty == true) filter = '';
    final present = (servers ?? <Map>[])
        .expand((g) => g['rooms'] as List)
        .expand((r) => r['players'] as List)
        .toSet();
    handles.removeWhere((peer, _) => !present.contains(peer));
    setState(() {});
  }

  Future<void> reload([Map<String, Object>? command]) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      if (command != null) {
        await widget.api.community(command);
      }
      await refreshServers();
      if (!mounted) return;
      final snapshot = await widget.api
          .community({'action': 'lobbies'})
          .timeout(const Duration(seconds: 10));
      final game = await widget.api
          .voiceCurrent()
          .timeout(const Duration(seconds: 8))
          .catchError((_) => null);
      final peers = await widget.api
          .friends()
          .timeout(const Duration(seconds: 8))
          .catchError((_) => <Friend>[]);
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
        flexibleSpace: const SectionSurface(),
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
            onPressed: groups
                ? (busy ? null : () => reload())
                : () => refreshServers(),
            icon: const Icon(Icons.refresh),
          ),
          const SizedBox(width: 14),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          directoryBar(),
          const SizedBox(height: 16),
          if (busy && (groups || servers == null))
            const LinearProgressIndicator(),
          if (!groups) ...[
            if (!busy && servers == null)
              const Text('Game servers unavailable. Refresh to retry.'),
            if (servers != null && pulse.checked != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Icon(
                      Icons.circle,
                      size: 8,
                      color: unavailable == 0
                          ? const Color(0xff70e5d3)
                          : Colors.orangeAccent,
                    ),
                    Text(
                      '${pulse.value} active ${pulse.value == 1 ? "room" : "rooms"}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w600,
                        fontSize: 12,
                      ),
                    ),
                    Text(
                      '${pulse.responding}/${pulse.total} servers · Checked ${clock(pulse.checked!)}',
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
            if (servers?.isEmpty == true && current == null)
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
                      'No active lobbies',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (pulse.lastOccupied case final last?)
                      Text(
                        'Last occupied room seen at ${clock(last)}',
                        textAlign: TextAlign.center,
                      ),
                    const SizedBox(height: 6),
                    Text(
                      unavailable == 0
                          ? 'Players can be in a game without joining a room. Checking every 5 seconds.'
                          : 'Some servers are unavailable. Checking again every 5 seconds.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
            if (servers?.isNotEmpty == true) ...[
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
                    const Text('No active Community groups'),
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

  Widget directoryBar() {
    Widget tab(bool group, String label, IconData icon) => SectionTab(
      label: label,
      icon: icon,
      selected: groups == group,
      onTap: () {
        setState(() => groups = group);
        if (!group) refreshServers();
      },
    );
    final tabs = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Flexible(child: tab(false, 'Game servers', Icons.dns_outlined)),
        const SizedBox(width: 10),
        Flexible(child: tab(true, 'Community groups', Icons.groups_outlined)),
      ],
    );
    final search = TextFormField(
      initialValue: filter,
      onChanged: (value) => setState(() => filter = value.trim().toLowerCase()),
      decoration: const InputDecoration(
        isDense: true,
        prefixIcon: Icon(Icons.search, size: 18),
        hintText: 'Search active games',
        contentPadding: EdgeInsets.symmetric(vertical: 10),
      ),
    );
    final show = !groups && servers?.isNotEmpty == true;
    return SectionToolbar(tabs: tabs, search: show ? search : null);
  }

  late final Future<Account> ownAccount = widget.api.me();
  final handles = <String, Future<String>>{};
  Widget player(String peer, int index) {
    final friend = peer.isNotEmpty && peer != 'self';
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (peer.isEmpty)
          const CircleAvatar(
            radius: 17,
            child: Icon(Icons.person_outline, size: 18),
          )
        else if (friend)
          PlayerAvatar(
            api: widget.api,
            name: 'Friend',
            peer: peer,
            avatarUrl: widget.api.absolute('/media/avatars/$peer/256'),
          )
        else
          FutureBuilder<Account>(
            future: ownAccount,
            builder: (_, state) {
              final url = state.data?.avatarUrl;
              return PlayerAvatar(
                api: widget.api,
                name: 'You',
                self: true,
                avatarUrl: url != null && url.startsWith('/media/avatars/')
                    ? widget.api.absolute(url)
                    : null,
              );
            },
          ),
        const SizedBox(width: 9),
        Flexible(
          child: friend
              ? FutureBuilder<String>(
                  future: handles.putIfAbsent(peer, () async {
                    final data = await widget.api.friendProfile(peer);
                    return (data['handle'] as String? ?? '').replaceFirst(
                      RegExp('^@'),
                      '',
                    );
                  }),
                  builder: (_, state) => Text(
                    state.data?.isNotEmpty == true
                        ? '@${state.data}'
                        : 'Friend',
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                )
              : Text(
                  peer == 'self' ? 'You' : 'Player ${index + 1}',
                  overflow: TextOverflow.ellipsis,
                ),
        ),
        if (friend)
          const Padding(
            padding: EdgeInsets.only(left: 5),
            child: Tooltip(
              message: 'Friend',
              child: Icon(
                Icons.star_rounded,
                size: 17,
                color: Colors.lightBlueAccent,
              ),
            ),
          ),
      ],
    );
  }

  Widget gameArt(String title) => ClipRRect(
    borderRadius: BorderRadius.circular(10),
    child: SizedBox.square(
      dimension: 54,
      child: FutureBuilder<List<CatalogItem>>(
        future: widget.catalogue,
        builder: (_, state) {
          final cover = lobbyCover(title, state.data ?? const []);
          const fallback = ColoredBox(
            color: Color(0x171bcbb9),
            child: Icon(Icons.sports_esports_outlined, size: 28),
          );
          return cover == null
              ? fallback
              : Image.network(
                  widget.api.absolute(cover),
                  fit: BoxFit.cover,
                  errorBuilder: (_, _, _) => fallback,
                );
        },
      ),
    ),
  );

  Widget serverGroup(Map game) {
    final rooms = (game['rooms'] as List).cast<Map>();
    final title = game['title'] as String;
    final colors = Theme.of(context).colorScheme;
    final single = rooms.length == 1;
    final line = colors.outlineVariant.withValues(alpha: .55);
    return Container(
      key: ValueKey(title),
      margin: const EdgeInsets.only(bottom: 12),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        gradient: sectionGradient(context),
        border: Border.all(color: line),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Material(
        color: Colors.transparent,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (!single)
              Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    gameArt(title),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 16,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${rooms.length} lobbies',
                            style: TextStyle(
                              color: colors.onSurfaceVariant,
                              fontSize: 13,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            for (final (i, room) in rooms.indexed) ...[
              if (!single)
                Divider(height: 1, color: line, indent: 14, endIndent: 14),
              lobbyTile(title, i, room, single),
            ],
          ],
        ),
      ),
    );
  }

  Widget occupancy(int count, int capacity) {
    final scheme = Theme.of(context).colorScheme;
    final accent = scheme.primary;
    final track = scheme.onSurface.withValues(alpha: .15);
    return Semantics(
      label: '$count of $capacity players',
      excludeSemantics: true,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.people_alt_outlined, color: accent, size: 18),
              const SizedBox(width: 6),
              Text(
                '$count / $capacity',
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
          const SizedBox(height: 7),
          if (capacity > 0 && capacity <= 16)
            Row(
              children: [
                for (var i = 0; i < capacity; i++) ...[
                  if (i > 0) const SizedBox(width: 3),
                  Expanded(
                    child: Container(
                      height: 5,
                      decoration: BoxDecoration(
                        color: i < count ? accent : track,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                ],
              ],
            )
          else if (capacity > 0)
            LinearProgressIndicator(
              value: count / capacity,
              minHeight: 5,
              backgroundColor: track,
              color: accent,
            ),
        ],
      ),
    );
  }

  Widget lobbyTile(String title, int index, Map room, bool single) {
    final members = (room['players'] as List).cast<String>();
    final capacity = room['capacity'] as int;
    final private = room['private'] == true;
    final friendsHere = private
        ? 0
        : members.where((id) => id.isNotEmpty && id != 'self').toSet().length;
    final scheme = Theme.of(context).colorScheme;
    final tint = private ? const Color(0xffffc477) : scheme.primary;
    final badge = DecoratedBox(
      decoration: BoxDecoration(
        color: tint.withValues(alpha: .1),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              private ? Icons.lock_outline_rounded : Icons.public_rounded,
              size: 14,
              color: tint,
            ),
            const SizedBox(width: 5),
            Text(
              private ? 'Restricted' : 'Public',
              style: TextStyle(
                color: tint,
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
    final summary = LayoutBuilder(
      builder: (_, box) {
        final compact =
            box.maxWidth < 380 ||
            MediaQuery.textScalerOf(context).scale(14) > 19;
        final meter = occupancy(members.length, capacity);
        return Row(
          children: [
            if (single) ...[gameArt(title), const SizedBox(width: 14)],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    single ? title : 'Lobby ${index + 1}',
                    style: TextStyle(
                      fontSize: single ? 16 : 14,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 10,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      if (private)
                        Tooltip(
                          message:
                              'Player identities and join codes are hidden.',
                          child: badge,
                        )
                      else
                        badge,
                      if (!private && capacity == members.length)
                        const Text('Full'),
                      if (friendsHere > 0)
                        Text(
                          "$friendsHere ${friendsHere == 1 ? 'friend' : 'friends'}",
                          style: const TextStyle(color: Colors.lightBlueAccent),
                        ),
                    ],
                  ),
                  if (compact) ...[const SizedBox(height: 8), meter],
                ],
              ),
            ),
            if (!compact) ...[
              const SizedBox(width: 14),
              SizedBox(width: 124, child: meter),
            ],
          ],
        );
      },
    );
    if (private) {
      return Padding(padding: const EdgeInsets.all(14), child: summary);
    }
    return ExpansionTile(
      key: PageStorageKey((title, index, single)),
      initiallyExpanded: single,
      shape: const Border(),
      collapsedShape: const Border(),
      backgroundColor: Colors.transparent,
      collapsedBackgroundColor: Colors.transparent,
      tilePadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
      expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
      title: summary,
      children: [
        LayoutBuilder(
          builder: (_, box) {
            final columns = box.maxWidth >= 460 ? 2 : 1;
            return Wrap(
              spacing: 10,
              runSpacing: 8,
              children: [
                for (final (i, peer) in members.indexed)
                  Container(
                    width: (box.maxWidth - 10 * (columns - 1)) / columns,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: scheme.surface.withValues(alpha: .6),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: player(peer, i),
                  ),
              ],
            );
          },
        ),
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
