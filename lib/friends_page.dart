import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';

import 'api.dart';
import 'friend_updates.dart';
import 'player_avatar.dart';
import 'chat_page.dart';
import 'community_page.dart';
import 'l10n.dart';
import 'theme.dart';
import 'titles_page.dart' show consoleAsset;
import 'voice_page.dart';
import 'widgets.dart';

/// Friends, the requests waiting on either side, adding someone by code, and
/// the accounts you blocked.
class FriendsPage extends StatefulWidget {
  const FriendsPage({super.key, required this.api});
  final OpenPakApi api;

  @override
  State<FriendsPage> createState() => FriendsPageState();
}

class FriendsPageState extends State<FriendsPage> {
  late Future<(List<Friend>, FriendRequests, List<BlockedAccount>, List<CatalogItem>)> _data;

  @override
  void initState() {
    super.initState();
    reload();
    updates = FriendUpdates(widget.api, () {
      if (mounted && TickerMode.valuesOf(context).enabled && ModalRoute.of(context)?.isCurrent == true) {
        reload(refreshCatalog: false);
      }
    });
  }

  late final FriendUpdates updates;
  late Future<List<CatalogItem>> catalog;

  @override
  void dispose() {
    updates.dispose();
    super.dispose();
  }

  void reload({bool refreshCatalog = true}) => setState(() {
    if (refreshCatalog) catalog = widget.api.requests().catchError((_) => <CatalogItem>[]);
    _data = Future.wait([
      widget.api.friends(),
      widget.api.friendRequests(),
      // The block list is the least of this page: a failure there must not
      // take the friends down with it.
      widget.api.blocked().catchError((_) => <BlockedAccount>[]),
      // Same reasoning for the catalog: it only turns a title id into a name,
      // so a friend row falls back to the platform rather than losing the
      // whole page when the catalog cannot be reached.
      catalog,
    ]).then(
      (r) => (
        r[0] as List<Friend>,
        r[1] as FriendRequests,
        r[2] as List<BlockedAccount>,
        r[3] as List<CatalogItem>,
      ),
    );
  });

  Future<void> _act(Future<void> Function() action, String done) async {
    try {
      await action();
      if (mounted) showToast(context, done);
    } on ApiException catch (e) {
      if (mounted) showToast(context, apiErrorText(context.l10n, e));
    }
    reload();
  }

  /// Undo right after, or Unblock from the Blocked list at the bottom later.
  Future<void> _block(Friend f) async {
    final l = context.l10n;
    try {
      await widget.api.blockAccount(f.accountId);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(l.friendsBlockedToast(f.displayName)),
          action: SnackBarAction(
            label: l.commonUndo,
            onPressed: () => _act(() => widget.api.unblockAccount(f.accountId), l.friendsUnblocked),
          ),
        ));
      }
    } on ApiException catch (e) {
      if (mounted) showToast(context, apiErrorText(l, e));
    }
    reload();
  }

  /// The website's Add friend dialog: the kind of code, then the code, typed
  /// into a field that shapes itself to that kind.
  Future<void> _addByCode() async {
    final l = context.l10n;
    final picked = await showDialog<(String, String)>(context: context, builder: (_) => const _AddFriendDialog());
    if (picked == null) return;
    final (kind, code) = picked;
    // By email the server answers the same whether or not the address has an
    // account, so the message cannot claim a request went out.
    await _act(() => widget.api.addFriend(code, kind: kind),
        kind == 'email' ? l.friendsRequestSentEmail : l.friendsRequestSent);
  }

  @override
  Widget build(BuildContext context) {
    final t = tokensOf(context);
    final l = context.l10n;
    return Scaffold(
      extendBodyBehindAppBar: true,
      appBar: glassAppBar(
        title: Text(l.friendsTitle),
        actions: [
          IconButton(
            tooltip: 'Community',
            icon: const Icon(Icons.forum_outlined),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(
              builder: (_) => CommunityPage(api: widget.api),
            )),
          ),
          IconButton(
            tooltip: l.voiceTitle,
            icon: const Icon(Icons.headset_mic_outlined),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(
              builder: (_) => VoicePage(api: widget.api),
            )),
          ),
          IconButton(
            tooltip: l.friendsMessagesTooltip,
            icon: const Icon(Icons.chat_bubble_outline),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(
              builder: (_) => ConversationsPage(api: widget.api),
            )),
          ),
          IconButton(
            tooltip: l.friendsAddTooltip,
            icon: const Icon(Icons.person_add_alt),
            onPressed: _addByCode,
          ),
        ],
      ),
      body: RefreshIndicator(
        edgeOffset: glassTop(context),
        onRefresh: () async => reload(),
        child: FutureBuilder<(List<Friend>, FriendRequests, List<BlockedAccount>, List<CatalogItem>)>(
          future: _data,
          builder: (context, snap) {
            if (!snap.hasData && snap.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) {
              return LoadFailure(snap.error);
            }
            final (friends, requests, blocked, catalog) = snap.data!;
            // Title id → game name, the same catalog the Titles tab shows.
            // Only started games carry a name worth showing; features and
            // rows with no title id never match a friend's presence.
            final gameNames = {
              for (final c in catalog)
                if (c.isTitle && c.titleId.isNotEmpty) c.titleId.toUpperCase(): c.name,
            };
            if (friends.isEmpty &&
                requests.incoming.isEmpty &&
                requests.outgoing.isEmpty &&
                blocked.isEmpty) {
              return ScrollableMessage(l.friendsEmpty);
            }
            return ListView(
              padding: pagePadding(context),
              children: [
                if (requests.incoming.isNotEmpty) ...[
                  SectionLabel(l.friendsIncoming),
                  ...requests.incoming.map(
                    (f) => StateRow(
                      name: f.displayName,
                      pill: l.friendsWantsToAdd,
                      state: RowState.warn,
                      leading: Avatar(
                        name: f.displayName,
                        avatarUrl: f.avatarUrl != null
                            ? widget.api.absolute(f.avatarUrl!)
                            : null,
                      ),
                      trailing: RequestActions(
                        onDecline: () => _act(() => widget.api.declineFriend(f.accountId), l.commonDeclined),
                        onAccept: () => _act(() => widget.api.acceptFriend(f.accountId), l.friendsAccepted(f.displayName)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),
                ],
                SectionLabel(l.friendsTitle, trailing: '${friends.length}'),
                if (friends.isEmpty)
                  Panel(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Text(
                        l.friendsNobody,
                        style: TextStyle(color: t.muted),
                      ),
                    ),
                  )
                else
                  ...friends.map((f) => _friendRow(f, gameNames)),
                if (requests.outgoing.isNotEmpty) ...[
                  const SizedBox(height: 20),
                  SectionLabel(l.friendsWaiting),
                  ...requests.outgoing.map(
                    (f) => StateRow(
                      name: f.displayName,
                      pill: l.friendsRequestSentPill,
                      leading: Avatar(
                        name: f.displayName,
                        dim: true,
                        avatarUrl: f.avatarUrl != null
                            ? widget.api.absolute(f.avatarUrl!)
                            : null,
                      ),
                    ),
                  ),
                ],
                if (blocked.isNotEmpty) ...[
                  const SizedBox(height: 20),
                  SectionLabel(l.friendsBlocked, trailing: '${blocked.length}'),
                  ...blocked.map(
                    (b) => StateRow(
                      name: b.displayName,
                      pill: b.blockedAt == null ? l.friendsBlocked : l.friendsBlockedSince(shortDate(l, b.blockedAt!)),
                      leading: Avatar(
                        name: b.displayName,
                        dim: true,
                        avatarUrl: b.avatarUrl != null ? widget.api.absolute(b.avatarUrl!) : null,
                      ),
                      trailing: TextButton(
                        onPressed: () => _act(
                          () => widget.api.unblockAccount(b.accountId),
                          l.friendsUnblocked,
                        ),
                        child: Text(l.friendsUnblock),
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: Text(
                      l.friendsBlockedNote,
                      style: TextStyle(color: t.muted, fontSize: 13),
                    ),
                  ),
                ],
              ],
            );
          },
        ),
      ),
    );
  }

  /// Online is the whole point of a friends list, so it is the tint. The pill
  /// says what they are playing and where ([friendPresenceText]) — never the
  /// bare title id, which would mean nothing to a person. Tapping
  /// the row opens the detail below it; the actions that used to live behind
  /// the tap and the overflow menu are icon buttons instead.
  Widget _friendRow(Friend f, Map<String, String> gameNames) {
    final l = context.l10n;
    final playing = f.titleId?.isNotEmpty ?? false;
    // The website's name first; the catalog's for an older server.
    final gameName = f.titleName ?? (playing ? gameNames[f.titleId!.toUpperCase()] : null);
    final ns = f.platform ?? f.namespace;
    final platform = (ns?.isEmpty ?? true) ? null : friendPlatformName(ns!);
    return StateRow(
      name: f.displayName,
      pill: friendPresenceText(l, f, catalogName: gameName),
      state: f.online ? RowState.ok : RowState.idle,
      leading: PlayerAvatar(
        api: widget.api, peer: f.accountId,
        name: f.displayName,
        online: f.online,
        avatarUrl: f.avatarUrl != null
            ? widget.api.absolute(f.avatarUrl!)
            : null,
      ),
      expandedChild: _friendDetail(f, gameName, platform, ns),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          IconButton(
            tooltip: l.friendsMessageTooltip,
            icon: const Icon(Icons.chat_bubble_outline, size: 20),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(
              builder: (_) => ChatPage(api: widget.api, peer: f.accountId, name: f.displayName),
            )),
          ),
          IconButton(
            tooltip: l.friendsRemove,
            icon: const Icon(Icons.person_remove_outlined, size: 20),
            onPressed: () async {
              if (await confirm(context, l.friendsRemoveConfirm(f.displayName))) {
                await _act(() => widget.api.removeFriend(f.accountId), l.friendsRemoved);
              }
            },
          ),
          IconButton(
            tooltip: l.friendsBlock,
            icon: const Icon(Icons.block, size: 20),
            onPressed: () async {
              if (await confirm(
                context,
                l.friendsBlockConfirm(f.displayName),
                detail: l.friendsBlockDetail,
              )) {
                await _block(f);
              }
            },
          ),
        ],
      ),
    );
  }

  /// What is under the disclosure: the game (art and name, or the platform
  /// and "in a game" when the catalog has no name for it), the platform with
  /// a chip for the client it runs on (Ryujinx, Cemu, the console itself...),
  /// and when the session began. A friend's own friend code and the date the
  /// friendship was made are not in this reply — GET /me/friends carries
  /// account_id, display_name, online, title_id, namespace and since, and
  /// nothing else about the relationship — so neither is shown rather than
  /// making one up.
  Widget _friendDetail(Friend f, String? gameName, String? platform, String? ns) {
    final l = context.l10n;
    final t = tokensOf(context);
    if (!f.online) {
      return Text(l.friendsOffline, style: TextStyle(color: t.muted, fontSize: 13));
    }
    final playing = f.titleId?.isNotEmpty ?? false;
    Widget row(Widget icon, String text) => Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(width: 28, height: 28, child: Center(child: icon)),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: TextStyle(color: t.ink2, fontSize: 13))),
        ],
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (playing)
          row(
            looksLikeSwitchTitleId(f.titleId!)
                ? ClipRRect(
                    borderRadius: BorderRadius.circular(6),
                    child: Image.network(
                      widget.api.absolute('/titles/icon/${f.titleId}'),
                      width: 28,
                      height: 28,
                      fit: BoxFit.cover,
                      errorBuilder: (_, _, _) => Icon(Icons.videogame_asset_outlined, color: t.muted),
                    ),
                  )
                : Icon(Icons.videogame_asset_outlined, color: t.muted),
            gameName ?? l.friendsInAGame,
          ),
        if (f.label != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(
              children: [
                const SizedBox(width: 36),
                if (platform != null) ...[
                  Flexible(child: Text(platform, style: TextStyle(color: t.ink2, fontSize: 13))),
                  const SizedBox(width: 8),
                ],
                FriendClientChip(label: f.label!, platform: ns),
              ],
            ),
          )
        else if (platform != null)
          row(Icon(Icons.devices_outlined, color: t.muted, size: 20), platform),
        if (f.since != null)
          row(Icon(Icons.schedule_outlined, color: t.muted, size: 20), l.friendsOnlineSince(shortDateTime(l, f.since!))),
      ],
    );
  }
}

/// The client a friend is on, as a small outlined chip with the console's
/// mark: "Ryujinx", "Cemu", "Switch"... The mark is the same file the Titles
/// tab draws; an unknown platform gets the generic one.
class FriendClientChip extends StatelessWidget {
  const FriendClientChip({super.key, required this.label, this.platform});
  final String label;
  final String? platform;

  @override
  Widget build(BuildContext context) {
    final t = tokensOf(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: t.line2),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          SvgPicture.asset(
            'assets/consoles/${consoleAsset(friendConsole(platform), Theme.of(context).brightness)}.svg',
            width: 30,
            height: 20,
            excludeFromSemantics: true,
          ),
          const SizedBox(width: 6),
          Text(label, style: TextStyle(color: t.ink2, fontSize: 12, fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}

// ── Pure helpers, unit-tested ────────────────────────────────────────────────

/// A friend row's pill. Offline is just that. Online, with a label from the
/// website (v0.50+): "{game} on {label}", "Playing on {label}" when the game
/// has no name, "Online on {label}" outside a game. Without one (an older
/// server) it is what the app always showed: the game's name, else the
/// platform and "In a game", else "Online". [catalogName] is the game's name
/// from wherever the caller found it.
String friendPresenceText(AppLocalizations l, Friend f, {String? catalogName}) {
  if (!f.online) return l.friendsOffline;
  final playing = (f.titleId?.isNotEmpty ?? false) || f.titleName != null;
  final game = f.titleName ?? catalogName;
  final label = f.label;
  if (playing && (f.gameActivity == 'lobby' || f.gameActivity == 'connected')) {
    return [
      f.gameActivity == 'lobby' ? l.friendsLobby : l.friendsConnected,
      if (game != null) game,
      if (label != null) label,
    ].join(' · ');
  }
  if (label != null) {
    if (!playing) return l.friendsOnlineOn(label);
    return game != null ? l.friendsPlayingGameOn(game, label) : l.friendsPlayingOn(label);
  }
  if (game != null) return game;
  if (!playing) return l.friendsOnline;
  final ns = f.platform ?? f.namespace;
  return [if (ns != null && ns.isNotEmpty) friendPlatformName(ns), l.friendsInAGame].join(' · ');
}

/// The website presence platform, as the catalog's console name that
/// [consoleAsset] draws.
String friendConsole(String? platform) => switch (platform) {
  'switch' => 'Switch',
  'wiiu' => 'Wii U',
  '3ds' => '3DS',
  _ => '',
};

/// A friend's session platform, in the app's own words rather than the
/// account core's wire namespace. Unlike widgets.dart's `platformNames` (built
/// for the shorter linked-consoles list), a friend's current console is
/// spelled out in full. An unrecognised namespace shows its own name,
/// capitalised, rather than nothing at all.
String friendPlatformName(String namespace) => switch (namespace) {
  'switch' => 'Nintendo Switch',
  'wiiu' => 'Wii U',
  '3ds' => 'Nintendo 3DS',
  _ => namespace.isEmpty ? namespace : namespace[0].toUpperCase() + namespace.substring(1),
};

/// Whether a title id is shaped like a Switch one — 16 hex digits — which is
/// the only console /titles/icon/{id} can draw an icon for. Same shape the
/// website checks before it calls out to nlib.
final _switchTitleId = RegExp(r'^[0-9A-Fa-f]{16}$');
bool looksLikeSwitchTitleId(String id) => _switchTitleId.hasMatch(id);

/// A code's shape per kind: the prefix, the group sizes, the characters kept
/// and the placeholder. The same table as website/web/static/site.js
/// (data-friend-form). Handles are typed verbatim.
const friendCodeShapes = {
  'switch': (prefix: 'SW-', groups: [4, 4, 4, 4], drop: r'[^0-9A-F]', hint: 'SW-XXXX-XXXX-XXXX'),
  '3ds': (prefix: '', groups: [4, 4, 4], drop: r'[^0-9]', hint: '1234-5678-9012'),
};

/// Kinds typed as they are, with no shape to fit: a Nintendo Network ID is a
/// name, and an email address is an address.
const freeFriendCodeHints = {'handle': 'ExampleUser', 'wiiu': 'NNID', 'email': 'name@example.com'};

/// Whatever was typed, fitted to [kind]'s shape: upper-cased, the prefix
/// taken off and put back, stray characters dropped, dashes between groups.
String fitFriendCode(String kind, String typed) {
  if (freeFriendCodeHints.containsKey(kind)) return typed;
  final sh = friendCodeShapes[kind];
  if (sh == null) return typed;
  var raw = typed.toUpperCase();
  if (sh.prefix.isNotEmpty && raw.startsWith(sh.prefix.substring(0, 2))) raw = raw.substring(2);
  raw = raw.replaceAll(RegExp(sh.drop), '');
  final parts = <String>[];
  var at = 0;
  for (final n in sh.groups) {
    if (at < raw.length) parts.add(raw.substring(at, (at + n).clamp(0, raw.length)));
    at += n;
  }
  return parts.isEmpty ? '' : sh.prefix + parts.join('-');
}

class _AddFriendDialog extends StatefulWidget {
  const _AddFriendDialog();

  @override
  State<_AddFriendDialog> createState() => _AddFriendDialogState();
}

class _AddFriendDialogState extends State<_AddFriendDialog> {
  String _kind = 'handle';
  final _code = TextEditingController();

  void _refit() {
    final v = fitFriendCode(_kind, _code.text);
    _code.value = TextEditingValue(text: v, selection: TextSelection.collapsed(offset: v.length));
  }

  void _send() {
    if (_code.text.isNotEmpty) Navigator.pop(context, (_kind, _code.text));
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return AlertDialog(
      title: Text(l.friendsAddTitle),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DropdownButtonFormField<String>(
            initialValue: _kind,
            isExpanded: true,
            decoration: InputDecoration(labelText: l.friendsAddKind),
            items: [
              DropdownMenuItem(value: 'handle', child: Text(l.commonHandle)),
              DropdownMenuItem(value: 'switch', child: Text(l.friendsKindSwitch)),
              DropdownMenuItem(value: '3ds', child: Text(l.friendsKind3ds)),
              DropdownMenuItem(value: 'email', child: Text(l.friendsKindEmail)),
            ],
            onChanged: (v) => setState(() {
              _kind = v!;
              _refit();
            }),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _code,
            autofocus: true,
            autocorrect: false,
            textCapitalization:
                freeFriendCodeHints.containsKey(_kind) ? TextCapitalization.none : TextCapitalization.characters,
            keyboardType: switch (_kind) {
              '3ds' => TextInputType.number,
              'email' => TextInputType.emailAddress,
              _ => TextInputType.text,
            },
            style: const TextStyle(fontFamily: 'monospace', letterSpacing: 0.6),
            decoration: InputDecoration(hintText: freeFriendCodeHints[_kind] ?? friendCodeShapes[_kind]!.hint),
            inputFormatters: [
              TextInputFormatter.withFunction((_, next) {
                final v = fitFriendCode(_kind, next.text);
                return TextEditingValue(text: v, selection: TextSelection.collapsed(offset: v.length));
              }),
            ],
            onChanged: (_) => setState(() {}),
            onSubmitted: (_) => _send(),
          ),
          const SizedBox(height: 12),
          Text(l.friendsAddHelp, style: TextStyle(color: tokensOf(context).muted, fontSize: 13)),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(l.commonCancel)),
        FilledButton(onPressed: _code.text.isEmpty ? null : _send, child: Text(l.commonSend)),
      ],
    );
  }
}
