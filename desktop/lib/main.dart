import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:tray_manager/tray_manager.dart';
import 'package:window_manager/window_manager.dart';
import 'shared/api.dart';
import 'profile.dart';
import 'shared/widgets.dart' show AccountAvatar;
import 'shared/chat_page.dart';
import 'shared/community_page.dart';
import 'shared/lobbies.dart';
import 'shared/l10n.dart';
import 'shared/voice_page.dart';
import 'shared/session.dart';
import 'shared/support_page.dart';
import 'shared/theme.dart';

ThemeData desktopTheme() {
  final base = openPakDark();
  return base.copyWith(
    textTheme: base.textTheme.copyWith(
      titleMedium: base.textTheme.titleMedium?.copyWith(fontSize: 14),
      bodyLarge: base.textTheme.bodyLarge?.copyWith(fontSize: 14),
      bodyMedium: base.textTheme.bodyMedium?.copyWith(fontSize: 13),
    ),
    appBarTheme: base.appBarTheme.copyWith(
      toolbarHeight: 54,
      titleTextStyle: base.appBarTheme.titleTextStyle?.copyWith(fontSize: 17),
    ),
    inputDecorationTheme: base.inputDecorationTheme.copyWith(
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
    ),
  );
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await windowManager.ensureInitialized();
  await windowManager.setMinimumSize(const Size(380, 420));
  await windowManager.setTitle('OpenPak Community');
  final prefs = await SharedPreferences.getInstance();
  runApp(
    Desktop(
      api: OpenPakApi(baseUrl: 'https://openpak.org'),
      session: Session(),
      prefs: prefs,
    ),
  );
}

class Desktop extends StatefulWidget {
  const Desktop({
    super.key,
    required this.api,
    required this.session,
    required this.prefs,
    this.useTray = true,
  });
  final Session session;
  final OpenPakApi api;
  final SharedPreferences prefs;
  final bool useTray;
  @override
  State<Desktop> createState() => _DesktopState();
}

class _DesktopState extends State<Desktop> with TrayListener, WindowListener {
  final nav = GlobalKey<NavigatorState>();
  final pane = GlobalKey<NavigatorState>();
  String? section;
  Account? user;
  final muted = ValueNotifier(false);
  Future<void> loadUser() async {
    final token = api.token;
    try {
      final account = await api.me();
      if (mounted && signed && api.token == token) {
        setState(() => user = account);
      }
    } catch (_) {
      /* The profile control retries without blocking chat. */
    }
  }

  Future<void> editProfile() async {
    if (user == null) await loadUser();
    if (!mounted || !signed) return;
    if (user != null) {
      open('profile');
    } else {
      final ctx = pane.currentContext;
      if (ctx != null && ctx.mounted) {
        ScaffoldMessenger.of(ctx).showSnackBar(
          const SnackBar(content: Text('Profile unavailable. Try again.')),
        );
      }
    }
  }

  final profileMenu = MenuController();
  Widget profileBar(double width) {
    final me = user;
    Widget action(
      IconData icon,
      String label,
      VoidCallback run, {
      bool danger = false,
      bool toggle = false,
    }) => SizedBox(
      width: width - 16,
      height: 38,
      child: MenuItemButton(
        style: const ButtonStyle(
          padding: WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 12)),
        ),
        onPressed: run,
        child: Row(
          children: [
            Icon(
              icon,
              size: 17,
              color: danger ? const Color(0xffff9494) : null,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(
                  label,
                  style: TextStyle(
                    fontSize: 13,
                    color: danger ? const Color(0xffff9494) : null,
                  ),
                ),
              ),
            ),
            if (toggle)
              Icon(
                quiet ? Icons.toggle_on : Icons.toggle_off_outlined,
                size: 21,
                color: quiet ? const Color(0xff56e5d5) : null,
              ),
          ],
        ),
      ),
    );
    return MenuAnchor(
      controller: profileMenu,
      alignmentOffset: const Offset(8, 6),
      style: MenuStyle(
        fixedSize: WidgetStatePropertyAll(Size.fromWidth(width - 16)),
        alignment: AlignmentDirectional.bottomStart,
        padding: WidgetStatePropertyAll(EdgeInsets.symmetric(vertical: 5)),
        shape: WidgetStatePropertyAll(
          RoundedRectangleBorder(
            borderRadius: BorderRadius.all(Radius.circular(12)),
            side: BorderSide(color: Color(0xff314859)),
          ),
        ),
      ),
      menuChildren: [
        action(Icons.manage_accounts_outlined, 'Edit profile', editProfile),
        action(Icons.do_not_disturb_on_outlined, 'Do not disturb', () async {
          setState(() => quiet = !quiet);
          await widget.prefs.setBool('quiet', quiet);
          await drawTray();
        }, toggle: true),
        action(
          Icons.support_agent_outlined,
          'Help & tickets',
          () => open('help'),
        ),
        const Divider(height: 9, indent: 10, endIndent: 10),
        action(Icons.logout, 'Sign out', () => endSession(true), danger: true),
      ],
      child: Material(
        key: const ValueKey('profile-strip'),
        color: const Color(0xff14212c),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(9, 8, 6, 8),
          child: Row(
            children: [
              Expanded(
                child: Tooltip(
                  message: 'Edit profile',
                  child: InkWell(
                    onTap: editProfile,
                    borderRadius: BorderRadius.circular(8),
                    child: Row(
                      children: [
                        if (me == null)
                          const Icon(Icons.account_circle_outlined, size: 32)
                        else
                          AccountAvatar(api: api, account: me, size: 34),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                me?.displayName ?? 'My profile',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 14,
                                ),
                              ),
                              Text(
                                me == null ? 'OpenPak' : handleFor(me),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Color(0xffa4bacd),
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              ValueListenableBuilder<bool>(
                valueListenable: muted,
                builder: (_, off, _) => IconButton(
                  style: IconButton.styleFrom(
                    minimumSize: Size.square(width < 210 ? 29 : 32),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    padding: const EdgeInsets.all(4),
                  ),
                  tooltip: off ? 'Unmute microphone' : 'Mute microphone',
                  icon: Icon(
                    off ? Icons.mic_off_outlined : Icons.mic_none_outlined,
                    color: off ? const Color(0xffff9494) : null,
                    size: 19,
                  ),
                  onPressed: () => muted.value = !off,
                ),
              ),
              IconButton(
                style: IconButton.styleFrom(
                  minimumSize: Size.square(width < 210 ? 29 : 32),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  padding: const EdgeInsets.all(4),
                ),
                tooltip: 'Voice rooms',
                icon: const Icon(Icons.headset_outlined, size: 18),
                onPressed: () => open('voice'),
              ),
              IconButton(
                style: IconButton.styleFrom(
                  minimumSize: Size.square(width < 210 ? 29 : 32),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  padding: const EdgeInsets.all(4),
                ),
                tooltip: 'User settings',
                icon: const Icon(Icons.settings_outlined, size: 19),
                onPressed: () => profileMenu.isOpen
                    ? profileMenu.close()
                    : profileMenu.open(),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<List<CatalogItem>>? titles;
  CatalogItem? game;
  String verseFilter = '';
  int shown = 6;
  Future<List<CatalogItem>> get catalogue =>
      titles ??= api.requests().catchError((Object _) => <CatalogItem>[]);
  final commands = StreamController<String>.broadcast();
  Timer? timer;
  bool ready = false, signed = false, quiet = false, hidden = false;
  int count = 0;
  OpenPakApi get api => widget.api;
  @override
  void initState() {
    super.initState();
    api.onUnauthorized = () => endSession(false);
    quiet = widget.prefs.getBool('quiet') ?? false;
    restore();
    if (widget.useTray) initTray();
  }

  Future<void> restore() async {
    final token = await widget.session.read();
    if (!mounted) return;
    api.token = token;
    setState(() {
      ready = true;
      signed = token != null;
    });
    if (signed) loadUser();
  }

  Future<void> loggedIn(String token) async {
    try {
      await widget.session.write(token);
    } catch (_) {
      await widget.session.clear();
    }
    if (mounted) {
      setState(() => signed = true);
      loadUser();
    }
  }

  Future<void> endSession(bool revoke) async {
    if (!mounted || !signed) return;
    nav.currentState?.popUntil((route) => route.isFirst);
    setState(() {
      signed = false;
      user = null;
      section = null;
      collapsed.clear();
      titles = null;
      game = null;
      verseFilter = '';
      shown = 6;
      ready = false;
    });
    updateBadge(0);
    await widget.session.clear();
    if (revoke) {
      try {
        await api.signOut().timeout(const Duration(seconds: 8));
      } catch (_) {}
    }
    api.token = null;
    if (mounted) setState(() => ready = true);
  }

  Future<bool> trayAvailable() async {
    if (!Platform.isLinux) return true;
    try {
      final r = await Process.run('gdbus', [
        'call',
        '--session',
        '--dest',
        'org.freedesktop.DBus',
        '--object-path',
        '/org/freedesktop/DBus',
        '--method',
        'org.freedesktop.DBus.NameHasOwner',
        'org.kde.StatusNotifierWatcher',
      ]);
      return r.exitCode == 0 && r.stdout.toString().contains('true');
    } catch (_) {
      return false;
    }
  }

  Future<void> initTray() async {
    if (!await trayAvailable() || !mounted) return;
    trayManager.addListener(this);
    windowManager.addListener(this);
    await drawTray();
    await windowManager.setPreventClose(true);
    timer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (hidden && signed) commands.add('refresh');
    });
  }

  Future<void> drawTray() async {
    if (!widget.useTray) return;
    final icon = count > 0 && !quiet ? 'unread' : 'tray';
    await trayManager.setIcon(
      'assets/$icon.${Platform.isWindows ? 'ico' : 'png'}',
    );
    if (!Platform.isLinux) {
      await trayManager.setToolTip('OpenPak Community · $count unread');
    }
    await trayManager.setContextMenu(
      Menu(
        items: [
          MenuItem(key: 'show', label: 'Show OpenPak'),
          MenuItem(key: 'updates', label: 'Updates'),
          MenuItem(key: 'messages', label: 'DMs'),
          MenuItem(key: 'help', label: 'Help'),
          MenuItem.separator(),
          MenuItem(key: 'read_all', label: 'Mark all as read ($count)'),
          MenuItem(
            key: 'quiet',
            label: quiet ? 'Turn off Do not disturb' : 'Do not disturb',
          ),
          MenuItem.separator(),
          MenuItem(key: 'quit', label: 'Quit OpenPak'),
        ],
      ),
    );
  }

  void updateBadge(int n) {
    if (n == count) return;
    if (widget.useTray && hidden && n > count && !quiet && Platform.isLinux) {
      Process.run('notify-send', [
        'OpenPak Community',
        'New Community activity',
      ]).ignore();
    }
    count = n;
    if (widget.useTray) drawTray();
  }

  @override
  void onWindowClose() async {
    if (!await trayAvailable()) {
      await windowManager.destroy();
      return;
    }
    hidden = true;
    await windowManager.hide();
  }

  Future<void> show({bool refresh = true}) async {
    hidden = false;
    await windowManager.show();
    await windowManager.restore();
    await windowManager.focus();
    if (signed && refresh) commands.add('refresh');
  }

  @override
  void onTrayIconMouseDown() {
    if (Platform.isMacOS) {
      trayManager.popUpContextMenu();
    } else {
      show();
    }
  }

  @override
  void onTrayIconRightMouseDown() => trayManager.popUpContextMenu();
  @override
  void onTrayMenuItemClick(MenuItem item) async {
    final key = item.key;
    if (key == 'quit') {
      await trayManager.destroy();
      await windowManager.destroy();
      return;
    }
    if (key == 'quiet') {
      quiet = !quiet;
      await widget.prefs.setBool('quiet', quiet);
      await drawTray();
      return;
    }
    if (key == 'read_all') {
      if (signed) commands.add('read_all');
      return;
    }
    await show(refresh: key != "updates");
    if (signed && key != null && key != 'show') open(key);
  }

  void open(String key) {
    nav.currentState?.popUntil((r) => r.isFirst);
    if (section == key) {
      pane.currentState?.popUntil((r) => r.settings.name == key || r.isFirst);
      return;
    }
    setState(() => section = key == 'updates' ? null : key);
    if (key == 'updates') commands.add('updates');
  }

  static const gameFamilies = {
    'mario-kart': 'Mario Kart',
    'splatoon': 'Splatoon',
    'openmaker': 'Super Mario Maker',
    'minecraft': 'Minecraft',
  };
  Widget familyView(String room) {
    void chat() {
      setState(() => section = null);
      commands.add('room/$room');
    }

    return FutureBuilder<List<CatalogItem>>(
      future: catalogue,
      builder: (_, state) {
        if (!state.hasData) {
          return const Center(child: CircularProgressIndicator());
        }
        final items = state.data!
            .where(
              (g) =>
                  g.isTitle &&
                  g.verseUrl.startsWith(
                    'https://verse.openpak.org/communities/',
                  ) &&
                  g.name.startsWith(gameFamilies[room]!),
            )
            .toList();
        if (items.isEmpty) {
          return Center(
            child: TextButton(onPressed: chat, child: Text('Open #$room chat')),
          );
        }
        final chosen = items.contains(game) ? game! : items.first;
        return GameResults(
          key: ValueKey(chosen.id),
          api: api,
          desktop: true,
          catalogue: catalogue,
          game: chosen,
          room: room,
          openChat: chat,
          editions: items,
          chooseEdition: (g) => setState(() => game = g),
        );
      },
    );
  }

  Widget contentPane(Widget channel, Widget calendar) {
    final key = section;
    final page = switch (key) {
      'friends' => FriendsDirectory(api: api),
      'profile' when user != null => ProfileEditor(
        api: api,
        user: user!,
        saved: (a) => setState(() => user = a),
      ),
      'voice' => VoicePage(api: api, desktop: true, microphoneMuted: muted),
      'messages' => ConversationsPage(api: api),
      'help' => SupportPage(api: api),
      'calendar' => calendar,
      'lobbies' => Lobbies(api: api, catalogue: catalogue),
      final String k when k.startsWith('games/') => familyView(k.substring(6)),
      'votes' => GameResults(api: api, desktop: true, catalogue: catalogue),
      _ =>
        key != null && key.startsWith('verse/')
            ? GameResults(
                api: api,
                desktop: true,
                catalogue: catalogue,
                game: game,
              )
            : null,
    };
    return Navigator(
      key: pane,
      pages: [
        MaterialPage<void>(key: const ValueKey('channel'), child: channel),
        if (page != null)
          MaterialPage<void>(key: ValueKey(key), name: key, child: page),
      ],
      onDidRemovePage: (removed) {
        if (mounted && signed && section != null && removed.name == section) {
          setState(() => section = null);
        }
      },
    );
  }

  @override
  void dispose() {
    api.onUnauthorized = null;
    timer?.cancel();
    commands.close();
    muted.dispose();
    if (widget.useTray) {
      trayManager.removeListener(this);
      windowManager.removeListener(this);
    }
    super.dispose();
  }

  final collapsed = <String>{};
  String groupFor(Map c) {
    final category = c['category'] as String? ?? 'community';
    if (category == 'staff') return 'Staff';
    if (category == 'start') return 'Start here';
    if (category == 'platforms') return 'Platforms';
    if (category != 'community' && category != 'support') return category;
    return switch (c['name']) {
      'help' || 'ayuda' || 'ajuda' => 'Help',
      'development' || 'bugs' || 'suggestions' => 'Development',
      'staff' => 'Staff',
      'splatoon' || 'openmaker' || 'mario-kart' || 'minecraft' => 'Games',
      _ => category == 'support' ? 'Help' : 'Community',
    };
  }

  Widget sidebar(
    BuildContext context,
    List<Map> channels,
    String current,
    ValueChanged<String> select, {
    bool drawer = false,
  }) {
    const accent = Color(0xff70e5d3);
    const logo = Image(
      image: AssetImage('assets/openpak.png'),
      width: 34,
      height: 34,
    );
    if (!drawer && MediaQuery.sizeOf(context).width < 560) {
      return Material(
        color: const Color(0xff10161e),
        child: SizedBox(
          width: 54,
          child: ListView(
            children: [
              CommunityHeader(
                child: IconButton(
                  tooltip: 'Updates',
                  icon: logo,
                  onPressed: () => select('updates'),
                ),
              ),
              IconButton(
                tooltip: 'Channels',
                icon: const Icon(Icons.menu),
                onPressed: () => showDialog<void>(
                  context: context,
                  builder: (ctx) => Align(
                    alignment: Alignment.centerLeft,
                    child: sidebar(ctx, channels, current, (name) {
                      Navigator.pop(ctx);
                      select(name);
                    }, drawer: true),
                  ),
                ),
              ),
              for (final e in {
                'friends': Icons.people_outline,
                'messages': Icons.forum_outlined,
                'voice': Icons.headset_mic_outlined,
                'calendar': Icons.calendar_month_outlined,
                'lobbies': Icons.groups_outlined,
                'votes': Icons.how_to_vote_outlined,
                'help': Icons.help_outline,
              }.entries)
                IconButton(
                  tooltip: const {
                    'friends': 'Friends',
                    'messages': 'DMs',
                    'voice': 'Voice channels',
                    'calendar': 'Calendar',
                    'lobbies': 'Lobbies',
                    'votes': 'Game reports',
                    'help': 'Help & tickets',
                  }[e.key],
                  isSelected: section == e.key,
                  selectedIcon: Icon(e.value, color: accent),
                  onPressed: () => open(e.key),
                  icon: Icon(e.value),
                ),
              IconButton(
                tooltip: 'Sign out',
                icon: const Icon(Icons.logout),
                onPressed: () => endSession(true),
              ),
            ],
          ),
        ),
      );
    }
    Widget link(
      IconData icon,
      String name,
      VoidCallback action, {
      bool active = false,
      bool unread = false,
      bool followed = false,
    }) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 1),
      child: Material(
        color: active ? const Color(0xff204743) : Colors.transparent,
        borderRadius: BorderRadius.circular(8),
        child: InkWell(
          onTap: action,
          borderRadius: BorderRadius.circular(8),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            child: Row(
              children: [
                Icon(
                  icon,
                  size: 18,
                  color: active ? accent : const Color(0xff9aa9bd),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    name,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 13.5,
                      fontWeight: active || unread
                          ? FontWeight.w700
                          : FontWeight.w500,
                      color: active || unread
                          ? Colors.white
                          : const Color(0xffc2ccda),
                    ),
                  ),
                ),
                if (followed)
                  const Icon(Icons.star_rounded, size: 15, color: accent),
                if (unread) const Icon(Icons.circle, size: 8, color: accent),
              ],
            ),
          ),
        ),
      ),
    );
    final groups = {
      for (final g in [
        'Start here',
        'Community',
        'Voice channels',
        'Games',
        'Help',
        'Development',
        'Platforms',
        'Staff',
        'OpenVerse',
      ])
        g: <Map>[],
    };
    for (final c in channels) {
      if (c['name'] != 'updates') (groups[groupFor(c)] ??= []).add(c);
    }
    const staffOrder = ['staff', 'tickets', 'alerts', 'logs', 'moderation'];
    groups['Staff']!.sort(
      (a, b) => staffOrder
          .indexOf(a['name'])
          .compareTo(staffOrder.indexOf(b['name'])),
    );
    groups['Help']!.sort(
      (a, b) => ['help', 'ayuda', 'ajuda']
          .indexOf(a['name'])
          .compareTo(['help', 'ayuda', 'ajuda'].indexOf(b['name'])),
    );
    return SizedBox(
      width: MediaQuery.sizeOf(context).width < 700 && !drawer ? 190 : 234,
      child: Material(
        color: const Color(0xff10161e),
        child: SafeArea(
          child: Column(
            children: [
              const CommunityHeader(
                key: ValueKey("brand-header"),
                child: Padding(
                  padding: EdgeInsets.fromLTRB(19, 0, 12, 0),
                  child: Row(
                    children: [
                      logo,
                      SizedBox(width: 12),
                      Text(
                        'OpenPak',
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 16,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(10, 10, 10, 0),
                child: Column(
                  children: [
                    link(
                      Icons.people_outline,
                      'Friends',
                      () => open('friends'),
                      active: section == 'friends',
                    ),
                    link(
                      Icons.campaign_outlined,
                      'Updates',
                      () => select('updates'),
                      active: current == 'updates',
                      unread: channels.any(
                        (c) =>
                            c['name'] == 'updates' &&
                            c['unread'] == true &&
                            c['muted'] != true,
                      ),
                    ),
                    link(
                      Icons.forum_outlined,
                      'DMs',
                      () => open('messages'),
                      active: section == 'messages',
                    ),
                    link(
                      Icons.calendar_month_outlined,
                      'Calendar',
                      () => open('calendar'),
                      active: section == 'calendar',
                    ),
                    link(
                      Icons.how_to_vote_outlined,
                      'Game reports',
                      () => open('votes'),
                      active: section == 'votes',
                    ),
                    link(
                      Icons.groups_outlined,
                      'Lobbies',
                      () => open('lobbies'),
                      active: section == 'lobbies',
                    ),
                    const Divider(height: 20),
                  ],
                ),
              ),
              Expanded(
                child: StatefulBuilder(
                  builder: (ctx, update) => ListView(
                    padding: const EdgeInsets.fromLTRB(10, 0, 10, 10),
                    children: [
                      for (final g in groups.entries)
                        if (g.key == 'OpenVerse' ||
                            g.value.isNotEmpty ||
                            g.key == 'Voice channels') ...[
                          InkWell(
                            onTap: () => update(() {
                              if (!collapsed.remove(g.key)) {
                                collapsed.add(g.key);
                              }
                            }),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 8),
                              child: Row(
                                children: [
                                  Icon(
                                    collapsed.contains(g.key)
                                        ? Icons.chevron_right
                                        : Icons.expand_more,
                                    size: 17,
                                    color: const Color(0xff93a4ba),
                                  ),
                                  const SizedBox(width: 4),
                                  Expanded(
                                    child: Text(
                                      g.key.toUpperCase(),
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w800,
                                        letterSpacing: 1.2,
                                        fontSize: 11.5,
                                        color: Color(0xffa0aec0),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          if (g.key == 'Voice channels' &&
                              !collapsed.contains(g.key))
                            link(
                              Icons.volume_up_outlined,
                              'Game & code rooms',
                              () => open('voice'),
                              active: section == 'voice',
                            ),
                          if (g.key == 'OpenVerse' &&
                              !collapsed.contains(g.key))
                            FutureBuilder<List<CatalogItem>>(
                              future: catalogue,
                              builder: (_, state) {
                                final games = (state.data ?? [])
                                    .where(
                                      (item) =>
                                          item.isTitle &&
                                          item.verseUrl.startsWith(
                                            'https://verse.openpak.org/communities/',
                                          ) &&
                                          '${item.name} ${item.console}'
                                              .toLowerCase()
                                              .contains(verseFilter),
                                    )
                                    .toList();
                                return Column(
                                  children: [
                                    TextFormField(
                                      initialValue: verseFilter,
                                      style: const TextStyle(fontSize: 13),
                                      decoration: const InputDecoration(
                                        hintText: 'Find a community',
                                        prefixIcon: Icon(
                                          Icons.search,
                                          size: 16,
                                        ),
                                      ),
                                      onChanged: (v) => update(() {
                                        verseFilter = v.trim().toLowerCase();
                                        shown = 6;
                                      }),
                                    ),
                                    if (!state.hasData)
                                      const LinearProgressIndicator()
                                    else if (games.isEmpty)
                                      const Text('No communities found'),
                                    for (final title in games.take(shown))
                                      Tooltip(
                                        message:
                                            '${title.name} · ${title.console}',
                                        child: link(
                                          Icons.tag,
                                          title.name,
                                          () {
                                            game = title;
                                            open('verse/${title.id}');
                                          },
                                          active:
                                              section == 'verse/${title.id}',
                                        ),
                                      ),
                                    if (games.length > shown)
                                      TextButton(
                                        onPressed: () =>
                                            update(() => shown += 20),
                                        child: Text(
                                          'Show more (${games.length - shown})',
                                        ),
                                      ),
                                  ],
                                );
                              },
                            ),
                          for (final c in g.value)
                            if (!collapsed.contains(g.key) ||
                                current == c['name'] ||
                                c['unread'] == true && c['muted'] != true)
                              link(
                                c['private'] == true
                                    ? Icons.lock_outline
                                    : c['name'] == 'status'
                                    ? Icons.monitor_heart_outlined
                                    : c['name'] == 'rules'
                                    ? Icons.rule
                                    : Icons.tag,
                                c['name'] == 'staff' ? 'staff-chat' : c['name'],
                                () {
                                  if (gameFamilies.containsKey(c['name']) &&
                                      c['private'] != true) {
                                    game = null;
                                    open("games/${c['name']}");
                                  } else {
                                    select(c['name']);
                                  }
                                },
                                active:
                                    current == c['name'] ||
                                    section == "games/${c['name']}",
                                unread:
                                    c['unread'] == true && c['muted'] != true,
                                followed: c['following'] == true,
                              ),
                        ],
                    ],
                  ),
                ),
              ),
              const Divider(height: 1),
              profileBar(
                MediaQuery.sizeOf(context).width < 700 && !drawer ? 190 : 234,
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    navigatorKey: nav,
    debugShowCheckedModeBanner: false,
    title: 'OpenPak Community',
    theme: openPakLight(),
    darkTheme: desktopTheme(),
    themeMode: ThemeMode.dark,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: !ready
        ? const Scaffold(body: Center(child: CircularProgressIndicator()))
        : signed
        ? CommunityPage(
            api: api,
            sidebar: (channels, current, select) => Builder(
              builder: (context) => sidebar(
                context,
                channels,
                section == null ? current : '',
                (room) {
                  if (section != null) setState(() => section = null);
                  select(room);
                },
              ),
            ),
            titles: catalogue,
            onShowChannel: () => setState(() => section = null),
            contentPane: contentPane,
            commands: commands.stream,
            onUnread: updateBadge,
          )
        : Login(api: api, done: loggedIn),
  );
}

class Login extends StatefulWidget {
  const Login({super.key, required this.api, required this.done});
  final OpenPakApi api;
  final Future<void> Function(String) done;
  @override
  State<Login> createState() => _LoginState();
}

class _LoginState extends State<Login> {
  final email = TextEditingController(),
      password = TextEditingController(),
      code = TextEditingController();
  String? challenge, error;
  bool busy = false, obscure = true;
  @override
  void dispose() {
    email.dispose();
    password.dispose();
    code.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (busy) return;
    if (challenge == null
        ? (email.text.trim().isEmpty || password.text.isEmpty)
        : code.text.trim().isEmpty) {
      setState(
        () => error = challenge == null
            ? 'Enter your email and password.'
            : 'Enter a code.',
      );
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final token = challenge == null
          ? await widget.api.signIn(email.text.trim(), password.text)
          : await widget.api.signInSecondFactor(challenge!, code.text.trim());
      if (mounted) await widget.done(token);
    } on TwoFactorRequired catch (e) {
      if (mounted) {
        setState(() {
          challenge = e.challenge;
          password.clear();
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(
          () => error = e.statusCode == 429
              ? 'Too many attempts. Please wait before retrying.'
              : challenge == null
              ? 'Sign-in failed. Check your email and password.'
              : 'Invalid or expired code. Try again or restart sign-in.',
        );
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => error =
              'OpenPak is unavailable. Check your connection and try again.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: Container(
      decoration: const BoxDecoration(
        gradient: RadialGradient(
          center: Alignment(-0.45, -0.6),
          radius: 1.25,
          colors: [Color(0xff123a40), Color(0xff101722), Color(0xff0c1019)],
        ),
      ),
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: SizedBox(
            width: 428,
            child: Card(
              color: const Color(0xff171f2b),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(24),
                side: const BorderSide(color: Color(0xff31404a)),
              ),
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Row(
                      children: [
                        Image(
                          image: AssetImage('assets/openpak.png'),
                          width: 64,
                          height: 64,
                        ),
                        SizedBox(width: 18),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'OpenPak',
                              style: TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 24,
                              ),
                            ),
                            Text(
                              'COMMUNITY',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                letterSpacing: 2.2,
                                fontSize: 12,
                                color: Color(0xff70ead1),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    const SizedBox(height: 28),
                    Text(
                      challenge == null ? 'Welcome back' : 'Two-factor sign-in',
                      style: Theme.of(context).textTheme.headlineSmall,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      challenge == null
                          ? 'Sign in with your OpenPak account.'
                          : 'Enter an authenticator or recovery code.',
                      style: const TextStyle(color: Color(0xffacb9cc)),
                    ),
                    const SizedBox(height: 24),
                    if (challenge == null) ...[
                      TextField(
                        controller: email,
                        enabled: !busy,
                        keyboardType: TextInputType.emailAddress,
                        autofillHints: const [AutofillHints.username],
                        textInputAction: TextInputAction.next,
                        decoration: const InputDecoration(
                          labelText: 'Email',
                          prefixIcon: Icon(Icons.alternate_email),
                        ),
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        controller: password,
                        enabled: !busy,
                        obscureText: obscure,
                        autofillHints: const [AutofillHints.password],
                        onSubmitted: (_) => submit(),
                        decoration: InputDecoration(
                          labelText: 'Password',
                          prefixIcon: const Icon(Icons.lock_outline),
                          suffixIcon: IconButton(
                            tooltip: obscure
                                ? 'Show password'
                                : 'Hide password',
                            onPressed: () => setState(() => obscure = !obscure),
                            icon: Icon(
                              obscure
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined,
                            ),
                          ),
                        ),
                      ),
                    ] else
                      TextField(
                        key: const ValueKey('challenge'),
                        controller: code,
                        enabled: !busy,
                        autofocus: true,
                        obscureText: true,
                        onSubmitted: (_) => submit(),
                        decoration: const InputDecoration(
                          labelText: 'Verification code',
                        ),
                      ),
                    if (error != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: Text(
                          error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    const SizedBox(height: 22),
                    FilledButton(
                      onPressed: busy ? null : submit,
                      child: Text(
                        busy
                            ? 'Signing in…'
                            : challenge == null
                            ? 'Sign in'
                            : 'Verify',
                      ),
                    ),
                    if (challenge != null)
                      TextButton(
                        onPressed: busy
                            ? null
                            : () => setState(() {
                                challenge = null;
                                code.clear();
                                error = null;
                              }),
                        child: const Text('Back to sign-in'),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
