import 'package:file_picker/file_picker.dart';
import 'file_drop.dart';
import 'mention_picker.dart';
import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';

import 'api.dart';
import 'open_sites.dart';
import 'open_url.dart';
import 'message_body.dart';
import 'emoji_picker.dart';
import 'private_file.dart';
import 'private_calls.dart';
import 'call_history.dart';
import 'live.dart';
import 'friend_updates.dart';
import 'group_messages.dart';
import 'package:flutter/services.dart';
import 'player_avatar.dart';
import 'l10n.dart';
import 'theme.dart';
import 'widgets.dart';

part 'inbox_search.dart';

/// What a message shows: its text, or what kind of message it was, as the
/// website words it.
String chatLine(AppLocalizations l, ChatMessage m) => m.deleted
    ? "Message deleted"
    : m.isText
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
  bool _unreadOnly = false, _draftsOnly = false;
  String _query = '';
  late Future<(List<Conversation>, Map<String, String>)> _data;

  @override
  void initState() {
    super.initState();
    _reload();
    _fallback = Timer.periodic(const Duration(seconds: 30), (_) {
      if (ModalRoute.of(context)?.isCurrent == true &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
        _reload();
      }
    });
    _updates = LiveChanges.of(widget.api).events.listen((event) {
      if (event == 'dm' || event == 'ready') _reload();
    });
  }

  late final StreamSubscription<String> _updates;
  late final Timer _fallback;
  @override
  void dispose() {
    _updates.cancel();
    _fallback.cancel();
    super.dispose();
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
          IconButton(
            tooltip: 'Call history',
            icon: const Icon(Icons.phone_in_talk_outlined),
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => CallHistoryPage(api: widget.api),
              ),
            ),
          ),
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
            if (snap.connectionState == ConnectionState.waiting &&
                !snap.hasData) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) return LoadFailure(snap.error);
            final (all, names) = snap.data!;
            bool drafted(Conversation c) =>
                widget.api.drafts.contains('dm:${c.peer}');
            final known = {for (final c in all) c.peer};
            final unsent = names.entries
                .where(
                  (e) =>
                      !known.contains(e.key) &&
                      widget.api.drafts.contains('dm:${e.key}'),
                )
                .toList();
            final firstMessages = unsent.where(
              (e) => !_unreadOnly && e.value.toLowerCase().contains(_query),
            );
            Future<void> openChat(String peer) async {
              await Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => ChatPage(
                    api: widget.api,
                    peer: peer,
                    name: names[peer] ?? 'Member',
                  ),
                ),
              );
              if (mounted) _reload();
            }

            final convs = all
                .where(
                  (c) =>
                      (!_unreadOnly || c.unread > 0) &&
                      (!_draftsOnly || drafted(c)) &&
                      ((names[c.peer] ?? 'Member').toLowerCase().contains(
                            _query,
                          ) ||
                          messagePreview(
                            chatLine(l, c.newest),
                          ).toLowerCase().contains(_query)),
                )
                .toList();
            void filter(int index) => setState(() {
              _unreadOnly = index == 1;
              _draftsOnly = index == 2;
            });
            return ListView(
              padding: pagePadding(context),
              children: [
                GroupInbox(
                  api: widget.api,
                  names: names,
                  unreadOnly: _unreadOnly,
                  draftsOnly: _draftsOnly,
                  query: _query,
                  header: (groups, unread) => Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      TextButton.icon(
                        icon: const Icon(Icons.forum_outlined),
                        label: Text(l.sitesOpen('Community')),
                        onPressed: () => openExternalUrl(
                          Uri.parse(communitySite.url).resolve('/channels/@me'),
                        ),
                      ),
                      TextField(
                        decoration: InputDecoration(
                          prefixIcon: const Icon(Icons.search),
                          suffixIcon: IconButton(
                            tooltip: 'Search all messages',
                            icon: const Icon(Icons.manage_search),
                            onPressed: () => Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) =>
                                    _InboxSearch(widget.api, names, _query),
                              ),
                            ),
                          ),
                          hintText: 'Find a conversation',
                          isDense: true,
                        ),
                        onChanged: (q) =>
                            setState(() => _query = q.trim().toLowerCase()),
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 6,
                        children: [
                          ChoiceChip(
                            showCheckmark: false,
                            label: Text(
                              'All (${all.length + groups + unsent.length})',
                            ),
                            selected: !_unreadOnly && !_draftsOnly,
                            onSelected: (_) => filter(0),
                          ),
                          ChoiceChip(
                            showCheckmark: false,
                            label: Text(
                              'Unread (${all.where((c) => c.unread > 0).length + unread})',
                            ),
                            selected: _unreadOnly,
                            onSelected: (_) => filter(1),
                          ),
                          ChoiceChip(
                            showCheckmark: false,
                            label: const Text('Drafts'),
                            selected: _draftsOnly,
                            onSelected: (_) => filter(2),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Text(
                    'Direct messages',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                ),
                for (final f in firstMessages)
                  ListTile(
                    leading: PlayerAvatar(
                      api: widget.api,
                      peer: f.key,
                      name: f.value,
                    ),
                    title: Text(
                      f.value,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    subtitle: const Text('Draft'),
                    onTap: () => openChat(f.key),
                  ),
                if (convs.isEmpty && firstMessages.isEmpty)
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      _query.isNotEmpty
                          ? 'No matching direct messages'
                          : _draftsOnly
                          ? 'No direct message drafts'
                          : _unreadOnly
                          ? 'No unread direct messages'
                          : l.chatNoConversations,
                    ),
                  ),
                if (convs.isNotEmpty)
                  Panel(
                    child: Column(
                      children: [
                        for (final (i, c) in convs.indexed) ...[
                          if (i > 0) const Divider(height: 1),
                          ListTile(
                            leading: PlayerAvatar(
                              api: widget.api,
                              peer: c.peer,
                              name: names[c.peer] ?? 'Member',
                              avatarUrl: c.avatarUrl != null
                                  ? widget.api.absolute(c.avatarUrl!)
                                  : null,
                            ),
                            title: Text(
                              names[c.peer] ?? 'Member',
                              style: TextStyle(
                                fontWeight: c.unread > 0
                                    ? FontWeight.bold
                                    : null,
                              ),
                            ),
                            trailing: c.unread == 0
                                ? null
                                : TextButton(
                                    onPressed: () async {
                                      try {
                                        await widget.api.readChat(
                                          c.peer,
                                          c.newest.id,
                                        );
                                        if (mounted) _reload();
                                      } catch (_) {
                                        if (context.mounted) {
                                          showToast(
                                            context,
                                            'Could not mark as read',
                                          );
                                        }
                                      }
                                    },
                                    child: Tooltip(
                                      message: 'Mark as read',
                                      child: Text('${c.unread} unread'),
                                    ),
                                  ),
                            subtitle: Text(
                              drafted(c)
                                  ? 'Draft'
                                  : c.newest.from == c.peer
                                  ? messagePreview(chatLine(l, c.newest))
                                  : l.chatFromYou(
                                      messagePreview(chatLine(l, c.newest)),
                                    ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(color: t.muted),
                            ),
                            onTap: () => openChat(c.peer),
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

/// Refresh from the last stored ID on a live hint or a fallback check.
class ChatPage extends StatefulWidget {
  final int? mention;
  const ChatPage({
    this.mention,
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

class _ChatPageState extends State<ChatPage> with WidgetsBindingObserver {
  final _scroll = ScrollController();
  int _pendingRead = 0, _readThrough = 0;
  bool _marking = false;
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _checkRead();
    }
  }

  void _checkRead() {
    if (!mounted ||
        widget.api.canMarkRead?.call() == false ||
        _marking ||
        _jump != null ||
        _pendingRead <= _readThrough ||
        _search != null ||
        _thread != null ||
        _pins ||
        !_scroll.hasClients ||
        _scroll.position.pixels > 2 ||
        ModalRoute.of(context)?.isCurrent != true ||
        WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
      return;
    }
    unawaited(_markRead(_pendingRead));
  }

  Future<void> _markRead(int through) async {
    _marking = true;
    try {
      await widget.api.readChat(widget.peer, through);
      _readThrough = through;
    } catch (_) {
      // The next history refresh retries only while this conversation is visible.
    } finally {
      _marking = false;
    }
    if (mounted && _pendingRead > through) _checkRead();
  }

  final _messages = <ChatMessage>[];
  final _input = TextEditingController();
  Timer? _poll, _typing, _throttle;
  late final StreamSubscription<String> _live;
  final _focus = FocusNode();
  bool _fetching = false, _again = false, _failed = false;
  String? _quote;
  int? _replyTo, _attemptReply, _thread, _jump;
  bool _pins = false;
  final _byId = <int, ChatMessage>{};
  void _view({int? thread, bool pins = false}) {
    setState(() {
      _jump = null;
      _thread = thread;
      _pins = pins;
      _search = null;
    });
    if (_scroll.hasClients) {
      _scroll.jumpTo(0);
    }
  }

  String _preview(int id) {
    final message = _byId[id];
    if (message == null) return 'Original unavailable';
    if (message.deleted) return 'Message deleted';
    return messagePreview(
      message.body,
    ).replaceAll(RegExp(r'\s+'), ' ').trim().characters.take(120).toString();
  }

  String? _attemptBody, _nonce;
  String? _search;

  void _editing(String text) {
    if (_failed) setState(() => _failed = false);
    if (text.trim().isEmpty ||
        _throttle != null ||
        !LiveChanges.of(widget.api).connected) {
      return;
    }
    _throttle = Timer(const Duration(seconds: 3), () => _throttle = null);
    widget.api.typing(widget.peer).catchError((Object _) {});
  }

  Object? _error;
  bool _loaded = false;
  bool _sending = false;

  PrivateFile? file;
  late final ConversationDrafts drafts;
  String get draftKey => "dm:${widget.peer}";

  @override
  void initState() {
    super.initState();
    _jump = widget.mention;
    drafts = widget.api.drafts;
    final draft = drafts.take(draftKey);
    if (draft != null) {
      file = draft.file;
      _input.text = draft.text;
      _quote = draft.quote;
      _replyTo = draft.reply;
      _attemptBody = draft.attempt;
      _attemptReply = draft.attemptReply;
      _nonce = draft.nonce;
      final text = draft.text.trim();
      _failed =
          draft.attempt == (_quote == null ? text : '> $_quote\n$text') &&
          draft.attemptReply == (_quote == null ? _replyTo : null);
    }

    WidgetsBinding.instance.addObserver(this);
    _scroll.addListener(_checkRead);
    _fetch();
    final live = LiveChanges.of(widget.api);
    _live = live.events.listen((event) {
      if (event == 'dm' || event == 'ready') _fetch();
      if (event == 'typing:${widget.peer}') {
        _typing?.cancel();
        setState(
          () => _typing = Timer(const Duration(seconds: 5), () {
            if (mounted) setState(() => _typing = null);
          }),
        );
      }
    });
    _poll = Timer.periodic(const Duration(seconds: 5), (timer) {
      if (!live.connected || timer.tick % 6 == 0) _fetch();
    });
  }

  @override
  void dispose() {
    drafts.save(
      draftKey,
      ConversationDraft(
        _input.text,
        file: file,
        quote: _quote,
        reply: _replyTo ?? _thread,
        attempt: _attemptBody,
        attemptReply: _attemptReply,
        nonce: _nonce,
      ),
    );
    WidgetsBinding.instance.removeObserver(this);
    _scroll.dispose();
    _poll?.cancel();
    _focus.dispose();
    _live.cancel();
    _typing?.cancel();
    _throttle?.cancel();
    _input.dispose();
    super.dispose();
  }

  int _revision = 0;
  void _merge(ChatMessage message) {
    final prior = _byId[message.id];
    if (prior != null && prior.revision > message.revision) return;
    _byId[message.id] = message;
    if (_messages.isEmpty || _messages.last.id < message.id) {
      _messages.add(message);
      return;
    }
    final index = _messages.indexWhere((m) => m.id == message.id);
    if (index >= 0) {
      if (_messages[index].revision <= message.revision) {
        _messages[index] = message;
      }
    } else {
      _messages.insert(_messages.indexWhere((m) => m.id > message.id), message);
    }
  }

  PopupMenuItem<String> _action(String value, String label, IconData icon) {
    final color = value == 'delete'
        ? Theme.of(context).colorScheme.error
        : null;
    return PopupMenuItem(
      value: value,
      height: 42,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 17, color: color),
          const SizedBox(width: 10),
          Text(label, style: TextStyle(color: color, fontSize: 13)),
        ],
      ),
    );
  }

  Future<void> _toggleReaction(ChatMessage message, String emoji) async {
    final m = _byId[message.id];
    if (m == null || m.deleted) return;
    final selected = m.from != widget.peer
        ? m.senderReactions
        : m.recipientReactions;
    if (m.reactionCounts.length >= 20 && !m.reactionCounts.containsKey(emoji)) {
      showToast(context, 'This message already has 20 different reactions.');
      return;
    }
    await _apply(
      m,
      selected.contains(emoji) ? 'react_remove' : 'react_add',
      emoji,
    );
  }

  Future<void> _moreReactions(ChatMessage m) async {
    final item = await pickReaction(context, widget.api);
    if (mounted && item != null) await _toggleReaction(m, item);
  }

  Future<void> _change(ChatMessage m, String action) async {
    final mine = m.from != widget.peer;
    final selected = mine ? m.senderReactions : m.recipientReactions;
    var value = m.body;
    if (action == 'pin' || action == 'unpin') {
      await _apply(m, action, '');
      return;
    }
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) {
        if (action == 'react') {
          return SimpleDialog(
            title: const Text("React"),
            contentPadding: const EdgeInsets.all(14),
            children: [
              Wrap(
                children: [
                  for (final emoji in {
                    ...m.reactionCounts.keys,
                    if (m.reactionCounts.length < 20) ...const [
                      '👍',
                      '❤️',
                      '😂',
                      '🎉',
                      '😢',
                      '👀',
                    ],
                  })
                    IconButton(
                      tooltip: selected.contains(emoji)
                          ? 'Remove $emoji'
                          : 'React $emoji',
                      isSelected: selected.contains(emoji),
                      icon: Text(emoji, style: const TextStyle(fontSize: 22)),
                      onPressed: () => Navigator.pop(ctx, emoji),
                    ),
                  if (m.reactionCounts.length < 20)
                    IconButton(
                      tooltip: 'More emoji',
                      icon: const Icon(Icons.add_reaction_outlined),
                      onPressed: () => Navigator.pop(ctx, 'more'),
                    ),
                ],
              ),
            ],
          );
        }
        final deleting = action == 'delete';
        return StatefulBuilder(
          builder: (ctx, update) => AlertDialog(
            title: Text(deleting ? 'Delete message?' : 'Edit message'),
            content: deleting
                ? const Text(
                    'This removes the message for both people. Copies and quoted text may remain.',
                  )
                : SizedBox(
                    width: 420,
                    child: MessageShortcuts(
                      child: TextFormField(
                        contextMenuBuilder: messageSelectionMenu,
                        initialValue: m.body,
                        autofocus: true,
                        minLines: 2,
                        maxLines: 7,
                        onChanged: (v) => update(() => value = v),
                        decoration: const InputDecoration(
                          labelText: 'Message text',
                        ),
                      ),
                    ),
                  ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed:
                    !deleting &&
                        (value.trim().isEmpty || value.trim() == m.body)
                    ? null
                    : () => Navigator.pop(ctx, deleting ? '' : value.trim()),
                style: deleting
                    ? FilledButton.styleFrom(
                        backgroundColor: Theme.of(ctx).colorScheme.error,
                      )
                    : null,
                child: Text(deleting ? 'Delete for both' : 'Save changes'),
              ),
            ],
          ),
        );
      },
    );
    if (!mounted || result == null) return;
    if (action == 'react') {
      if (result == 'more') {
        await _moreReactions(m);
      } else {
        await _toggleReaction(m, result);
      }
      return;
    }
    await _apply(m, action, result);
  }

  Future<void> _apply(ChatMessage m, String action, String result) async {
    try {
      final changed = await widget.api.changeChat(
        widget.peer,
        m.id,
        action,
        result,
      );
      if (mounted) {
        setState(() => _merge(changed));
      }
    } catch (_) {
      if (mounted) {
        showToast(
          context,
          'Could not update this message. Refreshing conversation…',
        );
        unawaited(_fetch());
      }
    }
  }

  Future<void> _fetch() async {
    if (_fetching) {
      _again = true;
      return;
    }
    _fetching = true;
    try {
      final after = _revision;
      final more = await widget.api.chatHistory(
        widget.peer,
        after: after,
        sync: true,
        fromMention: widget.mention != null,
      );
      if (!mounted) return;
      setState(() {
        for (final message in more) {
          if (message.revision <= _revision) continue;
          _revision = message.revision;
          _merge(message);
          if (message.unread && message.from == widget.peer) {
            _pendingRead = max(_pendingRead, message.id);
          }
          if (message.from == widget.peer) {
            _typing?.cancel();
            _typing = null;
          }
        }
        if (more.length >= 200 && _messages.isNotEmpty && _revision > after) {
          _again = true;
        }
        _loaded = true;
        _error = null;
      });
    } catch (e) {
      if (mounted && (!_loaded || widget.mention != null)) {
        setState(() => _error = e);
      }
    } finally {
      _fetching = false;
      if (_again && mounted) {
        _again = false;
        unawaited(_fetch());
      }
    }
  }

  Future<void> _send() async {
    final text = _input.text.trim();
    if ((text.isEmpty && file == null) || _sending) return;
    final quote = _quote;
    final body = quote == null ? text : '> $quote\n$text';
    final reply = quote == null ? (_replyTo ?? _thread) : null;
    if (reply != null && _byId[reply]?.deleted != false) {
      showToast(context, 'Choose an available message to reply to.');
      return;
    }
    if (body != _attemptBody || reply != _attemptReply) {
      _attemptReply = reply;
      _attemptBody = body;
      final random = Random.secure();
      _nonce = List.generate(
        16,
        (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
      ).join();
    }
    setState(() {
      _sending = true;
      _failed = false;
    });
    try {
      await widget.api
          .sendChat(
            widget.peer,
            body,
            nonce: _nonce,
            replyTo: reply,
            file: file,
          )
          .timeout(const Duration(seconds: 20));
      drafts.delivered(draftKey, _nonce, text);
      _attemptBody = null;
      file = null;
      if (!mounted) return;
      if (_input.text.trim() == text) _input.clear();
      if (_quote == quote) _quote = null;
      if (_replyTo == reply) _replyTo = null;
      if (_jump != null || _pins || (_thread != null && quote != null)) _view();
      await _fetch();
    } catch (e) {
      if (mounted && _input.text.trim() == text) setState(() => _failed = true);
      if (mounted && e is ApiException) {
        showToast(context, apiErrorText(context.l10n, e));
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> chooseFile([PlatformFile? dropped]) async {
    final token = widget.api.token;
    final target = widget.peer;

    final picked = await pickPrivateFile(context, dropped);
    if (!mounted ||
        picked == null ||
        token != widget.api.token ||
        target != widget.peer ||
        _sending) {
      return;
    }
    setState(() {
      file = picked;
      _attemptBody = null;
      _nonce = null;
      _failed = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = tokensOf(context);
    final l = context.l10n;
    if (_pendingRead > _readThrough) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _checkRead());
    }
    final threadIds = <int>{if (_thread != null) _thread!};
    final replyCounts = <int, int>{};
    final rows = <ChatMessage>[];
    for (final m in _messages) {
      if (m.replyTo != 0) {
        if (!m.deleted) {
          replyCounts.update(m.replyTo, (n) => n + 1, ifAbsent: () => 1);
        }
        if (threadIds.contains(m.replyTo)) threadIds.add(m.id);
      }
      if (_jump != null && m.id > _jump!) continue;
      if (_pins && !m.pinned) continue;
      if (_thread != null && !threadIds.contains(m.id)) continue;
      if (_search != null &&
          !chatLine(l, m).toLowerCase().contains(_search!.toLowerCase())) {
        continue;
      }
      rows.add(m);
    }
    return Scaffold(
      appBar: AppBar(
        flexibleSpace: const SectionSurface(),
        title: _search == null
            ? Text(
                _pins
                    ? "Pinned messages"
                    : _thread != null
                    ? "Replies"
                    : widget.name,
                overflow: TextOverflow.ellipsis,
              )
            : TextField(
                autofocus: true,
                decoration: const InputDecoration(hintText: 'Search messages'),
                onChanged: (v) => setState(() => _search = v),
              ),
        actions: [
          if (_thread == null && !_pins && _search == null)
            ConversationCall(
              api: widget.api,
              target: widget.peer,
              name: widget.name,
            ),
          if (_thread != null || _pins)
            IconButton(
              tooltip: 'Back to conversation',
              onPressed: () => _view(),
              icon: const Icon(Icons.close),
            )
          else if (_search == null)
            IconButton(
              tooltip: 'Pinned messages',
              onPressed: () => _view(pins: true),
              icon: const Icon(Icons.push_pin_outlined, size: 19),
            ),
          IconButton(
            tooltip: _search == null ? 'Search conversation' : 'Close search',
            onPressed: () =>
                setState(() => _search = _search == null ? '' : null),
            icon: Icon(_search == null ? Icons.search : Icons.close),
          ),
        ],
      ),
      body: Column(
        children: [
          if (_jump != null)
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: () => _view(),
                icon: const Icon(Icons.arrow_downward, size: 16),
                label: const Text('Latest messages'),
              ),
            ),
          Expanded(
            child: _error != null
                ? LoadFailure(_error)
                : !_loaded
                ? const Center(child: CircularProgressIndicator())
                : rows.isEmpty
                ? Center(
                    child: Text(
                      _search == null
                          ? _pins
                                ? "No pinned messages"
                                : l.chatNoMessages
                          : 'No matching messages',
                      style: TextStyle(color: t.muted),
                    ),
                  )
                : ListView.builder(
                    controller: _scroll,
                    reverse: true,
                    padding: const EdgeInsets.all(16),
                    itemCount: rows.length,
                    itemBuilder: (context, i) {
                      final m = rows[rows.length - 1 - i];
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
                            border: _jump == m.id
                                ? Border.all(
                                    color: Theme.of(
                                      context,
                                    ).colorScheme.primary,
                                  )
                                : null,
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              if (m.replyTo != 0 && !m.deleted)
                                InkWell(
                                  onTap: _byId.containsKey(m.replyTo)
                                      ? () => _view(thread: m.replyTo)
                                      : null,
                                  child: Padding(
                                    padding: const EdgeInsets.only(bottom: 5),
                                    child: Text(
                                      '↪ ${_preview(m.replyTo)}',
                                      style: TextStyle(
                                        color: t.muted,
                                        fontSize: 12,
                                      ),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                ),
                              if (m.deleted)
                                Text(
                                  "Message deleted",
                                  style: TextStyle(
                                    color: t.muted,
                                    fontStyle: FontStyle.italic,
                                  ),
                                )
                              else
                                MessageBody(
                                  chatLine(l, m),
                                  key: ValueKey(m.id),
                                ),
                              if (!m.deleted && m.filename.isNotEmpty)
                                PrivateDownload(
                                  api: widget.api,
                                  key: ValueKey((
                                    widget.api.drafts,
                                    widget.peer,
                                    m.id,
                                  )),
                                  name: m.filename,
                                  fetch: () => widget.api.groupChat(
                                    'download_dm',
                                    {'target': widget.peer, 'message': m.id},
                                  ),
                                ),
                              if (replyCounts.containsKey(m.id) &&
                                  _thread != m.id)
                                InkWell(
                                  onTap: () => _view(thread: m.id),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 5,
                                    ),
                                    child: Text(
                                      replyCounts[m.id] == 1
                                          ? '1 reply'
                                          : '${replyCounts[m.id]} replies',
                                      style: TextStyle(
                                        color: Theme.of(
                                          context,
                                        ).colorScheme.primary,
                                        fontSize: 12,
                                      ),
                                    ),
                                  ),
                                ),
                              if (!m.deleted && m.reactionCounts.isNotEmpty)
                                ReactionStrip(
                                  counts: m.reactionCounts,
                                  selected: mine
                                      ? m.senderReactions
                                      : m.recipientReactions,
                                  toggle: (e) => _toggleReaction(m, e),
                                  more: () => _moreReactions(m),
                                ),
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    MaterialLocalizations.of(
                                      context,
                                    ).formatTimeOfDay(
                                      TimeOfDay.fromDateTime(
                                        m.sentAt.toLocal(),
                                      ),
                                    ),
                                    style: TextStyle(
                                      color: t.muted,
                                      fontSize: 11,
                                    ),
                                  ),
                                  if (m.pinned)
                                    const Padding(
                                      padding: EdgeInsets.only(left: 4),
                                      child: Icon(Icons.push_pin, size: 13),
                                    ),
                                  if (m.edited)
                                    Text(
                                      ' · edited',
                                      style: TextStyle(
                                        color: t.muted,
                                        fontSize: 11,
                                      ),
                                    ),
                                  if (!m.deleted)
                                    PopupMenuButton<String>(
                                      tooltip: 'Message actions',
                                      padding: EdgeInsets.zero,
                                      constraints: const BoxConstraints(
                                        minWidth: 190,
                                      ),
                                      onSelected: (action) {
                                        if (action == 'reply') {
                                          setState(() {
                                            _quote = null;
                                            _replyTo = m.id;
                                            _failed = false;
                                          });
                                          _focus.requestFocus();
                                          return;
                                        }
                                        if (action == 'pin' ||
                                            action == 'unpin' ||
                                            action == 'react' ||
                                            action == 'edit' ||
                                            action == 'delete') {
                                          _change(m, action);
                                          return;
                                        }
                                        if (action == 'copy') {
                                          Clipboard.setData(
                                            ClipboardData(text: chatLine(l, m)),
                                          );
                                          return;
                                        }
                                        _replyTo = null;
                                        final excerpt =
                                            messagePreview(chatLine(l, m))
                                                .replaceAll(RegExp(r'\s+'), ' ')
                                                .trim();
                                        setState(
                                          () => _quote = excerpt.characters
                                              .take(120)
                                              .toString(),
                                        );
                                        _focus.requestFocus();
                                      },
                                      itemBuilder: (_) => [
                                        if (m.isText) ...[
                                          _action(
                                            'reply',
                                            'Reply',
                                            Icons.reply,
                                          ),
                                          _action(
                                            'react',
                                            'React',
                                            Icons.add_reaction_outlined,
                                          ),
                                          _action(
                                            m.pinned ? 'unpin' : 'pin',
                                            m.pinned
                                                ? 'Unpin message'
                                                : 'Pin message',
                                            m.pinned
                                                ? Icons.push_pin
                                                : Icons.push_pin_outlined,
                                          ),
                                        ],
                                        _action(
                                          'quote',
                                          'Quote reply',
                                          Icons.format_quote,
                                        ),
                                        _action(
                                          'copy',
                                          'Copy text',
                                          Icons.copy_outlined,
                                        ),
                                        if (mine && m.isText) ...[
                                          const PopupMenuDivider(),
                                          _action(
                                            'edit',
                                            'Edit message',
                                            Icons.edit_outlined,
                                          ),
                                          _action(
                                            'delete',
                                            'Delete message',
                                            Icons.delete_outline,
                                          ),
                                        ],
                                      ],
                                      child: const Padding(
                                        padding: EdgeInsets.symmetric(
                                          horizontal: 10,
                                          vertical: 5,
                                        ),
                                        child: Icon(Icons.more_horiz, size: 16),
                                      ),
                                    ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
          ),
          if (_typing != null)
            Text(
              '${widget.name} is typing…',
              style: TextStyle(color: t.muted, fontSize: 12),
            ),
          if (_quote == null && (_replyTo != null || _thread != null))
            ListTile(
              dense: true,
              leading: const Icon(Icons.reply),
              title: Text(
                'Replying to ${_preview((_replyTo ?? _thread)!)}',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              trailing: IconButton(
                tooltip: 'Cancel reply',
                icon: const Icon(Icons.close),
                onPressed: () {
                  if (_replyTo == null) {
                    _view();
                  } else {
                    setState(() => _replyTo = null);
                  }
                },
              ),
            ),
          if (_quote != null)
            ListTile(
              dense: true,
              leading: const Icon(Icons.reply),
              title: Text(
                _quote!,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              trailing: IconButton(
                tooltip: 'Cancel quote',
                icon: const Icon(Icons.close),
                onPressed: () => setState(() => _quote = null),
              ),
            ),
          if (_failed)
            TextButton.icon(
              onPressed: _send,
              icon: const Icon(Icons.refresh),
              label: const Text('Send unconfirmed · Retry'),
            ),
          if (file != null)
            ListTile(
              dense: true,
              leading: DraftThumbnail(file!),
              title: Text(
                file!.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              trailing: IconButton(
                tooltip: "Remove attachment",
                onPressed: _sending
                    ? null
                    : () => setState(() {
                        file = null;
                        _attemptBody = null;
                        _nonce = null;
                        _failed = false;
                      }),
                icon: const Icon(Icons.close),
              ),
            ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 8, 8),
              child: Row(
                children: [
                  IconButton(
                    tooltip: 'Attach private file',
                    icon: const Icon(Icons.attach_file),
                    onPressed: _sending ? null : chooseFile,
                  ),
                  Expanded(
                    child: MentionPicker(
                      api: widget.api,
                      controller: _input,
                      focus: _focus,
                      members: [widget.peer],
                      child: MessageShortcuts(
                        child: EmojiComposer(
                          api: widget.api,
                          maxBytes: 65536,
                          child: TextField(
                            contextMenuBuilder: messageSelectionMenu,
                            controller: _input,
                            focusNode: _focus,
                            onChanged: _editing,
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
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: l.chatSend,
                    onPressed: _sending ? null : _send,
                    icon: _sending
                        ? const SizedBox.square(
                            dimension: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.send),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    ).withFileDrop(
      editor: _focus,
      destination: (widget.api.token, widget.peer),
      enabled: !_sending && file == null,
      attach: chooseFile,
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
  late final FriendUpdates updates;
  late Future<FriendRequests> requests;

  @override
  void initState() {
    super.initState();
    if (!widget.compose) requests = widget.api.friendRequests();
    updates = FriendUpdates(widget.api, () {
      if (mounted && ModalRoute.of(context)?.isCurrent == true) reload();
    });
  }

  @override
  void dispose() {
    updates.dispose();
    super.dispose();
  }

  void reload() {
    if (!mounted) return;
    setState(() {
      friends = widget.api.friends();
      if (!widget.compose) requests = widget.api.friendRequests();
    });
  }

  Future<void> openRequests() async {
    await showDialog<void>(
      context: context,
      useRootNavigator: false,
      builder: (_) => FriendActions(api: widget.api, refresh: reload),
    );
    reload();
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
          FutureBuilder<FriendRequests>(
            future: requests,
            builder: (_, state) {
              final received = state.data?.incoming.length ?? 0;
              final sent = state.data?.outgoing.length ?? 0;
              return TextButton.icon(
                onPressed: openRequests,
                icon: Icon(received > 0 ? Icons.mark_email_unread_outlined : Icons.person_add_alt_1_outlined, size: 17),
                label: Text(received > 0 ? 'Received ($received)' : sent > 0 ? 'Sent ($sent)' : 'Add friend'),
              );
            },
          ),
        IconButton(
          tooltip: 'Refresh',
          onPressed: reload,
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
  late final FriendUpdates updates;
  @override
  void initState() {
    super.initState();
    updates = FriendUpdates(widget.api, () {
      if (mounted && !busy) setState(() { pending = widget.api.friendRequests(); });
    });
  }

  @override
  void dispose() {
    updates.dispose();
    handle.dispose();
    super.dispose();
  }

  void reload() {
    if (!mounted) return;
    widget.refresh();
    setState(() { pending = widget.api.friendRequests(); });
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
