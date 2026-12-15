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
      final activePeers = rows!.expand((r) => r['members'] as List).toSet();
      profiles.removeWhere((peer, _) => !activePeers.contains(peer));
      friends = peers.map((p) => p.accountId).toList();
      writable = [
        for (final c in snapshot['channels'])
          if (c['private'] != true &&
              (c['category'] == 'platforms'
                  ? c['group_write'] == true
                  : c['write'] == true && _games.containsKey(c['name'])))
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

  String platform(String console) => console.toLowerCase().replaceAll(' ', '-');
  Widget art(CatalogItem? game) {
    final path = game?.artUrl ?? '';
    final icon = ColoredBox(
      color: Theme.of(context).colorScheme.surfaceContainerHighest,
      child: const Icon(Icons.sports_esports_outlined, size: 22),
    );
    return ClipRRect(
      borderRadius: BorderRadius.circular(9),
      child: SizedBox.square(
        dimension: 40,
        child: path.startsWith('/') && !path.startsWith('//')
            ? Image.network(
                widget.api.absolute(path),
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => icon,
              )
            : icon,
      ),
    );
  }

  Future<void> create() async {
    var titles = await widget.catalogue;
    if (titles.isEmpty && mounted) {
      titles = await widget.api.requests().catchError((_) => <CatalogItem>[]);
    }
    if (!mounted) return;
    final all = titles.where((g) => g.isTitle && g.console.isNotEmpty).toList()
      ..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
    final consoles = all.map((g) => g.console).toSet().toList()..sort();
    if (all.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Game catalogue unavailable. Try again.')),
      );
      return;
    }
    String query = '', description = '';
    String? console;
    CatalogItem? game;
    var size = 4;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, update) {
          final selected = game;
          final visible = all
              .where(
                (g) =>
                    (console == null || g.console == console) &&
                    '${g.name} ${g.console}'.toLowerCase().contains(query),
              )
              .toList();
          final allowed =
              selected != null && writable.contains(platform(selected.console));
          return Dialog(
            insetPadding: const EdgeInsets.symmetric(
              horizontal: 14,
              vertical: 20,
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480, maxHeight: 530),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        if (selected != null)
                          IconButton(
                            tooltip: 'Change game',
                            onPressed: () => update(() {
                              game = null;
                              query = '';
                            }),
                            icon: const Icon(Icons.arrow_back),
                          ),
                        Expanded(
                          child: Text(
                            selected == null ? 'Choose a game' : 'Host a lobby',
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 17,
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Cancel',
                          onPressed: () => Navigator.pop(ctx),
                          icon: const Icon(Icons.close),
                        ),
                      ],
                    ),
                    if (selected == null) ...[
                      Flexible(
                        child: CustomScrollView(
                          slivers: [
                            SliverToBoxAdapter(
                              child: Column(
                                children: [
                                  DropdownButtonFormField<String>(
                                    initialValue: console ?? '',
                                    isExpanded: true,
                                    decoration: const InputDecoration(
                                      prefixIcon: Icon(Icons.devices_outlined),
                                      labelText: 'Console',
                                    ),
                                    items: [
                                      const DropdownMenuItem(
                                        value: '',
                                        child: Text('All consoles'),
                                      ),
                                      for (final c in consoles)
                                        DropdownMenuItem(
                                          value: c,
                                          child: Text(c),
                                        ),
                                    ],
                                    onChanged: (v) => update(
                                      () => console = v == '' ? null : v,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  TextField(
                                    decoration: const InputDecoration(
                                      prefixIcon: Icon(Icons.search),
                                      hintText: 'Search games',
                                    ),
                                    onChanged: (v) => update(
                                      () => query = v.trim().toLowerCase(),
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  if (visible.isEmpty)
                                    const Padding(
                                      padding: EdgeInsets.all(18),
                                      child: Text('No matching games'),
                                    ),
                                ],
                              ),
                            ),
                            SliverList.builder(
                              itemCount: visible.length,
                              itemBuilder: (_, i) {
                                final g = visible[i];
                                return ListTile(
                                  contentPadding: const EdgeInsets.symmetric(
                                    horizontal: 6,
                                  ),
                                  leading: art(g),
                                  title: Text(
                                    g.name,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  subtitle: Text(g.console),
                                  trailing: const Icon(
                                    Icons.chevron_right,
                                    size: 18,
                                  ),
                                  onTap: () => update(() => game = g),
                                );
                              },
                            ),
                          ],
                        ),
                      ),
                    ] else
                      Flexible(
                        child: SingleChildScrollView(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                leading: art(selected),
                                title: Text(selected.name),
                                subtitle: Text(selected.console),
                              ),
                              TextFormField(
                                initialValue: description,
                                decoration: const InputDecoration(
                                  labelText: 'Mode or plan (optional)',
                                  hintText: 'Casual races, beginners welcome',
                                ),
                                maxLength: 100,
                                onChanged: (v) => description = v.trim(),
                              ),
                              const Text(
                                'Players',
                                style: TextStyle(fontWeight: FontWeight.bold),
                              ),
                              Wrap(
                                spacing: 8,
                                children: [
                                  for (final n in [2, 4, 8, 12])
                                    ChoiceChip(
                                      label: Text('$n'),
                                      selected: n == size,
                                      showCheckmark: false,
                                      onSelected: (_) => update(() => size = n),
                                    ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              Text(
                                allowed
                                    ? 'Public for up to two hours. Players join the game separately. Keep invite codes private.'
                                    : 'You cannot host on this platform right now.',
                              ),
                              const SizedBox(height: 14),
                              FilledButton.icon(
                                onPressed: allowed
                                    ? () => Navigator.pop(ctx, true)
                                    : null,
                                icon: const Icon(Icons.group_add_outlined),
                                label: const Text('Host lobby'),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
    final selected = game;
    if (ok == true && mounted && selected != null) {
      final room = platform(selected.console);
      if (!writable.contains(room)) return;
      final rng = Random.secure();
      await reload({
        'action': 'host_lobby',
        'channel': room,
        'body': [
          selected.name,
          if (description.isNotEmpty) description,
        ].join(' · '),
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

  final profiles = <String, Future<String>>{};
  Widget group(String channel, List<Map> rooms) =>
      Column(children: [for (final r in rooms) groupCard(channel, r)]);

  Widget groupCard(String channel, Map r) {
    final joined = r['joined'] == true,
        own = r['own'] == true,
        full = r['count'] >= r['capacity'];
    final colors = Theme.of(context).colorScheme;
    final accent = full ? colors.onSurfaceVariant : colors.primary;
    final until = TimeOfDay.fromDateTime(
      DateTime.parse(r['expires']).toLocal(),
    ).format(context);
    final members = (r['members'] as List).cast<String>();
    final text = r['body'] as String;
    return Container(
      key: ValueKey(r['id']),
      margin: const EdgeInsets.only(top: 12),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        gradient: sectionGradient(context),
        border: Border.all(color: colors.outlineVariant),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Material(
        color: Colors.transparent,
        child: ExpansionTile(
          key: PageStorageKey(r['id']),
          initiallyExpanded: joined,
          shape: const Border(),
          collapsedShape: const Border(),
          tilePadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
          title: FutureBuilder<List<CatalogItem>>(
            future: widget.catalogue,
            builder: (_, snapshot) {
              final game = snapshot.data
                  ?.where(
                    (g) =>
                        g.isTitle &&
                        platform(g.console) == channel &&
                        (text == g.name || text.startsWith('${g.name} · ')),
                  )
                  .firstOrNull;
              final title = game?.name ?? text;
              final subtitle = game?.console ?? _games[channel] ?? channel;
              return Row(
                children: [
                  art(game),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                          ),
                        ),
                        Text(
                          subtitle,
                          style: TextStyle(
                            color: colors.onSurfaceVariant,
                            fontSize: 12,
                          ),
                        ),
                        if (game != null && text != title)
                          Text(
                            text.substring(title.length + 3),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 13),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Column(
                    children: [
                      Text(
                        "${r['count']} / ${r['capacity']}",
                        style: TextStyle(
                          color: accent,
                          fontWeight: FontWeight.w700,
                          fontSize: 12,
                        ),
                      ),
                      const SizedBox(height: 5),
                      SizedBox(
                        width: 48,
                        child: LinearProgressIndicator(
                          value: r['count'] / r['capacity'],
                          color: accent,
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ],
                  ),
                ],
              );
            },
          ),
          children: [
            const Divider(height: 1),
            const SizedBox(height: 12),
            LayoutBuilder(
              builder: (_, box) => Wrap(
                runSpacing: 10,
                children: [
                  for (final (index, peer) in members.indexed)
                    SizedBox(
                      width: box.maxWidth / (box.maxWidth >= 400 ? 2 : 1),
                      child: FutureBuilder<Account>(
                        future: ownAccount,
                        builder: (_, me) {
                          final host = peer == r['host'],
                              self = me.data?.id == peer || host && own;
                          return Row(
                            children: [
                              PlayerAvatar(
                                api: widget.api,
                                name: '',
                                peer: peer,
                                self: self,
                                avatarUrl: widget.api.absolute(
                                  '/media/avatars/$peer/256',
                                ),
                              ),
                              const SizedBox(width: 9),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    if (self)
                                      const Text('You')
                                    else
                                      FutureBuilder<String>(
                                        future: profiles.putIfAbsent(
                                          peer,
                                          () async {
                                            final card = await widget.api
                                                .playerCard(peer);
                                            return (card['handle'] as String? ??
                                                    '')
                                                .trim()
                                                .replaceFirst(RegExp('^@'), '');
                                          },
                                        ),
                                        builder: (_, s) => Text(
                                          s.data?.isNotEmpty == true
                                              ? '@${s.data}'
                                              : 'Player ${index + 1}',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                    if (host || friends.contains(peer))
                                      Text(
                                        host ? 'Host' : 'Friend',
                                        style: TextStyle(
                                          fontSize: 11,
                                          color: colors.primary,
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                            ],
                          );
                        },
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: Wrap(
                    spacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(
                        full ? 'Full' : 'Open',
                        style: TextStyle(
                          color: accent,
                          fontWeight: FontWeight.w700,
                          fontSize: 12,
                        ),
                      ),
                      Text(
                        'Until $until',
                        style: TextStyle(
                          fontSize: 12,
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
                if (joined || !full && writable.contains(channel))
                  FilledButton.tonalIcon(
                    style: joined
                        ? FilledButton.styleFrom(
                            foregroundColor: colors.error,
                            backgroundColor: colors.error.withValues(
                              alpha: .09,
                            ),
                          )
                        : null,
                    onPressed: busy
                        ? null
                        : () => reload({
                            'action': joined ? 'leave' : 'join',
                            'channel': channel,
                            'post': r['id'],
                          }),
                    icon: Icon(
                      joined ? Icons.logout : Icons.group_add_outlined,
                      size: 16,
                    ),
                    label: Text(
                      own
                          ? 'Close lobby'
                          : joined
                          ? 'Leave lobby'
                          : 'Join lobby',
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
