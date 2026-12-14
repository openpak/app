import 'dart:convert';
import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'theme.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'activity_page.dart';
import 'api.dart';
import 'l10n.dart';
import 'saves_page.dart' show fmtBytes;
import 'widgets.dart';

/// Only display values enter the offline copy. No email, tokens, messages,
/// invitations, file names or storage credentials are written here.
class OverviewCache {
  OverviewCache(this.api, {this.storage = const FlutterSecureStorage()});
  final OpenPakApi api;
  final FlutterSecureStorage storage;
  static const key = 'openpak.overview.v1';
  String get owner => sha256
      .convert(utf8.encode(jsonEncode([api.baseUrl, api.token])))
      .toString();

  static Future<void> clear() async {
    try {
      await const FlutterSecureStorage().delete(key: key);
    } catch (_) {}
  }

  Future<Map<String, List<String>>> read() async {
    if (api.token == null) return {};
    try {
      final raw = await storage.read(key: key);
      if (raw == null) return {};
      final data = jsonDecode(raw);
      if (data['owner'] != owner) return {};
      final cutoff = DateTime.now()
          .subtract(const Duration(days: 7))
          .millisecondsSinceEpoch;
      return {
        for (final entry in (data['items'] as Map).entries)
          if (entry.value['time'] >= cutoff)
            entry.key as String: List<String>.from(entry.value['values']),
      };
    } catch (_) {
      return {};
    }
  }

  Future<void> save(String account, Map<String, List<String>> values) async {
    if (api.token == null || account != owner || values.isEmpty) return;
    try {
      final raw = await storage.read(key: key);
      final previous = raw == null ? null : jsonDecode(raw);
      final items = <String, dynamic>{
        if (previous?['owner'] == account) ...previous['items'],
      };
      for (final entry in values.entries) {
        items[entry.key] = {
          'time': DateTime.now().millisecondsSinceEpoch,
          'values': entry.value.take(100).toList(),
        };
      }
      if (account == owner && api.token != null) {
        await storage.write(
          key: key,
          value: jsonEncode({'owner': account, 'items': items}),
        );
      }
    } catch (_) {}
  }
}

class Dashboard extends StatefulWidget {
  const Dashboard({super.key, required this.api, required this.open});
  final OpenPakApi api;
  final ValueChanged<int> open;
  @override
  State<Dashboard> createState() => DashboardState();
}

class DashboardState extends State<Dashboard> {
  late final cache = OverviewCache(widget.api);
  Map<String, List<String>> rows = {};
  final stale = <String>{};
  bool busy = false;
  Account? account;
  List<String> playing = [];
  int? online;
  int? pending;
  SavesUsage? usage;

  @override
  void initState() {
    super.initState();
    reload();
  }

  Future<void> reload() async {
    if (busy) return;
    setState(() => busy = true);
    final api = widget.api;
    final owner = cache.owner;
    final fresh = <String, List<String>>{};
    final cached = cache.read();
    Future<T?> attempt<T>(Future<T> request) async {
      try {
        return await request.timeout(const Duration(seconds: 10));
      } catch (_) {
        return null;
      }
    }

    final profile = attempt(api.me());
    final friends = attempt(api.friends());
    final invites = attempt(api.invitations());
    final saves = attempt(api.saves());
    final activity = attempt(api.playActivity());
    final games = attempt(api.requests());
    final old = await cached;
    if (!mounted || owner != cache.owner) return;
    if (rows.isEmpty && old.isNotEmpty) {
      setState(() {
        rows = old;
        stale.addAll(old.keys);
      });
    }
    final me = await profile;
    final people = await friends;
    final inbox = await invites;
    final space = await saves;
    final play = await activity;
    final titles = await games;
    if (me != null) {
      fresh['profile'] = [
        me.displayName,
        if (me.handle.isNotEmpty) '@${me.handle}',
      ];
    }
    if (people != null) {
      fresh['friends'] = [for (final f in people) f.displayName];
    }
    if (play != null) {
      fresh['play'] = [
        for (final g in play.newestFirst.take(10))
          g.title.isEmpty ? g.titleId : g.title,
      ];
    }
    if (titles != null) {
      fresh['games'] = [
        for (final g in titles)
          if (g.isTitle) g.name,
      ];
    }
    if (!mounted || owner != cache.owner) return;
    setState(() {
      account = me;
      playing = [
        for (final friend in people ?? <Friend>[])
          if (friend.online) friend.displayName,
      ];
      online = people?.where((f) => f.online).length;
      pending = inbox?.where((i) => !i.expired).length;
      usage = space?.usage;
      rows = {...old, ...fresh};
      stale
        ..clear()
        ..addAll(old.keys.where((key) => !fresh.containsKey(key)));
      busy = false;
    });
    await cache.save(owner, fresh);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    Widget item(
      String title,
      IconData icon,
      String? detail,
      VoidCallback action, {
      String? key,
    }) {
      final values = rows[key] ?? [];
      final offline = stale.contains(key);
      final description = offline ? l.savedCopy : detail;
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Panel(
          child: Column(
            children: [
              ListTile(
                leading: key == 'profile' && account != null
                    ? AccountAvatar(
                        api: widget.api,
                        account: account!,
                        size: 40,
                      )
                    : Icon(icon, color: Theme.of(context).colorScheme.primary),
                title: Text(title),
                subtitle: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(description ?? l.commonNoConnection),
                    if (key == 'friends' && !offline && playing.isNotEmpty)
                      Text(
                        playing.take(3).join(' · '),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                  ],
                ),
                onTap: action,
                trailing: const Icon(Icons.chevron_right),
              ),
              if (key == 'storage' && usage != null && usage!.allowance > 0)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
                  child: LinearProgressIndicator(
                    semanticsLabel: l.navSaves,
                    value: (usage!.allowanceUsed / usage!.allowance).clamp(
                      0,
                      1,
                    ),
                  ),
                ),
              if (offline && values.isNotEmpty)
                ExpansionTile(
                  title: Text(l.browseList),
                  children: [
                    for (final name in values.take(100))
                      ListTile(title: Text(name)),
                  ],
                ),
            ],
          ),
        ),
      );
    }

    final u = usage;
    return Scaffold(
      appBar: AppBar(flexibleSpace: const SectionSurface(),
        title: Text(l.navHome),
        actions: [
          IconButton(
            tooltip: MaterialLocalizations.of(
              context,
            ).refreshIndicatorSemanticLabel,
            onPressed: busy ? null : reload,
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: [
            if (busy) const LinearProgressIndicator(),
            if (!busy || rows.isNotEmpty) ...[
              item(
                l.navAccount,
                Icons.person_outline,
                rows['profile']?.join('  '),
                () => widget.open(5),
                key: 'profile',
              ),
              item(
                l.navFriends,
                Icons.people_outline,
                online == null ? null : l.titlesOnlineCount(online!),
                () => widget.open(1),
                key: 'friends',
              ),
              item(
                l.navInvitations,
                Icons.mail_outline,
                pending?.toString(),
                () => widget.open(2),
              ),
              item(
                l.activityTitle,
                Icons.history,
                rows['play']?.firstOrNull ??
                    (rows.containsKey('play') ? l.activityEmpty : null),
                () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => ActivityPage(api: widget.api),
                  ),
                ),
                key: 'play',
              ),
              item(
                l.navSaves,
                Icons.cloud_outlined,
                u == null
                    ? null
                    : '${fmtBytes(u.allowanceUsed)} / ${fmtBytes(u.allowance)}',
                () => widget.open(4),
                key: 'storage',
              ),
              item(
                l.navTitles,
                Icons.sports_esports_outlined,
                rows['games']?.length.toString(),
                () => widget.open(3),
                key: 'games',
              ),
            ],
          ],
        ),
      ),
    );
  }
}
