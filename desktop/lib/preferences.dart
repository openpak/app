import 'package:flutter/material.dart';
import 'shared/api.dart';
import 'shared/two_factor_page.dart';
import 'shared/widgets.dart';
import 'profile.dart';
import 'shared/theme.dart';

class Preferences extends StatefulWidget {
  const Preferences({
    super.key,
    required this.api,
    required this.user,
    required this.saved,
    required this.start,
    this.updates,
    required this.silenced,
    required this.setSilenced,
    required this.dnd,
    required this.audience,
    required this.changeAudience,
  });
  final OpenPakApi api;
  final Account user;
  final ValueChanged<Account> saved;
  final int start;
  final Widget? updates;
  final bool silenced, dnd;
  final ValueNotifier<String?> audience;
  final ValueChanged<String> changeAudience;
  final ValueChanged<bool> setSilenced;
  @override
  State<Preferences> createState() => _PreferencesState();
}

class _PreferencesState extends State<Preferences> {
  late final sections = [
    ('Account info', Icons.person_outline, 'email handle username'),
    ('Edit profile', Icons.edit_outlined, 'avatar display name'),
    (
      'Password & security',
      Icons.shield_outlined,
      '2fa authenticator two-factor authentication',
    ),
    ('Privacy', Icons.lock_outline, 'blocked users messages game activity'),
    ('Notifications', Icons.notifications_outlined, 'sounds mute quiet alerts'),
    if (widget.updates != null)
      (
        'App updates',
        Icons.system_update_alt,
        'automatic download linux pilot version build restart',
      ),
  ];
  late int tab = widget.start;
  late Account user = widget.user;
  late bool silenced = widget.silenced;
  String query = '';
  bool reveal = false;
  late Future<List<BlockedAccount>> blocked = widget.api.blocked();
  void select(int i) => setState(() {
    tab = i;
    reveal = false;
  });
  void saved(Account a) {
    if (!mounted) return;
    setState(() => user = a);
    widget.saved(a);
  }

  Future<void> accountAction(String title) async {
    final done = await showDialog<bool>(
      context: context,
      builder: (_) => _AccountAction(api: widget.api, title: title),
    );
    if (done == true && mounted) {
      try {
        saved(await widget.api.me());
      } catch (_) {
        if (!mounted) return;
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              title == 'Change email'
                  ? 'Check the new address for a confirmation link.'
                  : 'Account settings updated.',
            ),
          ),
        );
      }
    }
  }

  Widget identity() => Row(
    children: [
      AccountAvatar(api: widget.api, account: user, size: 40),
      const SizedBox(width: 10),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              user.displayName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            Text(
              handleFor(user),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: Color(0xff9cb2c8), fontSize: 12),
            ),
          ],
        ),
      ),
    ],
  );
  Widget line(String title, String value, {Widget? action}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 10),
    child: Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 13,
                ),
              ),
              const SizedBox(height: 4),
              SelectableText(
                value,
                style: const TextStyle(color: Color(0xffb3c5d5), fontSize: 13),
              ),
            ],
          ),
        ),
        if (action != null) action,
      ],
    ),
  );
  Widget panel() {
    if (tab == 5 && widget.updates != null) return widget.updates!;
    if (tab == 1) {
      return ProfileEditor(
        api: widget.api,
        user: user,
        saved: saved,
        embedded: true,
      );
    }
    return ListView(
      padding: const EdgeInsets.all(22),
      children: [
        if (tab == 0) ...[
          identity(),
          const Divider(height: 30),
          line(
            'Display name',
            user.displayName,
            action: TextButton(
              onPressed: () => select(1),
              child: const Text('Edit'),
            ),
          ),
          line('Handle', handleFor(user)),
          line(
            'Email',
            user.email.isEmpty
                ? 'Unavailable'
                : reveal
                ? user.email
                : '••••••••',
            action: Wrap(
              children: [
                if (user.email.isNotEmpty)
                  IconButton(
                    tooltip: reveal ? 'Hide email' : 'Reveal email',
                    icon: Icon(
                      reveal
                          ? Icons.visibility_off_outlined
                          : Icons.visibility_outlined,
                      size: 18,
                    ),
                    onPressed: () => setState(() => reveal = !reveal),
                  ),
                TextButton(
                  onPressed: () => accountAction('Change email'),
                  child: const Text('Change'),
                ),
              ],
            ),
          ),
          if (user.email.isNotEmpty)
            Text(
              user.emailVerified ? 'Email verified' : 'Verification pending',
              style: Theme.of(context).textTheme.labelSmall,
            ),
          const Divider(height: 24),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.shield_outlined),
            title: const Text('Password & security'),
            subtitle: Text(
              user.twoFactorEnabled
                  ? 'Two-factor authentication enabled'
                  : 'Two-factor authentication off',
            ),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => select(2),
          ),
        ],
        if (tab == 2) ...[
          line(
            'Password',
            'Changing your password signs out your other sessions.',
            action: TextButton(
              onPressed: () => accountAction('Change password'),
              child: const Text('Change'),
            ),
          ),
          const Divider(),
          line(
            'Two-factor authentication',
            user.twoFactorEnabled
                ? 'Enabled'
                : 'Protect your account with an authenticator app.',
            action: TextButton(
              onPressed: () => accountAction(
                user.twoFactorEnabled ? 'Disable 2FA' : 'Set up 2FA',
              ),
              child: Text(user.twoFactorEnabled ? 'Disable' : 'Set up'),
            ),
          ),
        ],
        if (tab == 3) ...[
          const Text(
            'Who can see my current game?',
            style: TextStyle(fontWeight: FontWeight.w700),
          ),
          ValueListenableBuilder<String?>(
            valueListenable: widget.audience,
            builder: (_, value, child) => DropdownButton<String>(
              value: value,
              isExpanded: true,
              disabledHint: const Text('Game visibility unavailable'),
              items: const [
                DropdownMenuItem(value: 'friends', child: Text('Friends only')),
                DropdownMenuItem(
                  value: 'community',
                  child: Text('Community members'),
                ),
                DropdownMenuItem(value: 'nobody', child: Text('Nobody')),
              ],
              onChanged: value == null
                  ? null
                  : (next) {
                      if (next != null) widget.changeAudience(next);
                    },
            ),
          ),
          const Text(
            'Your game is hidden when idle, Away, in Do Not Disturb or Invisible. Recent games on your friend profile are separate.',
          ),
          const Divider(height: 28),
          const Text(
            'Blocked accounts',
            style: TextStyle(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          const Text(
            'Blocked players cannot send you messages, invitations or friend requests.',
          ),
          const Divider(height: 28),
          FutureBuilder(
            future: blocked,
            builder: (_, state) {
              if (state.hasError) {
                return TextButton(
                  onPressed: () =>
                      setState(() => blocked = widget.api.blocked()),
                  child: const Text('Retry loading blocked accounts'),
                );
              }
              if (!state.hasData) return const LinearProgressIndicator();
              if (state.data!.isEmpty) {
                return const Text('No blocked accounts.');
              }
              return Column(
                children: [
                  for (final player in state.data!)
                    line(
                      player.displayName,
                      'Blocked',
                      action: TextButton(
                        onPressed: () async {
                          final confirm = await showDialog<bool>(
                            context: context,
                            builder: (ctx) => AlertDialog(
                              title: Text('Unblock ${player.displayName}?'),
                              actions: [
                                TextButton(
                                  onPressed: () => Navigator.pop(ctx),
                                  child: const Text('Cancel'),
                                ),
                                FilledButton(
                                  onPressed: () => Navigator.pop(ctx, true),
                                  child: const Text('Unblock'),
                                ),
                              ],
                            ),
                          );
                          if (confirm != true || !mounted) return;
                          try {
                            await widget.api.unblockAccount(player.accountId);
                            if (mounted) {
                              setState(() => blocked = widget.api.blocked());
                            }
                          } catch (_) {
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text('Could not unblock player.'),
                                ),
                              );
                            }
                          }
                        },
                        child: const Text('Unblock'),
                      ),
                    ),
                ],
              );
            },
          ),
        ],
        if (tab == 4) ...[
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: !silenced,
            onChanged: (value) {
              setState(() => silenced = !value);
              widget.setSilenced(!value);
            },
            title: const Text('Desktop alerts'),
            subtitle: const Text(
              'Show the unread tray badge and supported background notifications on this device.',
            ),
          ),
          if (widget.dnd)
            const Text(
              'Do Not Disturb pauses alerts until you change your status.',
            ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final narrow = MediaQuery.sizeOf(context).width < 680;
    final matches = [
      for (int i = 0; i < sections.length; i++)
        if ('${sections[i].$1} ${sections[i].$3}'.toLowerCase().contains(query))
          i,
    ];
    final search = TextField(
      decoration: const InputDecoration(
        hintText: 'Find settings',
        prefixIcon: Icon(Icons.search, size: 18),
      ),
      onChanged: (v) => setState(() => query = v.trim().toLowerCase()),
      onSubmitted: (_) {
        if (matches.isNotEmpty) select(matches.first);
      },
    );
    return Dialog(
      insetPadding: EdgeInsets.all(narrow ? 8 : 28),
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 940, maxHeight: 680),
        child: Row(
          children: [
            if (!narrow)
              SizedBox(
                width: 218,
                child: Material(
                  color: Theme.of(context).scaffoldBackgroundColor,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(12, 20, 12, 12),
                    children: [
                      identity(),
                      const SizedBox(height: 18),
                      search,
                      const SizedBox(height: 12),
                      for (final i in matches)
                        ListTile(
                          dense: true,
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 10,
                          ),
                          horizontalTitleGap: 8,
                          minLeadingWidth: 20,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(9),
                          ),
                          selected: i == tab,
                          selectedTileColor: Theme.of(
                            context,
                          ).colorScheme.primary.withValues(alpha: .14),
                          leading: Icon(sections[i].$2, size: 18),
                          title: Text(
                            sections[i].$1,
                            style: const TextStyle(fontSize: 13),
                          ),
                          onTap: () => select(i),
                        ),
                      if (matches.isEmpty) const Text('No settings found'),
                    ],
                  ),
                ),
              ),
            Expanded(
              child: Column(
                children: [
                  Container(
                    decoration: BoxDecoration(
                      gradient: sectionGradient(context),
                    ),
                    padding: const EdgeInsets.fromLTRB(18, 6, 12, 6),
                    child: Row(
                      children: [
                        Expanded(
                          child: narrow
                              ? DropdownButtonHideUnderline(
                                  child: DropdownButton<int>(
                                    isExpanded: true,
                                    value: tab,
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleMedium
                                        ?.copyWith(fontWeight: FontWeight.w700),
                                    items: [
                                      for (final (i, section)
                                          in sections.indexed)
                                        DropdownMenuItem(
                                          value: i,
                                          child: Row(
                                            children: [
                                              Icon(section.$2, size: 18),
                                              const SizedBox(width: 10),
                                              Expanded(
                                                child: Text(
                                                  section.$1,
                                                  maxLines: 1,
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                    ],
                                    onChanged: (v) {
                                      if (v != null) select(v);
                                    },
                                  ),
                                )
                              : Text(
                                  sections[tab].$1,
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                        ),
                        IconButton(
                          tooltip: 'Close preferences',
                          icon: const Icon(Icons.close, size: 20),
                          onPressed: () => Navigator.pop(context),
                        ),
                      ],
                    ),
                  ),
                  const Divider(height: 1),
                  Expanded(child: panel()),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AccountAction extends StatefulWidget {
  const _AccountAction({required this.api, required this.title});
  final OpenPakApi api;
  final String title;
  @override
  State<_AccountAction> createState() => _AccountActionState();
}

class _AccountActionState extends State<_AccountAction> {
  final password = TextEditingController(),
      value = TextEditingController(),
      repeat = TextEditingController();
  bool busy = false;
  String? error;
  @override
  void dispose() {
    password.dispose();
    value.dispose();
    repeat.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (busy) return;
    if (password.text.isEmpty ||
        widget.title != 'Set up 2FA' && value.text.isEmpty) {
      setState(() => error = 'Complete the required fields.');
      return;
    }
    if (widget.title == 'Change password' && value.text != repeat.text) {
      setState(() => error = 'Passwords do not match.');
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      switch (widget.title) {
        case 'Change password':
          await widget.api.changePassword(password.text, value.text);
        case 'Change email':
          await widget.api.changeEmail(value.text.trim(), password.text);
        case 'Disable 2FA':
          await widget.api.twoFactorDisable(password.text, value.text);
        case 'Set up 2FA':
          final secret = await widget.api.twoFactorSetup(password.text);
          password.clear();
          if (!mounted) return;
          await Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) =>
                  TwoFactorSetupPage(api: widget.api, secret: secret),
            ),
          );
      }
      if (mounted) Navigator.pop(context, true);
    } catch (_) {
      if (mounted) {
        setState(() {
          busy = false;
          error = 'Could not confirm the change. Check your details and retry.';
        });
      }
    }
  }

  Widget field(
    String label,
    TextEditingController controller, {
    bool hide = true,
  }) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: TextField(
      controller: controller,
      enabled: !busy,
      obscureText: hide,
      autocorrect: false,
      enableSuggestions: false,
      decoration: InputDecoration(labelText: label),
    ),
  );
  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(widget.title),
    content: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          field('Current password', password),
          if (widget.title == 'Change password') ...[
            field('New password', value),
            field('Repeat new password', repeat),
          ],
          if (widget.title == 'Change email')
            field('New email address', value, hide: false),
          if (widget.title == 'Disable 2FA')
            field('Authenticator or recovery code', value),
          if (error != null) Text(error!),
        ],
      ),
    ),
    actions: [
      TextButton(
        onPressed: busy ? null : () => Navigator.pop(context),
        child: const Text('Cancel'),
      ),
      FilledButton(onPressed: busy ? null : submit, child: Text(widget.title)),
    ],
  );
}
