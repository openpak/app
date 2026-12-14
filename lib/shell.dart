import 'package:flutter/material.dart';

import 'account_page.dart';
import 'api.dart';
import 'friends_page.dart';
import 'invitations_page.dart';
import 'l10n.dart';
import 'rewards_glance.dart';
import 'saves_page.dart';
import 'theme.dart';
import 'titles_page.dart';

/// The signed-in app: five destinations, each owning its own loading and
/// refresh. Pages are kept alive so switching tabs does not refetch.
class Shell extends StatefulWidget {
  const Shell({super.key, required this.api, required this.onSignedOut});
  final OpenPakApi api;
  final Future<void> Function() onSignedOut;

  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int _index = 0;
  final _glance = RewardsGlance();
  late final List<Widget> _pages = [
    FriendsPage(api: widget.api),
    InvitationsPage(api: widget.api),
    TitlesPage(api: widget.api),
    SavesPage(api: widget.api),
    AccountPage(
      api: widget.api,
      onSignedOut: widget.onSignedOut,
      glance: _glance,
      onOpenSaves: () => setState(() => _index = 3),
    ),
  ];

  @override
  void initState() {
    super.initState();
    _glance.load(
      widget.api,
    ); // the Account tab's count is known from the first screen, not after a visit
  }

  @override
  void dispose() {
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
      body: IndexedStack(index: _index, children: _pages),
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: tokensOf(context).line)),
        ),
        // Five labels in 390px: past 1.15× "Einladungen" breaks mid-word, so
        // the bar stops growing there, as system tab bars do.
        child: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.15,
          child: NavigationBar(
            selectedIndex: _index,
            onDestinationSelected: (i) => setState(() => _index = i),
            destinations: [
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
      ),
    );
  }
}
