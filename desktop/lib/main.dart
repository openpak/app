import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'shared/emoji_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:tray_manager/tray_manager.dart';
import 'package:window_manager/window_manager.dart';
import 'shared/api.dart';
import 'shared/open_sites.dart';
import 'shared/open_url.dart';
import 'members.dart';
import 'talk_shortcut.dart';
import 'switcher.dart';
import 'profile.dart';
import 'preferences.dart';
import 'app_updates.dart';
import 'release_updates.dart';
import 'package:flutter/services.dart';
import 'shared/widgets.dart' show AccountAvatar;
import 'shared/chat_page.dart';
import 'shared/group_messages.dart';
import 'shared/community_page.dart';
import 'shared/lobbies.dart';
import 'shared/l10n.dart';
import 'shared/voice_page.dart';
import 'shared/voice_host.dart';
import 'shared/private_calls.dart';
import 'shared/live.dart';
import 'shared/mentions.dart';
import 'shared/session.dart';
import 'shared/support_page.dart';
import 'shared/theme.dart';

ThemeData desktopTheme() {
  final base = openPakDark();
  const line = Color(0xff22303b);
  const bar = Color(0xff101923);
  return base.copyWith(
    scaffoldBackgroundColor: const Color(0xff101a24),
    dividerColor: line,
    dividerTheme: base.dividerTheme.copyWith(color: line),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(
        foregroundColor: const Color(0xffa4b4c3),
        iconSize: 19,
      ),
    ),
    cardTheme: base.cardTheme.copyWith(
      color: const Color(0xff16232f),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: const BorderSide(color: line),
      ),
    ),
    textTheme: base.textTheme.copyWith(
      titleMedium: base.textTheme.titleMedium?.copyWith(fontSize: 14),
      bodyLarge: base.textTheme.bodyLarge?.copyWith(fontSize: 14),
      bodyMedium: base.textTheme.bodyMedium?.copyWith(fontSize: 13),
    ),
    appBarTheme: base.appBarTheme.copyWith(
      toolbarHeight: 50,
      backgroundColor: bar,
      surfaceTintColor: Colors.transparent,
      shape: const Border(bottom: BorderSide(color: line)),
      titleTextStyle: base.appBarTheme.titleTextStyle?.copyWith(
        fontSize: 15,
        fontWeight: FontWeight.w600,
      ),
    ),
    inputDecorationTheme: base.inputDecorationTheme.copyWith(
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
    ),
  );
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  registerEmojiLicense();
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
  late final calls = VoiceController(
    muted: muted,
    shortcutFactory: desktopShortcut,
    talkKey: widget.prefs.getString('voice.talkKey'),
    saveTalkKey: (key) {
      if (key == null) {
        widget.prefs.remove('voice.talkKey');
      } else {
        widget.prefs.setString('voice.talkKey', key);
      }
    },
  );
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

  static const modes = {
    'online': ('Online', Icons.circle, Color(0xff54d9a0)),
    'away': ('Away', Icons.nightlight_round, Color(0xffffc15a)),
    'dnd': ('Do Not Disturb', Icons.do_not_disturb_on, Color(0xffff737c)),
    'invisible': ('Invisible', Icons.radio_button_unchecked, Color(0xffadbed0)),
  };
  String mode = 'online';
  bool idle = false, silenced = false;
  bool get quiet => silenced || mode == 'dnd';
  String get effective => idle && mode == 'online' ? 'away' : mode;
  bool get expanded => widget.prefs.getBool('shortcuts.${user?.id}') ?? true;
  Timer? heartbeat, idleTimer;
  Future<void> sending = Future.value();
  VoidCallback? jump;
  bool keyActivity(KeyEvent e) {
    activity();
    final keyboard = HardwareKeyboard.instance;
    final call = calls.session;
    if (call != null &&
        calls.talkKey != null &&
        e.logicalKey.keyLabel == calls.talkKey) {
      if (calls.binding ||
          (calls.globalTalk && calls.trigger != 'system shortcut')) {
        return true;
      }
      if (e is KeyUpEvent) {
        call.holdToTalk(false);
      } else if (signed &&
          !hidden &&
          !e.synthesized &&
          e is KeyDownEvent &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed &&
          !keyboard.isControlPressed &&
          !keyboard.isAltPressed &&
          !keyboard.isShiftPressed &&
          !keyboard.isMetaPressed) {
        call.holdToTalk(true);
      }
      return true;
    }
    if (signed &&
        call != null &&
        call.failure == null &&
        e is KeyDownEvent &&
        keyboard.isShiftPressed &&
        (keyboard.isControlPressed || keyboard.isMetaPressed) &&
        !keyboard.isAltPressed) {
      if (e.logicalKey == LogicalKeyboardKey.keyM) {
        call.toggleMute();
        return true;
      }
      if (e.logicalKey == LogicalKeyboardKey.keyD) {
        call.toggleDeafen();
        return true;
      }
    }
    if (signed &&
        e is KeyDownEvent &&
        e.logicalKey == LogicalKeyboardKey.keyK &&
        (keyboard.isControlPressed || keyboard.isMetaPressed) &&
        !keyboard.isAltPressed &&
        !keyboard.isShiftPressed &&
        jump != null) {
      jump!();
      return true;
    }
    return false;
  }

  void activity() {
    if (!signed) return;
    idleTimer?.cancel();
    if (idle) {
      setState(() => idle = false);
      syncPresence();
    }
    idleTimer = Timer(const Duration(minutes: 5), () {
      if (!mounted || !signed) return;
      setState(() => idle = true);
      syncPresence();
    });
  }

  StreamSubscription<String>? inboxEvents;
  Timer? inboxDelay;
  int inboxVersion = 0, channelCount = 0, dmCount = 0;
  List<Conversation> unreadPeers = const [];
  List<Map> unreadGroups = const [];
  void scheduleInbox() {
    if (!mounted || !signed) return;
    inboxDelay ??= Timer(const Duration(milliseconds: 250), () {
      inboxDelay = null;
      unawaited(refreshInbox());
    });
  }

  Future<void> refreshInbox() async {
    if (!mounted || !signed) return;
    final version = ++inboxVersion;
    try {
      final list = await api.conversations();
      if (!mounted || !signed || version != inboxVersion) return;
      final data = await api
          .groupChat('list')
          .catchError((Object _) => <String, dynamic>{});
      if (!mounted || !signed || version != inboxVersion) return;
      unreadPeers = list.where((c) => c.unread > 0).toList();
      unreadGroups = (data['groups'] as List? ?? [])
          .cast<Map>()
          .where(
            (g) =>
                g['joined'] == true &&
                g['muted'] != true &&
                (g['unread'] ?? 0) > 0,
          )
          .toList();
      final total =
          unreadPeers.fold<int>(0, (n, c) => n + c.unread) +
          unreadGroups.fold<int>(0, (n, g) => n + (g['unread'] as int));
      if (total != dmCount) {
        setState(() => dmCount = total);
        updateBadge(channelCount);
      }
    } catch (_) {
      // Keep the last known count until the next successful refresh.
    }
  }

  bool hasMentions = false;
  int mentionVersion = 0;
  Future<void> checkMentions() async {
    final attempt = ++mentionVersion;
    try {
      final result = await api.mentions(unread: true);
      if (mounted && signed && attempt == mentionVersion) {
        final rows = (result['mentions'] as List? ?? []).cast<Map>();
        var any = rows.any((m) => m['source'] != 'group');
        if (!any && rows.isNotEmpty) {
          final data = await api.groupChat('list');
          if (!mounted || !signed || attempt != mentionVersion) return;
          final groups = (data['groups'] as List? ?? []).cast<Map>();
          any = groups.any(
            (g) =>
                g['joined'] == true &&
                g['muted'] != true &&
                g['unavailable'] != true &&
                rows.any((m) => m['room'] == g['id']),
          );
        }
        if (any != hasMentions) setState(() => hasMentions = any);
      }
    } catch (_) {
      if (mounted && attempt == mentionVersion && hasMentions) {
        setState(() => hasMentions = false);
      }
    }
  }

  void stopInbox() {
    mentionVersion++;
    hasMentions = false;
    inboxVersion++;
    inboxDelay?.cancel();
    inboxDelay = null;
    inboxEvents?.cancel();
    inboxEvents = null;
    api.onInboxChanged = null;
    api.canMarkRead = null;
    unreadPeers = const [];
    unreadGroups = const [];
    dmCount = 0;
  }

  LobbyPulse lobbyPulse = LobbyPulse();
  void checkLobbies() {
    if (signed && !hidden && section != 'lobbies') {
      unawaited(lobbyPulse.check(api));
    }
  }

  void startPresence() {
    checkLobbies();
    api.canMarkRead = () => signed && !hidden;
    api.onInboxChanged = scheduleInbox;
    inboxEvents ??= LiveChanges.of(api).events.listen((event) {
      if (event == 'mentions' ||
          event == 'ready' ||
          ((event == 'groups' || event == 'dm') && hasMentions)) {
        checkMentions();
      }
      if (event == 'groups' || event == 'dm' || event == 'ready') {
        scheduleInbox();
      }
    });
    scheduleInbox();
    activity();
    syncPresence();
    heartbeat?.cancel();
    heartbeat = Timer.periodic(const Duration(seconds: 35), (_) {
      checkLobbies();
      syncPresence();
      scheduleInbox();
    });
  }

  List<Map>? members;
  final audience = ValueNotifier<String?>(null);
  bool popup = false;
  String get railKey => 'navigationCollapsed.${user?.id}';
  bool get rail => widget.prefs.getBool(railKey) ?? false;
  Widget railButton() => IconButton(
    tooltip: rail ? 'Expand navigation' : 'Collapse navigation',
    style: IconButton.styleFrom(
      minimumSize: const Size.square(32),
      padding: EdgeInsets.zero,
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
    ),
    onPressed: () => setState(() {
      widget.prefs.setBool(railKey, !rail);
    }),
    icon: Transform.flip(
      flipX: true,
      child: const Icon(Icons.view_sidebar_outlined, size: 18),
    ),
  );
  String get memberKey => 'members.${user?.id}';
  static const memberBreakpoint = 920.0;
  bool get docked => widget.prefs.getBool(memberKey) ?? true;
  void toggleMembers(bool wide) => setState(() {
    if (wide) {
      widget.prefs.setBool(memberKey, !docked);
      popup = false;
    } else {
      popup = !popup;
    }
  });
  Widget memberButton(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= memberBreakpoint;
    final active = wide ? docked : popup;
    return IconButton(
      tooltip: active ? 'Hide members' : 'Show members',
      style: IconButton.styleFrom(
        minimumSize: const Size.square(32),
        padding: EdgeInsets.zero,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      ),
      onPressed: () => toggleMembers(wide),
      icon: const Icon(Icons.people_outline, size: 18),
    );
  }

  void syncPresence([String? choice, String? visibility]) {
    final token = api.token;
    sending = sending.then((_) async {
      if (!mounted || !signed || api.token != token) return;
      try {
        final v = await api
            .presence(mode: choice, idle: idle, audience: visibility)
            .timeout(const Duration(seconds: 10));
        if (!mounted || !signed || api.token != token) return;
        if (!modes.containsKey(v['mode'])) throw const FormatException();
        final wasQuiet = quiet;
        audience.value = v['audience'] as String?;
        setState(() {
          mode = v['mode'];
          members = (v['members'] as List?)?.whereType<Map>().toList();
        });
        if (quiet != wasQuiet) drawTray();
      } catch (_) {
        final ctx = nav.currentState?.overlay?.context;
        if (mounted && signed && api.token == token) {
          setState(() => members = null);
        }
        if ((choice != null || visibility != null) &&
            mounted &&
            signed &&
            api.token == token &&
            ctx != null &&
            ctx.mounted) {
          ScaffoldMessenger.of(ctx).showSnackBar(
            SnackBar(
              content: Text(
                visibility == null
                    ? 'Status change unconfirmed. Try again.'
                    : 'Game visibility change unconfirmed. Try again.',
              ),
            ),
          );
        }
      }
    });
  }

  void chooseStatus(String next) {
    if (profileMenu.isOpen) profileMenu.close();
    activity();
    syncPresence(next);
  }

  final PilotUpdater updater =
      ReleaseUpdater.fromEnvironment() ?? const PilotUpdater();
  final pendingUpdate = ValueNotifier<int?>(null);
  Timer? updatePoll;
  bool managed = false;
  Future<void> readBuild() async {
    try {
      if (!updater.stable && !await File(updater.launcher).exists()) return;
      final data = await updater.builds();
      if (!mounted || (!updater.stable && !updater.installed(data))) return;
      managed = true;
      pendingUpdate.value = data.pending;
    } catch (_) {
      // Unmanaged installations keep their original preferences.
    }
  }

  Widget settingsIcon(double size) => ValueListenableBuilder<int?>(
    valueListenable: pendingUpdate,
    builder: (_, build, icon) => Badge(
      isLabelVisible: build != null,
      backgroundColor: const Color(0xff70e5d3),
      child: build == null
          ? icon!
          : Semantics(label: 'App update ready', child: icon),
    ),
    child: Icon(Icons.settings_outlined, size: size),
  );

  Future<void> quitCommunity() async {
    await calls.leave();
    if (widget.useTray && await trayAvailable()) await trayManager.destroy();
    await windowManager.destroy();
  }

  Future<void> preferences([int start = 0]) async {
    if (profileMenu.isOpen) profileMenu.close();
    if ((Platform.isLinux || updater.stable) && widget.useTray && !managed) {
      await readBuild();
    }
    if (!mounted) return;
    if (user == null) await loadUser();
    if (!mounted || !signed) return;
    final ctx = nav.currentState!.overlay!.context;
    if (!ctx.mounted) return;
    if (user == null) {
      ScaffoldMessenger.of(ctx).showSnackBar(
        const SnackBar(content: Text('Profile unavailable. Try again.')),
      );
      return;
    }
    await showDialog<void>(
      context: ctx,
      builder: (_) => Preferences(
        updates: !managed
            ? null
            : ListenableBuilder(
                listenable: calls,
                builder: (_, _) => UpdatePanel(
                  updater: updater,
                  inCall: () => calls.session != null,
                  quit: quitCommunity,
                  onBuild: (build) {
                    if (mounted) pendingUpdate.value = build.pending;
                  },
                ),
              ),
        audience: audience,
        changeAudience: (v) => syncPresence(null, v),
        api: api,
        user: user!,
        start: start,
        saved: (a) => setState(() => user = a),
        dnd: mode == 'dnd',
        silenced: silenced,
        setSilenced: (v) {
          setState(() => silenced = v);
          widget.prefs.setBool('quiet', v);
          drawTray();
        },
      ),
    );
  }

  void toggleProfile() =>
      profileMenu.isOpen ? profileMenu.close() : profileMenu.open();
  Widget statusDot(String value, {double size = 14}) {
    final m = modes[value]!;
    return Icon(m.$2, size: size, color: m.$3);
  }

  final profileMenu = MenuController();
  Widget profileBar(double width) {
    final me = user;
    Widget action(
      IconData icon,
      String label,
      VoidCallback run, {
      bool danger = false,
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
        if (me != null)
          SizedBox(
            width: width - 16,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(
                  height: 80,
                  child: Stack(
                    children: [
                      Container(
                        height: 50,
                        decoration: const BoxDecoration(
                          gradient: LinearGradient(
                            colors: [Color(0xff20475c), Color(0xff16867f)],
                          ),
                          borderRadius: BorderRadius.vertical(
                            top: Radius.circular(10),
                          ),
                        ),
                      ),
                      Positioned(
                        left: 12,
                        bottom: 0,
                        child: Container(
                          padding: const EdgeInsets.all(4),
                          decoration: const BoxDecoration(
                            shape: BoxShape.circle,
                            color: Color(0xff131f2a),
                          ),
                          child: AccountAvatar(api: api, account: me, size: 54),
                        ),
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 6, 12, 0),
                  child: Text(
                    me.displayName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 16,
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 0, 12, 6),
                  child: Text(
                    handleFor(me),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Color(0xffadbed0),
                      fontSize: 12,
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  child: DropdownButtonHideUnderline(
                    child: DropdownButton<String>(
                      key: const ValueKey('presence-picker'),
                      isExpanded: true,
                      isDense: true,
                      itemHeight: 48,
                      value: mode,
                      onChanged: (value) => chooseStatus(value!),
                      selectedItemBuilder: (_) => [
                        for (final k in modes.keys)
                          Row(
                            children: [
                              statusDot(k == mode ? effective : k),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  k == mode && idle && mode == 'online'
                                      ? 'Away (automatic)'
                                      : modes[k]!.$1,
                                  style: const TextStyle(fontSize: 13),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                      ],
                      items: [
                        for (final k in modes.keys)
                          DropdownMenuItem(
                            value: k,
                            child: Row(
                              children: [
                                statusDot(k),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    modes[k]!.$1,
                                    style: const TextStyle(fontSize: 13),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
                const Divider(height: 16, indent: 12, endIndent: 12),
              ],
            ),
          ),
        action(
          Icons.manage_accounts_outlined,
          'Edit profile',
          () => preferences(1),
        ),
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
        color: const Color(0xff131f2a),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(9, 8, 6, 8),
          child: Row(
            children: [
              Expanded(
                child: Tooltip(
                  message: 'My profile',
                  child: InkWell(
                    onTap: toggleProfile,
                    borderRadius: BorderRadius.circular(8),
                    child: Row(
                      children: [
                        if (me == null)
                          const Icon(Icons.account_circle_outlined, size: 32)
                        else
                          Stack(
                            clipBehavior: Clip.none,
                            children: [
                              AccountAvatar(api: api, account: me, size: 34),
                              Positioned(
                                right: -2,
                                bottom: -2,
                                child: Tooltip(
                                  message: modes[effective]!.$1,
                                  child: Container(
                                    padding: const EdgeInsets.all(2),
                                    decoration: const BoxDecoration(
                                      shape: BoxShape.circle,
                                      color: Color(0xff131f2a),
                                    ),
                                    child: statusDot(effective, size: 12),
                                  ),
                                ),
                              ),
                            ],
                          ),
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
                tooltip: 'Preferences',
                icon: settingsIcon(19),
                onPressed: () => preferences(),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<List<CatalogItem>>? titles;
  CatalogItem? game;
  String get gameKey => 'games.${user?.id}';
  Set<String> get pinned =>
      (widget.prefs.getStringList(gameKey) ?? const <String>[]).toSet();
  bool hasCommunity(CatalogItem item) =>
      item.isTitle &&
      item.verseUrl.startsWith('https://verse.openpak.org/communities/');

  Widget gameCover(CatalogItem title) {
    const fallback = Icon(Icons.sports_esports_outlined, size: 18);
    if (!title.artUrl.startsWith('/') || title.artUrl.startsWith('//')) {
      return fallback;
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(4),
      child: Image.network(
        api.absolute(title.artUrl),
        width: 20,
        height: 20,
        fit: BoxFit.cover,
        cacheWidth: 64,
        errorBuilder: (_, _, _) => fallback,
      ),
    );
  }

  String get platformKey => 'platforms.${user?.id}';
  Set<String> get platforms =>
      (widget.prefs.getStringList(platformKey) ?? const <String>[]).toSet();
  Future<void> editPlatforms(BuildContext ctx, List<Map> rooms) async {
    final key = platformKey;
    final chosen = platforms;
    final saved = await showDialog<bool>(
      context: ctx,
      builder: (dialog) => StatefulBuilder(
        builder: (context, change) => AlertDialog(
          title: const Text('Choose platforms'),
          insetPadding: const EdgeInsets.all(14),
          contentPadding: const EdgeInsets.fromLTRB(18, 12, 18, 0),
          content: SizedBox(
            width: 360,
            child: ListView(
              shrinkWrap: true,
              children: [
                for (final room in rooms)
                  CheckboxListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text('# ${room['name']}'),
                    value: chosen.contains(room['name']),
                    onChanged: (v) => change(() {
                      if (v == true) {
                        chosen.add(room['name']);
                      } else {
                        chosen.remove(room['name']);
                      }
                    }),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialog, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialog, true),
              child: Text('Save (${chosen.length})'),
            ),
          ],
        ),
      ),
    );
    if (!mounted || saved != true || key != platformKey) return;
    await widget.prefs.setStringList(key, chosen.toList());
    if (mounted && key == platformKey) {
      setState(() {
        collapsed.remove('Platforms');
      });
    }
  }

  Future<void> editGames(BuildContext ctx) async {
    final key = gameKey;
    final chosen = pinned;
    var filter = '';
    final saved = await showDialog<bool>(
      context: ctx,
      builder: (dialog) => StatefulBuilder(
        builder: (context, change) => AlertDialog(
          title: const Text('Choose game communities'),
          insetPadding: const EdgeInsets.all(14),
          contentPadding: const EdgeInsets.fromLTRB(18, 12, 18, 0),
          content: SizedBox(
            width: 430,
            height: 420,
            child: Column(
              children: [
                TextField(
                  autofocus: true,
                  decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.search),
                    hintText: 'Search games or consoles',
                  ),
                  onChanged: (v) =>
                      change(() => filter = v.trim().toLowerCase()),
                ),
                const SizedBox(height: 8),
                Expanded(
                  child: FutureBuilder<List<CatalogItem>>(
                    future: catalogue,
                    builder: (_, state) {
                      if (!state.hasData) {
                        return const Center(child: CircularProgressIndicator());
                      }
                      final all = state.data!.where(hasCommunity).toList();
                      if (all.isEmpty) {
                        return Center(
                          child: TextButton(
                            onPressed: () => change(() => titles = null),
                            child: const Text('Reload communities'),
                          ),
                        );
                      }
                      final items = all
                          .where(
                            (item) => '${item.name} ${item.console}'
                                .toLowerCase()
                                .contains(filter),
                          )
                          .toList();
                      if (items.isEmpty) {
                        return const Center(child: Text('No matches'));
                      }
                      return ListView.builder(
                        key: ValueKey(filter),
                        itemCount: items.length,
                        itemBuilder: (_, i) {
                          final t = items[i];
                          final value = t.verseUrl;
                          return CheckboxListTile(
                            dense: true,
                            contentPadding: EdgeInsets.zero,
                            secondary: gameCover(t),
                            title: Text(t.name),
                            subtitle: Text(t.console),
                            value: chosen.contains(value),
                            onChanged: (v) => change(() {
                              if (v == true) {
                                chosen.add(value);
                              } else {
                                chosen.remove(value);
                              }
                            }),
                          );
                        },
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialog, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialog, true),
              child: Text('Save (${chosen.length})'),
            ),
          ],
        ),
      ),
    );
    if (!mounted || saved != true || key != gameKey) return;
    await widget.prefs.setStringList(key, chosen.toList());
    if (mounted && key == gameKey) {
      setState(() {
        collapsed.remove('Games');
      });
    }
  }

  Future<List<CatalogItem>> get catalogue =>
      titles ??= api.requests().catchError((Object _) => <CatalogItem>[]);
  final commands = StreamController<String>.broadcast();
  Timer? timer;
  bool ready = false, signed = false, hidden = false;
  int count = 0;
  OpenPakApi get api => widget.api;
  @override
  void initState() {
    super.initState();
    api.onUnauthorized = () => endSession(false);
    silenced = widget.prefs.getBool('quiet') ?? false;
    HardwareKeyboard.instance.addHandler(keyActivity);
    restore();
    if (widget.useTray) initTray();
    if ((Platform.isLinux || updater.stable) && widget.useTray) {
      if (updater case final ReleaseUpdater release) {
        WidgetsBinding.instance.addPostFrameCallback((_) async {
          try {
            await release.request('ready');
            await readBuild();
          } catch (_) {
            // A standalone client remains usable when its launcher exits.
          }
        });
      } else {
        readBuild();
      }
      updatePoll = Timer.periodic(
        const Duration(minutes: 1),
        (_) => readBuild(),
      );
    }
  }

  Future<void> restore() async {
    final token = await widget.session.read();
    if (!mounted) return;
    api.token = token;
    setState(() {
      ready = true;
      signed = token != null;
    });
    if (signed) {
      loadUser();
      startPresence();
    }
  }

  Future<void> loggedIn(String token) async {
    try {
      await widget.session.write(token);
    } catch (_) {
      await widget.session.clear();
    }
    if (mounted) {
      setState(() => signed = true);
      startPresence();
      loadUser();
    }
  }

  Future<void> endSession(bool revoke) async {
    if (!mounted || !signed) return;
    heartbeat?.cancel();
    idleTimer?.cancel();
    stopInbox();
    LiveChanges.of(api).stop();
    unawaited(calls.leave());
    idle = false;
    mode = 'online';
    nav.currentState?.popUntil((route) => route.isFirst);
    setState(() {
      signed = false;
      lobbyPulse = LobbyPulse();
      jump = null;
      user = null;
      members = null;
      popup = false;
      audience.value = null;
      section = null;
      collapsed.clear();
      titles = null;
      game = null;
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
    calls.addListener(_trayVoice);
    windowManager.addListener(this);
    await drawTray();
    await windowManager.setPreventClose(true);
    timer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (hidden && signed) commands.add('refresh');
    });
  }

  (bool, bool, bool)? _lastVoice;
  void _trayVoice() {
    final session = calls.session;
    final next = (
      session != null && session.failure == null,
      session?.microphoneMuted ?? false,
      session?.deafened ?? false,
    );
    if (_lastVoice == next) return;
    _lastVoice = next;
    unawaited(drawTray());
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
          MenuItem(
            key: 'messages',
            label: dmCount == 0 ? 'DMs' : 'DMs ($dmCount)',
          ),
          MenuItem(key: 'help', label: 'Help'),
          if (calls.session != null && calls.session!.failure == null) ...[
            MenuItem.separator(),
            MenuItem(key: 'voice', label: 'Return to voice'),
            MenuItem(
              key: 'voice-mute',
              label: calls.session!.deafened
                  ? 'Unmute and undeafen'
                  : muted.value
                  ? 'Unmute microphone'
                  : 'Mute microphone',
            ),
            MenuItem(
              key: 'voice-deafen',
              label: calls.session!.deafened ? 'Undeafen' : 'Deafen',
            ),
            MenuItem(key: 'voice-leave', label: 'Leave voice'),
          ],
          MenuItem.separator(),
          MenuItem(key: 'read_all', label: 'Mark all as read ($count)'),
          MenuItem(
            key: 'quiet',
            label: mode == 'dnd' ? 'Turn off Do not disturb' : 'Do not disturb',
          ),
          MenuItem.separator(),
          MenuItem(key: 'quit', label: 'Quit OpenPak'),
        ],
      ),
    );
  }

  void updateBadge(int channels) {
    channelCount = channels;
    final n = channels + dmCount;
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
  void onWindowBlur() => calls.session?.holdToTalk(false);

  @override
  void onWindowMinimize() {
    calls.session?.holdToTalk(false);
    calls.session?.suspendVideo();
  }

  @override
  void onWindowClose() async {
    if (!await trayAvailable()) {
      await windowManager.destroy();
      return;
    }
    calls.session?.suspendVideo();
    calls.session?.muteForTray();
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
    if (key == 'voice-leave') {
      await calls.leave();
      return;
    }
    if (key == 'voice-deafen') {
      calls.session?.toggleDeafen();
      return;
    }
    if (key == 'voice-mute') {
      if (calls.session != null) muted.value = !muted.value;
      return;
    }
    if (key == 'quit') {
      await quitCommunity();
      return;
    }
    if (key == 'quiet') {
      if (signed) chooseStatus(mode == 'dnd' ? 'online' : 'dnd');
      return;
    }
    if (key == 'read_all') {
      if (signed) {
        commands.add('read_all');
        final token = api.token;
        final groups = unreadGroups;
        for (final peer in unreadPeers) {
          if (!mounted || !signed || api.token != token) break;
          try {
            await api.readChat(peer.peer, peer.newest.id);
          } catch (_) {
            break;
          }
        }
        for (final group in groups) {
          if (!mounted || !signed || api.token != token) break;
          try {
            await api.groupChat('read', {
              'room': group['id'],
              'through': group['latest'],
            });
          } catch (_) {
            break;
          }
        }
        scheduleInbox();
      }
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

  void openConversation(Widget conversation) {
    final session = api.drafts;
    open('messages');
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted ||
          !signed ||
          session != api.drafts ||
          section != 'messages') {
        return;
      }
      pane.currentState?.push(
        MaterialPageRoute<void>(builder: (_) => conversation),
      );
    });
  }

  Future<List<Destination>> privateDestinations() async {
    final people = api
        .friends()
        .timeout(const Duration(seconds: 6))
        .catchError((Object _) => <Friend>[]);
    final rooms = api
        .groupChat('list')
        .timeout(const Duration(seconds: 6))
        .catchError((Object _) => <String, dynamic>{});
    final names = {for (final f in await people) f.accountId: f.displayName};
    final joined = ((await rooms)['groups'] as List? ?? []).cast<Map>().where(
      (g) =>
          g['joined'] == true &&
          g['unavailable'] != true &&
          g['title'] is String,
    );
    return [
      for (final f in names.entries)
        Destination(
          f.value,
          'DM',
          Icons.chat_bubble_outline,
          () =>
              openConversation(ChatPage(api: api, peer: f.key, name: f.value)),
        ),
      for (final g in joined)
        Destination(
          g['title'],
          'Group',
          Icons.group_outlined,
          () => openConversation(
            GroupConversation(
              api: api,
              id: g['id'],
              title: g['title'],
              names: names,
            ),
          ),
        ),
    ];
  }

  Widget contentPane(Widget channel, Widget calendar) {
    final key = section;
    final page = switch (key) {
      'friends' => FriendsDirectory(api: api),
      'voice' => VoicePage(api: api, desktop: true, microphoneMuted: muted),
      'messages' => ConversationsPage(api: api),
      'mentions' => MentionsPage(api: api),
      'help' => SupportPage(api: api),
      'calendar' => calendar,
      'lobbies' => Lobbies(api: api, catalogue: catalogue, pulse: lobbyPulse),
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
    final navigator = Navigator(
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
    return Builder(
      builder: (ctx) {
        final wide = MediaQuery.sizeOf(ctx).width >= memberBreakpoint;
        final visible = wide ? docked : popup;
        final panel = MemberPanel(
          api: api,
          me: user?.id,
          members: members,
          close: () => toggleMembers(wide),
        );
        return Stack(
          fit: StackFit.expand,
          children: [
            Padding(
              padding: EdgeInsets.only(right: wide && visible ? 192 : 0),
              child: navigator,
            ),
            if (!wide && visible)
              ModalBarrier(
                color: Colors.black38,
                dismissible: true,
                onDismiss: () => toggleMembers(false),
              ),
            if (visible)
              Align(
                alignment: Alignment.centerRight,
                child: SizedBox(width: 192, child: panel),
              ),
          ],
        );
      },
    );
  }

  @override
  void dispose() {
    HardwareKeyboard.instance.removeHandler(keyActivity);
    heartbeat?.cancel();
    idleTimer?.cancel();
    stopInbox();
    api.onUnauthorized = null;
    timer?.cancel();
    updatePoll?.cancel();
    pendingUpdate.dispose();
    commands.close();
    calls.dispose();
    muted.dispose();
    audience.dispose();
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
      'help' || 'ayuda' || 'ajuda' => 'Troubleshooting',
      'development' || 'bugs' || 'suggestions' => 'Development',
      'staff' => 'Staff',
      _ => category == 'support' ? 'Troubleshooting' : 'Community',
    };
  }

  Widget sidebar(
    BuildContext context,
    List<Map> channels,
    String current,
    ValueChanged<String> select, {
    bool drawer = false,
  }) {
    if (!drawer) {
      jump = () async {
        if (!context.mounted || ModalRoute.of(context)?.isCurrent != true) {
          return;
        }
        final session = api.drafts;
        final contacts = privateDestinations();
        final result = await showDialog<Destination>(
          context: context,
          builder: (_) => QuickSwitcher(
            contacts: contacts,
            items: [
              for (final page in [
                ('Friends', 'friends', Icons.people_outline),
                ('DMs', 'messages', Icons.forum_outlined),
                ('Mentions', 'mentions', Icons.alternate_email),
                ('Calendar', 'calendar', Icons.calendar_month_outlined),
                ('Game reports', 'votes', Icons.how_to_vote_outlined),
                ('Lobbies', 'lobbies', Icons.groups_outlined),
                ('Voice channels', 'voice', Icons.volume_up_outlined),
                ('Help & tickets', 'help', Icons.support_agent),
              ])
                Destination(page.$1, 'Page', page.$3, () => open(page.$2)),
              for (final c in channels)
                Destination(
                  c['name'] == 'staff' ? 'staff-chat' : c['name'],
                  groupFor(c),
                  c['private'] == true ? Icons.lock_outline : Icons.tag,
                  () => select(c['name']),
                ),
            ],
            games: catalogue.then(
              (titles) => [
                for (final t in titles.where(hasCommunity))
                  Destination(
                    t.name,
                    t.console,
                    Icons.sports_esports_outlined,
                    () {
                      game = t;
                      open('verse/${t.id}');
                    },
                  ),
              ],
            ),
          ),
        );
        if (context.mounted && signed && session == api.drafts) result?.open();
      };
    }
    const accent = Color(0xff70e5d3);
    const logo = Image(
      image: AssetImage('assets/openpak.png'),
      width: 26,
      height: 26,
    );
    final narrow = MediaQuery.sizeOf(context).width < 560;
    if (!drawer && (narrow || rail)) {
      return Material(
        color: const Color(0xff0d151e),
        child: SizedBox(
          width: 54,
          child: _SidebarScroll(
            children: [
              CommunityHeader(
                key: const ValueKey('brand-header'),
                child: Center(
                  child: narrow
                      ? IconButton(
                          tooltip: 'Updates',
                          icon: logo,
                          onPressed: () => select('updates'),
                        )
                      : railButton(),
                ),
              ),

              if (!narrow)
                IconButton(
                  tooltip: 'Updates',
                  icon: logo,
                  onPressed: () => select('updates'),
                ),
              memberButton(context),
              IconButton(
                style: IconButton.styleFrom(
                  minimumSize: const Size.square(36),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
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
                'mentions': Icons.alternate_email,
                'voice': Icons.headset_mic_outlined,
                'calendar': Icons.calendar_month_outlined,
                'lobbies': Icons.groups_outlined,
                'votes': Icons.how_to_vote_outlined,
                'help': Icons.help_outline,
              }.entries)
                IconButton(
                  style: IconButton.styleFrom(
                    minimumSize: const Size.square(36),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  tooltip: const {
                    'friends': 'Friends',
                    'messages': 'DMs',
                    'mentions': 'Mentions',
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
                style: IconButton.styleFrom(
                  minimumSize: const Size.square(36),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                tooltip: 'Preferences',
                icon: settingsIcon(19),
                onPressed: () => preferences(),
              ),
              IconButton(
                style: IconButton.styleFrom(
                  minimumSize: const Size.square(36),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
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
      int badge = 0,
      bool followed = false,
      bool silenced = false,
      Widget? cover,
    }) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 1),
      child: Material(
        color: active ? accent.withValues(alpha: .09) : Colors.transparent,
        borderRadius: BorderRadius.circular(8),
        child: InkWell(
          onTap: action,
          borderRadius: BorderRadius.circular(8),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            child: Row(
              children: [
                cover ??
                    Icon(
                      icon,
                      size: 16,
                      color: active ? accent : const Color(0xff9aa9bd),
                    ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    name,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: active || unread
                          ? FontWeight.w700
                          : FontWeight.w500,
                      color: active || unread
                          ? Colors.white
                          : const Color(0xffb3bfce),
                    ),
                  ),
                ),
                if (silenced)
                  const Icon(Icons.notifications_off_outlined, size: 15),
                if (followed)
                  const Icon(Icons.star_rounded, size: 15, color: accent),
                if (badge > 0)
                  Badge.count(
                    count: badge,
                    backgroundColor: accent,
                    textColor: Colors.black,
                  )
                else if (unread)
                  const Icon(Icons.circle, size: 8, color: accent),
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
        'Games',
        'Platforms',
        'Voice channels',
        'Troubleshooting',
        'Development',
        'Staff',
      ])
        g: <Map>[],
    };
    for (final c in channels) {
      if (!const {'updates', 'rules', 'status'}.contains(c['name'])) {
        (groups[groupFor(c)] ??= []).add(c);
      }
    }
    const staffOrder = ['staff', 'tickets', 'alerts', 'logs', 'moderation'];
    groups['Staff']!.sort(
      (a, b) => staffOrder
          .indexOf(a['name'])
          .compareTo(staffOrder.indexOf(b['name'])),
    );
    groups['Troubleshooting']!.sort(
      (a, b) => ['help', 'ayuda', 'ajuda']
          .indexOf(a['name'])
          .compareTo(['help', 'ayuda', 'ajuda'].indexOf(b['name'])),
    );
    return SizedBox(
      width: MediaQuery.sizeOf(context).width < 700 && !drawer ? 190 : 234,
      child: Material(
        color: const Color(0xff0d151e),
        child: SafeArea(
          child: _SidebarScroll(
            footer: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Divider(height: 1),
                profileBar(
                  MediaQuery.sizeOf(context).width < 700 && !drawer ? 190 : 234,
                ),
              ],
            ),
            children: [
              CommunityHeader(
                key: ValueKey("brand-header"),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 0, 6, 0),
                  child: Row(
                    children: [
                      if (drawer)
                        logo
                      else
                        Tooltip(
                          message: Platform.isMacOS
                              ? 'Quick switcher (⌘ K)'
                              : 'Quick switcher (Ctrl K)',
                          child: InkWell(onTap: jump, child: logo),
                        ),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Align(
                          alignment: Alignment.centerLeft,
                          child: FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(
                              'OpenPak',
                              style: TextStyle(
                                fontWeight: FontWeight.w600,
                                fontSize: 14,
                              ),
                            ),
                          ),
                        ),
                      ),
                      if (!drawer) railButton(),
                      if (!drawer) memberButton(context),
                      IconButton(
                        style: IconButton.styleFrom(
                          minimumSize: const Size.square(30),
                          padding: EdgeInsets.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        tooltip: expanded
                            ? 'Collapse shortcuts'
                            : 'Expand shortcuts',
                        icon: Icon(
                          expanded ? Icons.expand_less : Icons.expand_more,
                          size: 19,
                        ),
                        onPressed: () => setState(() {
                          widget.prefs.setBool(
                            'shortcuts.${user?.id}',
                            !expanded,
                          );
                        }),
                      ),
                    ],
                  ),
                ),
              ),
              if (expanded)
                Padding(
                  padding: const EdgeInsets.fromLTRB(10, 6, 10, 0),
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
                        Icons.open_in_new,
                        'Fluxer',
                        () => openExternalUrl(Uri.parse(communitySite.url)),
                      ),
                      link(
                        Icons.forum_outlined,
                        'DMs',
                        () => open('messages'),
                        active: section == 'messages',
                        unread: dmCount > 0,
                        badge: dmCount,
                      ),
                      link(
                        Icons.alternate_email,
                        'Mentions',
                        () => open('mentions'),
                        active: section == 'mentions',
                        unread: hasMentions,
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
                      ValueListenableBuilder<int>(
                        valueListenable: lobbyPulse,
                        builder: (_, count, _) => link(
                          Icons.groups_outlined,
                          'Lobbies',
                          () => open('lobbies'),
                          badge: count,
                          active: section == 'lobbies',
                        ),
                      ),
                      if (channels.any((c) => c['name'] == 'rules'))
                        link(
                          Icons.rule,
                          'Rules',
                          () => select('rules'),
                          active: current == 'rules',
                        ),
                      if (channels.any((c) => c['name'] == 'status'))
                        link(
                          Icons.monitor_heart_outlined,
                          'Status',
                          () => select('status'),
                          active: current == 'status',
                        ),
                      const Divider(height: 12),
                    ],
                  ),
                ),

              StatefulBuilder(
                builder: (ctx, update) => Padding(
                  padding: const EdgeInsets.fromLTRB(10, 0, 10, 10),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (final g in groups.entries)
                        if (g.key == 'Games' ||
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
                                  if (g.value.isNotEmpty &&
                                      g.value.first['notification_group'] ==
                                          g.key)
                                    IconButton(
                                      tooltip:
                                          "${g.value.first['category_muted'] == true ? 'Unmute' : 'Mute'} ${g.key}",
                                      padding: EdgeInsets.zero,
                                      constraints:
                                          const BoxConstraints.tightFor(
                                            width: 26,
                                            height: 26,
                                          ),
                                      onPressed: () => commands.add(
                                        "${g.value.first['category_muted'] == true ? 'unmute' : 'mute'}/${g.value.first['name']}",
                                      ),
                                      icon: Icon(
                                        g.value.first['category_muted'] == true
                                            ? Icons.notifications_off_outlined
                                            : Icons.notifications_none,
                                        size: 15,
                                      ),
                                    ),
                                  if (g.key == 'Platforms')
                                    IconButton(
                                      tooltip: 'Choose platforms',
                                      onPressed: () =>
                                          editPlatforms(ctx, g.value),
                                      padding: EdgeInsets.zero,
                                      constraints:
                                          const BoxConstraints.tightFor(
                                            width: 30,
                                            height: 26,
                                          ),
                                      icon: const Icon(Icons.add, size: 18),
                                    ),
                                  if (g.key == 'Games')
                                    IconButton(
                                      tooltip: 'Choose game communities',
                                      onPressed: () => editGames(ctx),
                                      padding: EdgeInsets.zero,
                                      constraints:
                                          const BoxConstraints.tightFor(
                                            width: 30,
                                            height: 26,
                                          ),
                                      icon: const Icon(Icons.add, size: 18),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          if (g.key == 'Voice channels' &&
                              !collapsed.contains(g.key))
                            link(
                              Icons.volume_up_outlined,
                              'Voice rooms',
                              () => open('voice'),
                              active: section == 'voice',
                            ),
                          if (g.key == 'Games' &&
                              !collapsed.contains(g.key) &&
                              pinned.isNotEmpty)
                            FutureBuilder<List<CatalogItem>>(
                              future: catalogue,
                              builder: (_, state) {
                                final selected = pinned;
                                final items = <String, CatalogItem>{
                                  for (final t in state.data ?? <CatalogItem>[])
                                    if (hasCommunity(t) &&
                                        selected.contains(t.verseUrl))
                                      t.verseUrl: t,
                                };
                                return Column(
                                  children: [
                                    for (final title in items.values)
                                      Tooltip(
                                        message:
                                            '${title.name} · ${title.console}',
                                        child: link(
                                          Icons.sports_esports_outlined,
                                          title.name,
                                          () {
                                            game = title;
                                            open('verse/${title.id}');
                                          },
                                          cover: gameCover(title),
                                          active:
                                              section == 'verse/${title.id}',
                                        ),
                                      ),
                                  ],
                                );
                              },
                            ),
                          for (final c in g.value.where(
                            (room) =>
                                g.key != "Platforms" ||
                                platforms.contains(room["name"]),
                          ))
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
                                () => select(c['name']),
                                active: current == c['name'],
                                unread:
                                    c['unread'] == true && c['muted'] != true,
                                silenced: c['muted'] == true,
                                followed: c['following'] == true,
                              ),
                        ],
                    ],
                  ),
                ),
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
    builder: (_, child) => Listener(
      onPointerDown: (_) => activity(),
      onPointerHover: (_) => activity(),
      onPointerMove: (_) => activity(),
      onPointerSignal: (_) => activity(),
      child: DesktopChrome(
        child: VoiceStrip(
          incoming: signed
              ? IncomingCall(api: api, calls: calls, quiet: quiet)
              : null,
          controller: calls,
          open: () => open('voice'),
          child: child!,
        ),
      ),
    ),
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
            onShowSupport: () => open('help'),
            onShowChannel: () => setState(() => section = null),
            contentPane: contentPane,
            commands: commands.stream,
            onUnread: updateBadge,
          )
        : Login(api: api, done: loggedIn),
  );
}

class _SidebarScroll extends StatelessWidget {
  const _SidebarScroll({required this.children, this.footer});
  final List<Widget> children;
  final Widget? footer;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (_, constraints) => SingleChildScrollView(
      key: const ValueKey('navigation-scroll'),
      primary: false,
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: constraints.maxHeight),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Column(mainAxisSize: MainAxisSize.min, children: children),
            if (footer != null) footer!,
          ],
        ),
      ),
    ),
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
