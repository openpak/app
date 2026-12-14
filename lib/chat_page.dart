import 'dart:async';

import 'package:flutter/material.dart';

import 'api.dart';
import 'player_avatar.dart';
import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

/// What a message shows: its text, or what kind of message it was, as the
/// website words it.
String chatLine(AppLocalizations l, ChatMessage m) => m.isText
    ? m.body
    : l.chatSpecialMessage('${m.kind[0].toUpperCase()}${m.kind.substring(1)}');

/// Conversations, newest first, as on the website's chat page. A peer who is
/// not a friend any more shows by account id, the same as there.
class ConversationsPage extends StatefulWidget {
  const ConversationsPage({super.key, required this.api});
  final OpenPakApi api;

  @override
  State<ConversationsPage> createState() => _ConversationsPageState();
}

class _ConversationsPageState extends State<ConversationsPage> {
  late Future<(List<Conversation>, Map<String, String>)> _data;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() => setState(() {
    _data = Future.wait([widget.api.conversations(), widget.api.friends()])
        .then(
          (r) => (
            r[0] as List<Conversation>,
            {for (final f in r[1] as List<Friend>) f.accountId: f.displayName},
          ),
        );
  });

  @override
  Widget build(BuildContext context) {
    final t = tokensOf(context);
    final l = context.l10n;
    return Scaffold(
      extendBodyBehindAppBar: true,
      appBar: glassAppBar(
        title: Text(l.chatTitle),
        actions: [
          TextButton.icon(
            icon: const Icon(Icons.edit_square),
            label: const Text('New message'),
            onPressed: () async {
              await Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) =>
                      FriendsDirectory(api: widget.api, compose: true),
                ),
              );
              if (mounted) _reload();
            },
          ),
        ],
      ),
      body: RefreshIndicator(
        edgeOffset: glassTop(context),
        onRefresh: () async => _reload(),
        child: FutureBuilder(
          future: _data,
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) return LoadFailure(snap.error);
            final (convs, names) = snap.data!;
            if (convs.isEmpty) {
              return ScrollableMessage(l.chatNoConversations);
            }
            return ListView(
              padding: pagePadding(context),
              children: [
                // One card of rows, as the Account sections are.
                Panel(
                  child: Column(
                    children: [
                      for (final (i, c) in convs.indexed) ...[
                        if (i > 0) const Divider(height: 1),
                        ListTile(
                          leading: PlayerAvatar(
                            api: widget.api,
                            peer: c.peer,
                            name: names[c.peer] ?? c.peer,
                            avatarUrl: c.avatarUrl != null
                                ? widget.api.absolute(c.avatarUrl!)
                                : null,
                          ),
                          title: Text(names[c.peer] ?? c.peer),
                          subtitle: Text(
                            c.newest.from == c.peer
                                ? chatLine(l, c.newest)
                                : l.chatFromYou(chatLine(l, c.newest)),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(color: t.muted),
                          ),
                          onTap: () async {
                            await Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => ChatPage(
                                  api: widget.api,
                                  peer: c.peer,
                                  name: names[c.peer] ?? c.peer,
                                ),
                              ),
                            );
                            _reload();
                          },
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

/// One conversation. While it is open it asks for anything newer every few
/// seconds; the recipient's consoles are told by the server, not by this.
class ChatPage extends StatefulWidget {
  const ChatPage({
    super.key,
    required this.api,
    required this.peer,
    required this.name,
  });
  final OpenPakApi api;
  final String peer;
  final String name;

  @override
  State<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends State<ChatPage> {
  final _messages = <ChatMessage>[];
  final _input = TextEditingController();
  Timer? _poll;
  Object? _error;
  bool _loaded = false;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _fetch();
    // ponytail: polling while open; a push or socket when chat outgrows it.
    _poll = Timer.periodic(const Duration(seconds: 5), (_) => _fetch());
  }

  @override
  void dispose() {
    _poll?.cancel();
    _input.dispose();
    super.dispose();
  }

  Future<void> _fetch() async {
    try {
      final after = _messages.isEmpty ? 0 : _messages.last.id;
      final more = await widget.api.chatHistory(widget.peer, after: after);
      if (!mounted) return;
      setState(() {
        // A poll and a send can overlap; only what is newer than the list now is added.
        final last = _messages.isEmpty ? 0 : _messages.last.id;
        _messages.addAll(more.where((m) => m.id > last));
        _loaded = true;
        _error = null;
      });
    } catch (e) {
      if (mounted && !_loaded) setState(() => _error = e);
    }
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      await widget.api.sendChat(widget.peer, text);
      if (!mounted) return;
      if (_input.text.trim() == text) _input.clear();
      await _fetch();
    } on ApiException catch (e) {
      if (mounted) showToast(context, apiErrorText(context.l10n, e));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = tokensOf(context);
    final l = context.l10n;
    return Scaffold(
      appBar: AppBar(
        flexibleSpace: const SectionSurface(),
        title: Text(widget.name),
      ),
      body: Column(
        children: [
          Expanded(
            child: _error != null
                ? LoadFailure(_error)
                : !_loaded
                ? const Center(child: CircularProgressIndicator())
                : _messages.isEmpty
                ? Center(
                    child: Text(
                      l.chatNoMessages,
                      style: TextStyle(color: t.muted),
                    ),
                  )
                : ListView.builder(
                    reverse: true,
                    padding: const EdgeInsets.all(16),
                    itemCount: _messages.length,
                    itemBuilder: (context, i) {
                      final m = _messages[_messages.length - 1 - i];
                      final mine = m.from != widget.peer;
                      return Align(
                        alignment: mine
                            ? Alignment.centerRight
                            : Alignment.centerLeft,
                        child: Container(
                          margin: const EdgeInsets.symmetric(vertical: 3),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                          constraints: BoxConstraints(
                            maxWidth: MediaQuery.of(context).size.width * 0.75,
                          ),
                          decoration: BoxDecoration(
                            color: mine ? t.accentWeak : t.paper2,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Text(chatLine(l, m)),
                        ),
                      );
                    },
                  ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _input,
                      autofocus: true,
                      textInputAction: TextInputAction.send,
                      onEditingComplete: () {},
                      minLines: 1,
                      maxLines: 4,
                      textCapitalization: TextCapitalization.sentences,
                      decoration: InputDecoration(hintText: l.chatHint),
                      onSubmitted: (_) => _send(),
                    ),
                  ),
                  IconButton(
                    tooltip: l.chatSend,
                    onPressed: _sending ? null : _send,
                    icon: const Icon(Icons.send),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class FriendsDirectory extends StatefulWidget {
  const FriendsDirectory({super.key, required this.api, this.compose = false});
  final OpenPakApi api;
  final bool compose;
  @override
  State<FriendsDirectory> createState() => _FriendsDirectoryState();
}

class _FriendsDirectoryState extends State<FriendsDirectory> {
  late final Timer presenceTimer;
  @override
  void initState() {
    super.initState();
    presenceTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted && ModalRoute.of(context)?.isCurrent == true) {
        setState(() => friends = widget.api.friends());
      }
    });
  }

  @override
  void dispose() {
    presenceTimer.cancel();
    super.dispose();
  }

  void reload() {
    if (mounted) {
      setState(() => friends = widget.api.friends());
    }
  }

  bool onlineOnly = false;
  String query = "";
  late Future<List<Friend>> friends = widget.api.friends();
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      flexibleSpace: const SectionSurface(),
      title: Text(widget.compose ? 'New message' : 'Friends'),
      actions: [
        if (!widget.compose)
          TextButton.icon(
            onPressed: () => showDialog<void>(
              context: context,
              useRootNavigator: false,
              builder: (_) => FriendActions(api: widget.api, refresh: reload),
            ),
            icon: const Icon(Icons.person_add_alt_1_outlined, size: 17),
            label: const Text('Add friend'),
          ),
        IconButton(
          tooltip: 'Refresh',
          onPressed: () => setState(() => friends = widget.api.friends()),
          icon: const Icon(Icons.refresh),
        ),
      ],
    ),
    body: FutureBuilder(
      future: friends,
      builder: (context, state) {
        if (state.hasError) {
          return const Center(
            child: Text('Could not load friends. Try Refresh.'),
          );
        }
        if (!state.hasData) {
          return const Center(child: CircularProgressIndicator());
        }
        if (state.data!.isEmpty) {
          return const Center(
            child: Text('Your OpenPak friends will appear here.'),
          );
        }
        final matches = state.data!.where(
          (f) =>
              (!onlineOnly || f.online) &&
              (f.displayName.toLowerCase().contains(query) ||
                  f.accountId.toLowerCase().contains(query)),
        );
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            SectionToolbar(
              tabs: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: SectionTab(
                      icon: Icons.people_outline,
                      label: 'All friends',
                      selected: !onlineOnly,
                      onTap: () => setState(() => onlineOnly = false),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Flexible(
                    child: SectionTab(
                      icon: Icons.circle_outlined,
                      label:
                          'Online (${state.data!.where((f) => f.online).length})',
                      selected: onlineOnly,
                      onTap: () => setState(() => onlineOnly = true),
                    ),
                  ),
                ],
              ),
              search: TextField(
                autofocus: widget.compose,
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  hintText: 'Search friends',
                ),
                onChanged: (v) =>
                    setState(() => query = v.trim().toLowerCase()),
              ),
            ),
            const SizedBox(height: 14),
            if (matches.isEmpty)
              const ListTile(title: Text('No matching friends')),
            for (final f in matches)
              ListTile(
                leading: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    PlayerAvatar(
                      api: widget.api,
                      peer: f.accountId,
                      name: f.displayName,
                      changed: reload,
                      online: f.online,
                      avatarUrl: f.avatarUrl == null || f.avatarUrl!.isEmpty
                          ? null
                          : widget.api.absolute(f.avatarUrl!),
                    ),
                    Positioned(
                      bottom: 0,
                      right: 0,
                      child: Container(
                        width: 12,
                        height: 12,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: switch (f.status) {
                            'away' => const Color(0xffffbd59),
                            'dnd' => const Color(0xffff7278),
                            _ =>
                              f.online
                                  ? const Color(0xff70e5d3)
                                  : const Color(0xff929ead),
                          },
                          border: Border.all(
                            width: 2,
                            color: Theme.of(context).scaffoldBackgroundColor,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
                title: Text(f.displayName),
                subtitle: Text(switch (f.status) {
                  'away' => 'Away',
                  'dnd' => 'Do Not Disturb',
                  _ => f.online ? f.titleName ?? 'Online' : 'Offline',
                }),
                trailing: const Icon(Icons.chat_bubble_outline, size: 18),
                onTap: () {
                  final route = MaterialPageRoute<void>(
                    builder: (_) => ChatPage(
                      api: widget.api,
                      peer: f.accountId,
                      name: f.displayName,
                    ),
                  );
                  if (widget.compose) {
                    Navigator.pushReplacement(context, route);
                  } else {
                    Navigator.push(context, route);
                  }
                },
              ),
          ],
        );
      },
    ),
  );
}

class FriendActions extends StatefulWidget {
  const FriendActions({super.key, required this.api, required this.refresh});
  final OpenPakApi api;
  final VoidCallback refresh;
  @override
  State<FriendActions> createState() => _FriendActionsState();
}

class _FriendActionsState extends State<FriendActions> {
  late Future<FriendRequests> pending = widget.api.friendRequests();
  final handle = TextEditingController();
  bool busy = false;
  String feedback = '';
  @override
  void dispose() {
    handle.dispose();
    super.dispose();
  }

  void reload() {
    if (!mounted) return;
    widget.refresh();
    setState(() => pending = widget.api.friendRequests());
  }

  Future<void> run(Future<void> Function() command, String message) async {
    if (busy) return;
    setState(() {
      busy = true;
      feedback = '';
    });
    try {
      await command();
      if (!mounted) return;
      handle.clear();
      feedback = message;
      reload();
    } on ApiException catch (e) {
      feedback = switch (e.statusCode) {
        409 => 'This request or friendship already exists.',
        404 => 'Handle not found.',
        _ => 'Unable to update this request. Try again.',
      };
    } catch (_) {
      feedback = 'Unable to confirm the request. Refresh before trying again.';
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
  }

  void send() {
    final value = handle.text.trim().replaceFirst(RegExp('^@'), '');
    if (value.isEmpty) {
      setState(() => feedback = 'Enter an OpenPak handle.');
      return;
    }
    run(
      () => widget.api.addFriend(value, kind: 'handle'),
      'Friend request sent.',
    );
  }

  Widget request(Friend f, bool incoming) => Row(
    children: [
      PlayerAvatar(
        api: widget.api,
        peer: f.accountId,
        name: '',
        avatarUrl: f.avatarUrl == null
            ? null
            : widget.api.absolute(f.avatarUrl!),
        changed: reload,
      ),
      const SizedBox(width: 8),
      Expanded(
        child: FutureBuilder(
          future: widget.api.playerCard(f.accountId),
          builder: (_, s) {
            final h = s.data?['handle'] as String?;
            return Text(
              h == null || h.isEmpty
                  ? 'OpenPak player'
                  : '@${h.replaceFirst(RegExp('^@'), '')}',
              overflow: TextOverflow.ellipsis,
            );
          },
        ),
      ),
      if (incoming)
        IconButton(
          tooltip: 'Accept',
          onPressed: busy
              ? null
              : () => run(
                  () => widget.api.acceptFriend(f.accountId),
                  'Friend added.',
                ),
          icon: const Icon(Icons.check),
        ),
      IconButton(
        tooltip: incoming ? 'Decline' : 'Cancel request',
        onPressed: busy
            ? null
            : () => run(
                () => widget.api.declineFriend(f.accountId),
                incoming ? 'Request declined.' : 'Request canceled.',
              ),
        icon: const Icon(Icons.close),
      ),
    ],
  );
  @override
  Widget build(BuildContext context) => Dialog(
    insetPadding: const EdgeInsets.all(14),
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 430, maxHeight: 550),
      child: ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.all(18),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Add friend',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              IconButton(
                tooltip: 'Close',
                onPressed: () => Navigator.pop(context),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          const SizedBox(height: 12),
          TextField(
            controller: handle,
            enabled: !busy,
            autofocus: true,
            onSubmitted: (_) => send(),
            decoration: const InputDecoration(
              labelText: 'OpenPak handle',
              hintText: '@handle',
            ),
          ),
          const SizedBox(height: 10),
          FilledButton.icon(
            onPressed: busy ? null : send,
            icon: const Icon(Icons.person_add_alt_1_outlined),
            label: const Text('Send friend request'),
          ),
          if (feedback.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(feedback),
            ),
          const Divider(height: 28),
          FutureBuilder(
            future: pending,
            builder: (_, state) {
              if (state.hasError) {
                return TextButton(
                  onPressed: reload,
                  child: const Text('Retry loading requests'),
                );
              }
              final data = state.data;
              if (data == null) return const LinearProgressIndicator();
              if (data.incoming.isEmpty && data.outgoing.isEmpty) {
                return const Text('No pending requests.');
              }
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (data.incoming.isNotEmpty) const Text('Received'),
                  for (final f in data.incoming) request(f, true),
                  if (data.outgoing.isNotEmpty) const Text('Sent'),
                  for (final f in data.outgoing) request(f, false),
                ],
              );
            },
          ),
        ],
      ),
    ),
  );
}
