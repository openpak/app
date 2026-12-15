import 'package:flutter/material.dart';
import 'dashboard.dart';
import 'call_history.dart';

import 'account_page.dart';
import 'api.dart';
import 'friends_page.dart';
import 'invitations_page.dart';
import 'l10n.dart';
import 'rewards_glance.dart';
import 'saves_page.dart';
import 'theme.dart';
import 'titles_page.dart';

/// The signed-in app: six destinations, each owning its own loading and
/// refresh. Visited pages keep their filters and refresh when selected.
class Shell extends StatefulWidget {
  const Shell({super.key, required this.api, required this.onSignedOut});
  final OpenPakApi api;
  final Future<void> Function() onSignedOut;

  @override
  State<Shell> createState() => ShellState();
}

class ShellState extends State<Shell> with WidgetsBindingObserver {
  int _index = 0;
  final _glance = RewardsGlance();
  final _home = GlobalKey<DashboardState>();
  final _friends = GlobalKey<FriendsPageState>();
  final _inbox = GlobalKey<InvitationsPageState>();
  final _titles = GlobalKey<TitlesPageState>();
  final _saves = GlobalKey<SavesPageState>();
  final _account = GlobalKey<AccountPageState>();
  final _visited = {0};
  late final List<Widget> _pages = [
    Dashboard(key: _home, api: widget.api, open: select),
    FriendsPage(key: _friends, api: widget.api),
    InvitationsPage(key: _inbox, api: widget.api),
    TitlesPage(key: _titles, api: widget.api),
    SavesPage(key: _saves, api: widget.api),
    AccountPage(
      key: _account,
      api: widget.api,
      onSignedOut: widget.onSignedOut,
      glance: _glance,
      onOpenSaves: () => select(4),
    ),
  ];

  void select(int index) {
    setState(() {
      _index = index;
      _visited.add(index);
    });
    switch (index) {
      case 0:
        _home.currentState?.reload();
      case 1:
        _friends.currentState?.reload();
      case 2:
        _inbox.currentState?.reload();
      case 3:
        _titles.currentState?.reload();
      case 4:
        _saves.currentState?.reload();
      case 5:
        _account.currentState?.reload();
    }
  }

  void openLink(Uri uri) {
    final index = destinationFor(uri);
    if (index == null) return;
    select(index);
    if (uri.host == 'calls') {
      // The authenticated live stream supplies any pending invitation.
      // A stale notification must never start a new call or answer a room.
      Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => CallHistoryPage(api: widget.api)),
      );
    }
    if (index == 3 && uri.pathSegments.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _index == 3) {
          _titles.currentState?.openLinkedTitle(uri.pathSegments.single);
        }
      });
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed &&
        ModalRoute.of(context)?.isCurrent == true) {
      select(_index);
    }
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _glance.load(
      widget.api,
    ); // the Account tab's count is known from the first screen, not after a visit
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _glance.dispose();
    super.dispose();
  }

  /// The Account tab's count of rewards ready to claim.
  Widget _countBadge(Widget icon) => ListenableBuilder(
    listenable: _glance,
    builder: (_, __) => Badge(
      isLabelVisible: _glance.ready > 0,
      label: Text('${_glance.ready}'),
      child: icon,
    ),
  );

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: [
          for (var i = 0; i < _pages.length; i++)
            _visited.contains(i) ? TickerMode(enabled: i == _index, child: _pages[i]) : const SizedBox.shrink(),
        ],
      ),
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: tokensOf(context).line)),
        ),
        child: NavigationBar(
          selectedIndex: _index,
          onDestinationSelected: select,
          labelBehavior:
              MediaQuery.sizeOf(context).width < 560 ||
                  MediaQuery.textScalerOf(context).scale(11) > 14
              ? NavigationDestinationLabelBehavior.alwaysHide
              : NavigationDestinationLabelBehavior.alwaysShow,
          destinations: [
            NavigationDestination(
              icon: const Icon(Icons.home_outlined),
              selectedIcon: const Icon(Icons.home),
              label: l.navHome,
            ),
            NavigationDestination(
              icon: Icon(Icons.people_outline),
              selectedIcon: Icon(Icons.people),
              label: l.navFriends,
            ),
            NavigationDestination(
              icon: Icon(Icons.mail_outline),
              selectedIcon: Icon(Icons.mail),
              label: l.navInvitations,
            ),
            NavigationDestination(
              icon: Icon(Icons.sports_esports_outlined),
              selectedIcon: Icon(Icons.sports_esports),
              label: l.navTitles,
            ),
            NavigationDestination(
              icon: Icon(Icons.save_outlined),
              selectedIcon: Icon(Icons.save),
              label: l.navSaves,
            ),
            NavigationDestination(
              icon: _countBadge(const Icon(Icons.person_outline)),
              selectedIcon: _countBadge(const Icon(Icons.person)),
              label: l.navAccount,
            ),
          ],
        ),
      ),
    );
  }
}

int? destinationFor(Uri uri) {
  if (uri.scheme != 'openpak' ||
      uri.userInfo.isNotEmpty ||
      uri.hasPort ||
      uri.hasQuery ||
      uri.hasFragment) {
    return null;
  }
  if (uri.host == 'titles' &&
      uri.pathSegments.length == 1 &&
      RegExp(r'^[a-zA-Z0-9_-]{1,80}$').hasMatch(uri.pathSegments.single)) {
    return 3;
  }
  if (uri.path.isNotEmpty && uri.path != '/') return null;
  return const {
    'home': 0,
    'friends': 1,
    'calls': 1,
    'invitations': 2,
    'titles': 3,
    'saves': 4,
    'profile': 5,
  }[uri.host];
}
