import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:tray_manager/tray_manager.dart';
import 'package:window_manager/window_manager.dart';
import 'shared/api.dart';
import 'shared/chat_page.dart';
import 'shared/community_page.dart';
import 'shared/l10n.dart';
import 'shared/pakka_page.dart';
import 'shared/session.dart';
import 'shared/support_page.dart';
import 'shared/theme.dart';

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
  }

  Future<void> loggedIn(String token) async {
    try {
      await widget.session.write(token);
    } catch (_) {
      await widget.session.clear();
    }
    if (mounted) setState(() => signed = true);
  }

  Future<void> endSession(bool revoke) async {
    if (!mounted || !signed) return;
    nav.currentState?.popUntil((route) => route.isFirst);
    setState(() {
      signed = false;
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
          MenuItem(key: 'updates', label: 'Pakka Updates'),
          MenuItem(key: 'messages', label: 'Messages'),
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
    final n = nav.currentState!;
    n.popUntil((r) => r.isFirst);
    if (key == 'updates') {
      commands.add('updates');
      return;
    }
    final page = switch (key) {
      'messages' => ConversationsPage(api: api),
      'help' => SupportPage(api: api),
      'votes' => GameResults(api: api),
      _ => null,
    };
    if (page != null) n.push(MaterialPageRoute(builder: (_) => page));
  }

  @override
  void dispose() {
    api.onUnauthorized = null;
    timer?.cancel();
    commands.close();
    if (widget.useTray) {
      trayManager.removeListener(this);
      windowManager.removeListener(this);
    }
    super.dispose();
  }

  Widget sidebar(
    BuildContext context,
    List<Map> channels,
    String current,
    ValueChanged<String> select,
  ) {
    if (MediaQuery.sizeOf(context).width < 760) {
      return Material(
        color: const Color(0xff10161e),
        child: SizedBox(
          width: 54,
          child: SafeArea(
            child: ListView(
              padding: const EdgeInsets.symmetric(vertical: 10),
              children: [
                IconButton(
                  tooltip: 'Pakka Updates',
                  icon: const PakkaAvatar(),
                  onPressed: () => select('updates'),
                ),
                PopupMenuButton<String>(
                  tooltip: 'Channels',
                  icon: const Icon(Icons.tag),
                  onSelected: select,
                  itemBuilder: (_) => [
                    for (final c in channels)
                      PopupMenuItem(
                        value: c['name'] as String,
                        child: Text(
                          "${c['private'] == true ? '🔒 ' : '# '}${c['name']}${c['unread'] == true && c['muted'] != true ? ' •' : ''}",
                        ),
                      ),
                  ],
                ),
                IconButton(
                  tooltip: 'Messages',
                  onPressed: () => open('messages'),
                  icon: const Icon(Icons.forum_outlined),
                ),
                IconButton(
                  tooltip: 'Game reports',
                  onPressed: () => open('votes'),
                  icon: const Icon(Icons.how_to_vote_outlined),
                ),
                IconButton(
                  tooltip: 'Help & tickets',
                  onPressed: () => open('help'),
                  icon: const Icon(Icons.help_outline),
                ),
                IconButton(
                  tooltip: 'Sign out',
                  onPressed: () => endSession(true),
                  icon: const Icon(Icons.logout),
                ),
              ],
            ),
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
    }) => ListTile(
      dense: true,
      selected: active,
      selectedTileColor: const Color(0xff174744),
      selectedColor: const Color(0xff7ef4dc),
      textColor: const Color(0xffd0d5df),
      iconColor: const Color(0xffa5b1be),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      leading: Icon(icon, size: 19),
      title: Text(name, overflow: TextOverflow.ellipsis),
      trailing: unread
          ? const Icon(Icons.circle, size: 8, color: Color(0xff66e8cf))
          : null,
      onTap: action,
    );
    return SizedBox(
      width: 240,
      child: Material(
        color: const Color(0xff10161e),
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 18, 12, 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Padding(
                  padding: EdgeInsets.only(left: 12, bottom: 22),
                  child: Row(
                    children: [
                      PakkaAvatar(size: 42),
                      SizedBox(width: 12),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'OpenPak',
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w800,
                              color: Colors.white,
                            ),
                          ),
                          Text(
                            'Community',
                            style: TextStyle(color: Color(0xff64dec5)),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                link(
                  Icons.campaign_outlined,
                  'Pakka Updates',
                  () => select('updates'),
                  active: current == 'updates',
                ),
                link(Icons.forum_outlined, 'Messages', () => open('messages')),
                link(
                  Icons.how_to_vote_outlined,
                  'Game reports',
                  () => open('votes'),
                ),
                const Divider(height: 24, color: Color(0xff2b3542)),
                Expanded(
                  child: ListView(
                    children: [
                      for (final group
                          in channels
                              .where((c) => c['name'] != 'updates')
                              .map((c) => c['category'] ?? 'Community')
                              .toSet()) ...[
                        Padding(
                          padding: const EdgeInsets.fromLTRB(14, 15, 0, 6),
                          child: Text(
                            group.toString().toUpperCase(),
                            style: const TextStyle(
                              letterSpacing: 1.6,
                              fontSize: 11,
                              color: Color(0xff899aae),
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                        for (final c in channels.where(
                          (c) =>
                              c['name'] != 'updates' &&
                              (c['category'] ?? 'Community') == group,
                        ))
                          link(
                            c['private'] == true
                                ? Icons.lock_outline
                                : Icons.tag,
                            c['name'],
                            () => select(c['name']),
                            active: current == c['name'],
                            unread: c['unread'] == true && c['muted'] != true,
                          ),
                      ],
                    ],
                  ),
                ),
                const Divider(color: Color(0xff2b3542)),
                link(Icons.help_outline, 'Help & tickets', () => open('help')),
                link(Icons.logout, 'Sign out', () => endSession(true)),
              ],
            ),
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
    darkTheme: openPakDark(),
    themeMode: ThemeMode.dark,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: !ready
        ? const Scaffold(body: Center(child: CircularProgressIndicator()))
        : signed
        ? CommunityPage(
            api: api,
            sidebar: (channels, current, select) => Builder(
              builder: (context) => sidebar(context, channels, current, select),
            ),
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
                        PakkaAvatar(size: 64),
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
