import 'package:file_picker/file_picker.dart';
import 'file_drop.dart';
import 'mention_picker.dart';
import 'dart:async';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'api.dart';
import 'message_body.dart';
import 'emoji_picker.dart';
import 'private_file.dart';
import 'private_calls.dart';
import 'live.dart';
import 'theme.dart';
import 'widgets.dart';

class GroupInbox extends StatefulWidget {
  const GroupInbox({
    super.key,
    required this.api,
    required this.names,
    required this.unreadOnly,
    this.header,
    this.draftsOnly = false,
    this.query = '',
  });
  final OpenPakApi api;
  final Map<String, String> names;
  final bool unreadOnly, draftsOnly;
  final String query;
  final Widget Function(int total, int unread)? header;
  @override
  State<GroupInbox> createState() => _GroupInboxState();
}

class _GroupInboxState extends State<GroupInbox> {
  List<Map> groups = [];
  late final StreamSubscription<String> live;
  Timer? timer;
  bool failed = false, busy = false;
  int generation = 0;
  @override
  void initState() {
    super.initState();
    live = LiveChanges.of(widget.api).events.listen((e) {
      if (e == 'ready' || e == 'groups') unawaited(load());
    });
    timer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (ModalRoute.of(context)?.isCurrent == true) unawaited(load());
    });
    unawaited(load());
  }

  @override
  void dispose() {
    timer?.cancel();
    live.cancel();
    super.dispose();
  }

  Future<void> load() async {
    final version = ++generation;
    try {
      final data = await widget.api.groupChat('list');
      if (!mounted || version != generation) return;
      setState(() {
        groups = (data['groups'] as List? ?? []).cast<Map>();
        failed = false;
      });
    } catch (_) {
      if (mounted && version == generation) {
        setState(() {
          failed = true;
          groups = [];
        });
      }
    }
  }

  Future<void> act(String action, Map<String, Object> args) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await widget.api.groupChat(action, args);
    } catch (_) {
      if (mounted) {
        showToast(
          context,
          'Group unavailable. Everyone must be able to message each other.',
        );
      }
    }
    if (!mounted) return;
    setState(() => busy = false);
    await load();
  }

  Future<void> create() async {
    final invited = <String>{};
    String title = '', filter = '';
    final result = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, update) {
          final rows = widget.names.entries
              .where((e) => e.value.toLowerCase().contains(filter))
              .toList();
          return AlertDialog(
            insetPadding: const EdgeInsets.all(12),
            title: const Text('New group'),
            content: SizedBox(
              width: 400,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    TextField(
                      autofocus: true,
                      maxLength: 60,
                      decoration: const InputDecoration(
                        labelText: 'Group name',
                      ),
                      onChanged: (v) => update(() => title = v.trim()),
                    ),
                    Text(
                      'Invite 2–9 friends. Everyone must be able to message each other. Only messages sent after joining are visible.',
                      style: Theme.of(ctx).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      decoration: const InputDecoration(
                        prefixIcon: Icon(Icons.search),
                        hintText: 'Find friends',
                      ),
                      onChanged: (v) => update(() => filter = v.toLowerCase()),
                    ),
                    if (rows.isEmpty)
                      const Padding(
                        padding: EdgeInsets.all(14),
                        child: Text('No matching friends'),
                      ),
                    for (final f in rows)
                      CheckboxListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(f.value),
                        value: invited.contains(f.key),
                        onChanged:
                            invited.length >= 9 && !invited.contains(f.key)
                            ? null
                            : (v) => update(() {
                                if (v == true) {
                                  invited.add(f.key);
                                } else {
                                  invited.remove(f.key);
                                }
                              }),
                      ),
                  ],
                ),
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: title.isEmpty || invited.length < 2
                    ? null
                    : () => Navigator.pop(ctx, true),
                child: Text('Invite (${invited.length})'),
              ),
            ],
          );
        },
      ),
    );
    if (mounted && result == true) {
      await act('create', {'title': title, 'invite': invited.toList()});
    }
  }

  Future<void> leave(Map g) async {
    final owner = g['mine'] == true;
    if (g['joined'] == true) {
      final confirm = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(owner ? 'Close group?' : 'Leave group?'),
          content: Text(
            owner
                ? 'This permanently removes the group and its messages for everyone.'
                : 'Leaving removes your messages from this group. You will lose access to its history.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(owner ? 'Close group' : 'Leave group'),
            ),
          ],
        ),
      );
      if (confirm != true || !mounted) return;
    }
    await act(
      owner
          ? 'close'
          : g['joined'] == true
          ? 'leave'
          : 'decline',
      {'room': g['id']},
    );
  }

  @override
  Widget build(BuildContext context) {
    final t = tokensOf(context);
    bool unread(Map g) =>
        g['unavailable'] != true &&
        (g['joined'] != true || (g['unread'] ?? 0) > 0);
    bool draft(Map g) =>
        g['unavailable'] != true &&
        g['joined'] == true &&
        widget.api.drafts.contains("group:${g['id']}");
    final visible = groups.where(
      (g) =>
          (!widget.unreadOnly || unread(g)) &&
          (!widget.draftsOnly || draft(g)) &&
          (g['title'] as String? ?? 'Group unavailable').toLowerCase().contains(
            widget.query,
          ),
    );
    return Column(
      children: [
        if (widget.header != null)
          widget.header!(groups.length, groups.where(unread).length),
        Row(
          children: [
            Icon(Icons.groups_outlined, size: 19, color: t.muted),
            const SizedBox(width: 8),
            const Expanded(
              child: Text(
                'Groups',
                style: TextStyle(fontWeight: FontWeight.w600),
              ),
            ),
            if (failed)
              IconButton(
                tooltip: 'Retry groups',
                onPressed: load,
                icon: const Icon(Icons.refresh, size: 18),
              ),
            TextButton.icon(
              icon: const Icon(Icons.add, size: 17),
              label: const Text('New group'),
              onPressed: busy ? null : create,
            ),
          ],
        ),
        if (visible.isNotEmpty)
          Panel(
            child: Column(
              children: [
                for (final g in visible)
                  ListTile(
                    contentPadding: const EdgeInsets.symmetric(horizontal: 10),
                    title: Text(
                      g['title'] ?? 'Group unavailable',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    subtitle: Text(
                      g['unavailable'] == true
                          ? 'Access changed'
                          : draft(g)
                          ? 'Draft'
                          : g['joined'] == true
                          ? g['muted'] == true
                                ? 'Muted'
                                : g['mine'] == true
                                ? 'You own this group'
                                : 'Private group'
                          : 'Invitation from ${widget.names[g['owner']] ?? "a friend"}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    leading: Badge.count(
                      count: g['unread'] ?? 0,
                      isLabelVisible: (g['unread'] ?? 0) > 0,
                      child: const Icon(Icons.forum_outlined),
                    ),
                    onTap: g['joined'] != true || g['unavailable'] == true
                        ? null
                        : () async {
                            await Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => GroupConversation(
                                  api: widget.api,
                                  id: g['id'],
                                  title: g['title'],
                                  names: widget.names,
                                ),
                              ),
                            );
                            if (mounted) await load();
                          },
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (g['joined'] != true && g['unavailable'] != true)
                          IconButton(
                            tooltip: 'Accept invitation',
                            onPressed: busy
                                ? null
                                : () => act('join', {'room': g['id']}),
                            icon: Icon(Icons.check_circle_outline, color: t.ok),
                          ),
                        if (g['joined'] != true)
                          IconButton(
                            tooltip: 'Decline invitation',
                            onPressed: busy ? null : () => leave(g),
                            icon: const Icon(Icons.close),
                          )
                        else
                          PopupMenuButton<String>(
                            tooltip: 'Group actions',
                            enabled: !busy,
                            onSelected: (v) {
                              if (v == 'leave') {
                                unawaited(leave(g));
                              } else {
                                unawaited(
                                  act('mute', {
                                    'room': g['id'],
                                    'muted': g['muted'] != true,
                                  }),
                                );
                              }
                            },
                            itemBuilder: (_) => [
                              if (g['unavailable'] != true)
                                PopupMenuItem(
                                  value: 'mute',
                                  child: Text(
                                    g['muted'] == true ? 'Unmute' : 'Mute',
                                  ),
                                ),
                              PopupMenuItem(
                                value: 'leave',
                                child: Text(
                                  g['mine'] == true
                                      ? 'Close group'
                                      : 'Leave group',
                                ),
                              ),
                            ],
                          ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        const SizedBox(height: 8),
      ],
    );
  }
}

class GroupConversation extends StatefulWidget {
  final int? mention;
  const GroupConversation({
    this.mention,
    super.key,
    required this.api,
    required this.id,
    required this.title,
    required this.names,
  });
  final OpenPakApi api;
  final String id, title;
  final Map<String, String> names;
  @override
  State<GroupConversation> createState() => _GroupConversationState();
}

class _GroupConversationState extends State<GroupConversation> {
  final input = TextEditingController();
  final scroll = ScrollController();
  late final StreamSubscription<String> live;
  Timer? timer;
  List<Map> lines = [];
  List<String> members = [], pending = [];
  String? owner, title;
  bool managing = false, changing = false;
  String search = '';
  bool get mine => self != null && owner == self;
  int before = 0, seen = 0, version = 0;
  bool sending = false,
      failed = false,
      loaded = false,
      retry = false,
      reading = false;
  String? self, attempt, nonce;
  int? reply, attemptedReply;
  bool pins = false, searching = false;
  String query = '';
  Timer? debounce;
  final composeFocus = FocusNode();
  final filter = TextEditingController();
  PrivateFile? file;
  late final ConversationDrafts drafts;
  String get draftKey => "group:${widget.id}";

  @override
  void initState() {
    super.initState();
    if (widget.mention != null) before = widget.mention! + 1;
    drafts = widget.api.drafts;
    final draft = drafts.take(draftKey);
    if (draft != null) {
      file = draft.file;
      input.text = draft.text;
      reply = draft.reply;
      attemptedReply = draft.attemptReply;
      attempt = draft.attempt;
      nonce = draft.nonce;
      retry =
          attempt != null &&
          attempt == input.text.trim() &&
          attemptedReply == reply;
    }

    live = LiveChanges.of(widget.api).events.listen((e) {
      if (e == 'ready' || e == 'groups') unawaited(load());
    });
    timer = Timer.periodic(
      const Duration(seconds: 12),
      (_) => unawaited(load()),
    );
    scroll.addListener(mark);
    unawaited(load());
  }

  @override
  void dispose() {
    drafts.save(
      draftKey,
      ConversationDraft(
        input.text,
        file: file,
        attempt: attempt,
        nonce: nonce,
        reply: reply,
        attemptReply: attemptedReply,
      ),
    );
    timer?.cancel();
    live.cancel();
    debounce?.cancel();
    composeFocus.dispose();
    filter.dispose();
    input.dispose();
    scroll.dispose();
    super.dispose();
  }

  Future<Map<String, dynamic>> command(
    String action, [
    Map<String, Object> fields = const {},
  ]) => widget.api.groupChat(action, {'room': widget.id, ...fields});
  Future<void> load({int? page}) async {
    final current = ++version;
    try {
      final me = self ?? (await widget.api.me()).id;
      if (!mounted || current != version) return;
      final data = await command('history', {
        'before': page ?? before,
        if (pins) 'pins': true,
        if (query.isNotEmpty) 'query': query,
      });
      if (!mounted || current != version) return;
      setState(() {
        self = me;
        owner = data['owner'];
        if (title != data['title']) editedName = null;
        title = data['title'];
        pending = (data['pending'] as List? ?? []).cast<String>();
        if (!mine) managing = false;
        before = page ?? before;
        members = (data['members'] as List).cast<String>();
        lines = (data['messages'] as List? ?? []).cast<Map>();
        loaded = true;
        failed = false;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        if (page != null && scroll.hasClients) scroll.jumpTo(0);
        mark();
      });
    } catch (_) {
      if (mounted && current == version) {
        setState(() {
          lines = [];
          members = [];
          owner = null;
          title = null;
          pending = [];
          managing = false;
          loaded = true;
          failed = true;
        });
      }
    }
  }

  void mark() {
    if (!mounted ||
        pins ||
        searching ||
        managing ||
        before != 0 ||
        reading ||
        lines.isEmpty ||
        !scroll.hasClients ||
        scroll.position.pixels > 2 ||
        widget.api.canMarkRead?.call() == false ||
        ModalRoute.of(context)?.isCurrent != true ||
        WidgetsBinding.instance.lifecycleState != AppLifecycleState.resumed) {
      return;
    }
    final id = lines.first['id'] as int;
    if (id > seen) unawaited(read(id));
  }

  Future<void> read(int id) async {
    reading = true;
    try {
      await command('read', {'through': id});
      seen = id;
    } catch (_) {
      /* Retry on refresh. */
    } finally {
      reading = false;
    }
  }

  Future<void> send() async {
    final body = input.text.trim();
    if (sending || (body.isEmpty && file == null) || failed) return;
    final parent = reply;
    if (attempt != body || parent != attemptedReply) {
      attemptedReply = parent;
      final rng = Random.secure();
      nonce = List.generate(
        16,
        (_) => rng.nextInt(256).toRadixString(16).padLeft(2, '0'),
      ).join();
      attempt = body;
    }
    setState(() {
      sending = true;
      retry = false;
    });
    try {
      await command('send', {
        ...?file?.payload,
        'body': body,
        'nonce': nonce!,
        if (parent != null) 'reply_to': parent,
      });
      drafts.delivered(draftKey, nonce, body);
      if (!mounted) return;
      attempt = null;
      file = null;
      if (reply == parent) reply = null;
      if (input.text.trim() == body) input.clear();
      clearFilters();
      await load(page: 0);
    } catch (_) {
      if (mounted) {
        setState(() => retry = input.text.trim() == body && parent == reply);
        if (parent != null) {
          showToast(
            context,
            'Reply unconfirmed. Check the original or cancel the reply.',
          );
        }
        await load();
      }
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Future<void> change(String action, {String? target, String? newTitle}) async {
    if (changing || !mine) return;
    if (action == 'transfer' || action == 'remove') {
      final transfer = action == 'transfer';
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(
            transfer
                ? 'Transfer ownership to ${name(target!)}?'
                : 'Remove ${name(target!)}?',
          ),
          content: Text(
            transfer
                ? 'You will remain a member. The new owner can remove members or close this group for everyone.'
                : 'They will lose access. Their messages will be deleted for everyone.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(
                transfer ? 'Confirm transfer' : 'Remove and delete messages',
              ),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted || !mine || changing) return;
    }
    setState(() => changing = true);
    try {
      await command(action, {
        if (target != null) 'target': target,
        if (newTitle != null) 'title': newTitle,
      });
      if (mounted) {
        showToast(context, switch (action) {
          'transfer' => 'Ownership transferred',
          'remove' => 'Member removed',
          'revoke' => 'Invitation canceled',
          'invite' => 'Invitation sent',
          _ => 'Group renamed',
        });
      }
    } catch (_) {
      if (mounted) {
        showToast(
          context,
          'Change unavailable. Check membership and messaging permissions.',
        );
      }
    } finally {
      if (mounted) {
        await load();
        if (mounted) setState(() => changing = false);
      }
    }
  }

  Widget management() {
    final available = widget.names.entries.where(
      (f) =>
          !members.contains(f.key) &&
          !pending.contains(f.key) &&
          f.value.toLowerCase().contains(search),
    );
    final places = 10 - members.length - pending.length;
    return ListView(
      key: const PageStorageKey('manage-group'),
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
      children: [
        if (changing) const LinearProgressIndicator(),
        TextFormField(
          key: ValueKey(title),
          initialValue: title ?? widget.title,
          maxLength: 60,
          enabled: !changing,
          decoration: const InputDecoration(
            labelText: 'Group name',
            counterText: '',
          ),
          onFieldSubmitted: (v) {
            if (v.trim().isNotEmpty) change('rename', newTitle: v.trim());
          },
          onChanged: (v) => editedName = v.trim(),
        ),
        Align(
          alignment: Alignment.centerRight,
          child: TextButton.icon(
            icon: const Icon(Icons.edit_outlined, size: 16),
            label: const Text('Rename'),
            onPressed: changing
                ? null
                : () {
                    if (editedName == null ||
                        editedName!.isEmpty ||
                        editedName == title) {
                      return;
                    }
                    change('rename', newTitle: editedName);
                  },
          ),
        ),
        Text('Members · ${members.length} joined · ${pending.length} invited'),
        if (pending.isNotEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 6),
            child: Text('Resolve invitations before transferring ownership.'),
          ),
        for (final id in members)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(
              id == owner ? Icons.star_outline : Icons.person_outline,
            ),
            title: Text(name(id), overflow: TextOverflow.ellipsis),
            trailing: id == owner
                ? const Text('Owner')
                : PopupMenuButton<String>(
                    enabled: !changing,
                    tooltip: 'Manage ${name(id)}',
                    onSelected: (action) => change(action, target: id),
                    itemBuilder: (_) => [
                      if (pending.isEmpty)
                        const PopupMenuItem(
                          value: 'transfer',
                          child: Text('Transfer ownership'),
                        ),
                      const PopupMenuItem(
                        value: 'remove',
                        child: Text('Remove member'),
                      ),
                    ],
                  ),
          ),
        for (final id in pending)
          ListTile(
            leading: const Icon(Icons.schedule),
            contentPadding: EdgeInsets.zero,
            title: Text(
              widget.names[id] ?? 'Invited friend',
              overflow: TextOverflow.ellipsis,
            ),
            trailing: IconButton(
              tooltip: 'Cancel invitation',
              icon: const Icon(Icons.close),
              onPressed: changing ? null : () => change('revoke', target: id),
            ),
          ),
        const Divider(),
        if (places <= 0)
          const Text('All 10 places are taken, including invitations.')
        else ...[
          const SizedBox(height: 8),
          TextField(
            decoration: const InputDecoration(
              hintText: 'Find a friend to invite',
              prefixIcon: Icon(Icons.search),
            ),
            onChanged: (text) =>
                setState(() => search = text.trim().toLowerCase()),
          ),
          if (available.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 12),
              child: Text('No matching friends'),
            ),
          for (final f in available)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(f.value, overflow: TextOverflow.ellipsis),
              trailing: TextButton.icon(
                icon: const Icon(Icons.person_add_alt_1_outlined, size: 16),
                label: const Text('Invite'),
                onPressed: changing
                    ? null
                    : () => change('invite', target: f.key),
              ),
            ),
        ],
      ],
    );
  }

  void clearFilters() {
    debounce?.cancel();
    pins = false;
    searching = false;
    query = '';
    filter.clear();
    before = 0;
  }

  void updateFilter({bool? showPins, bool? showSearch}) {
    debounce?.cancel();
    setState(() {
      if (showPins != null) pins = showPins;
      if (showSearch != null) searching = showSearch;
      if (!searching) filter.clear();
      query = filter.text.trim();
      before = 0;
    });
    unawaited(load(page: 0));
  }

  Future<void> lineAction(Map row, String action, {String? emoji}) async {
    if (failed) return;
    final id = row['id'] as int;
    final body = row['body'] as String;
    if (action == 'copy') {
      await Clipboard.setData(ClipboardData(text: body));
      return;
    }
    if (action == 'reply') {
      setState(() {
        reply = id;
        retry = false;
      });
      composeFocus.requestFocus();
      return;
    }
    String? edited;
    if (action == 'edit' || action == 'delete') {
      final editing = action == 'edit';
      String value = body;
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(editing ? 'Edit message' : 'Delete message?'),
          content: editing
              ? MessageShortcuts(
                  child: TextFormField(
                    contextMenuBuilder: messageSelectionMenu,
                    initialValue: body,
                    autofocus: true,
                    minLines: 1,
                    maxLines: 5,
                    onChanged: (v) => value = v,
                  ),
                )
              : const Text('This removes the text and reactions for everyone.'),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                if (!editing || value.trim().isNotEmpty) {
                  Navigator.pop(ctx, true);
                }
              },
              child: Text(editing ? 'Save changes' : 'Delete for everyone'),
            ),
          ],
        ),
      );
      if (ok != true || !mounted || failed) return;
      if (editing) edited = value.trim();
    }
    try {
      await command(action, {
        'message': id,
        if (edited != null) 'body': edited,
        if (emoji != null) 'emoji': emoji,
      });
    } catch (_) {
      if (mounted) {
        showToast(
          context,
          'Message change unavailable. Refresh and try again.',
        );
      }
    }
    if (mounted) await load();
  }

  Future<void> _reaction(Map row, [String? quick]) async {
    final emoji = quick ?? await pickReaction(context, widget.api);
    if (!mounted || emoji == null || failed) return;
    final current = lines.where((item) => item['id'] == row['id']).firstOrNull;
    if (current == null || current['deleted'] == true) return;
    final counts = current['reactions'] as Map? ?? const {};
    if (counts.length >= 20 && !counts.containsKey(emoji)) {
      showToast(context, 'This message already has 20 different reactions.');
      return;
    }
    final mine = current['mine'] as List? ?? const [];
    await lineAction(
      current,
      mine.contains(emoji) ? 'unreact' : 'react',
      emoji: emoji,
    );
  }

  Widget lineMenu(Map row) {
    final selected = (row['mine'] as List? ?? const []);
    final pinned = row['pinned'] == true;
    return PopupMenuButton<String>(
      tooltip: 'Message actions',
      icon: const Icon(Icons.more_horiz, size: 18),
      padding: EdgeInsets.zero,
      constraints: const BoxConstraints(maxWidth: 310),
      onSelected: (action) {
        if (action == 'moreEmoji') {
          _reaction(row);
        } else if (action.startsWith('emoji:')) {
          _reaction(row, action.substring(6));
        } else {
          lineAction(row, action);
        }
      },
      itemBuilder: (_) => [
        for (final (action, label, icon) in [
          if (members.length > 1) ('reply', 'Reply', Icons.reply),
          ('copy', 'Copy text', Icons.copy_outlined),
          ('moreEmoji', 'More emoji', Icons.add_reaction_outlined),
          pinned
              ? ('unpin', 'Unpin', Icons.push_pin)
              : ('pin', 'Pin', Icons.push_pin_outlined),
          if (row['author'] == self) ...[
            ('edit', 'Edit message', Icons.edit_outlined),
            ('delete', 'Delete message', Icons.delete_outline),
          ],
        ])
          PopupMenuItem(
            value: action,
            child: Row(
              children: [
                Icon(icon, size: 17),
                const SizedBox(width: 10),
                Text(label),
              ],
            ),
          ),
        const PopupMenuDivider(),
        PopupMenuItem(
          padding: const EdgeInsets.symmetric(horizontal: 6),
          child: Builder(
            builder: (menu) => Wrap(
              children: [
                for (final emoji in const ['👍', '❤️', '😂', '🎉', '😢', '👀'])
                  Tooltip(
                    message: selected.contains(emoji)
                        ? 'Remove $emoji'
                        : 'React $emoji',
                    child: TextButton(
                      style: TextButton.styleFrom(
                        padding: EdgeInsets.zero,
                        backgroundColor: selected.contains(emoji)
                            ? Theme.of(context).colorScheme.primaryContainer
                            : null,
                        minimumSize: const Size(40, 40),
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                      onPressed: () => Navigator.pop(menu, 'emoji:$emoji'),
                      child: Text(emoji, style: const TextStyle(fontSize: 18)),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  String replyLabel() {
    for (final row in lines) {
      if (row['id'] == reply) {
        if (row['deleted'] == true) return 'Message deleted · cancel reply';
        return 'Replying to ${name(row["author"])} · ${messagePreview(row["body"])}';
      }
    }
    return 'Replying to an earlier message';
  }

  String? editedName;
  String name(String id) => id == self ? 'You' : widget.names[id] ?? 'Member';
  Future<void> chooseFile([PlatformFile? dropped]) async {
    final token = widget.api.token;
    final target = widget.id;

    final picked = await pickPrivateFile(context, dropped);
    if (!mounted ||
        picked == null ||
        token != widget.api.token ||
        target != widget.id ||
        !loaded ||
        failed ||
        managing ||
        members.length < 2 ||
        sending) {
      return;
    }
    setState(() {
      file = picked;
      attempt = null;
      nonce = null;
      retry = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = tokensOf(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(
          failed
              ? 'Group unavailable'
              : managing
              ? 'Manage group'
              : pins
              ? 'Pinned messages'
              : title ?? widget.title,
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          if (loaded && !failed && !managing) ...[
            if (!searching && !pins)
              ConversationCall(
                api: widget.api,
                target: widget.id,
                name: title ?? widget.title,
                group: true,
              ),
            IconButton(
              tooltip: searching ? 'Close search' : 'Search group',
              icon: Icon(searching ? Icons.close : Icons.search),
              onPressed: () => updateFilter(showSearch: !searching),
            ),
            IconButton(
              tooltip: pins ? 'All messages' : 'Pinned messages',
              icon: Icon(pins ? Icons.push_pin : Icons.push_pin_outlined),
              onPressed: () => updateFilter(showPins: !pins),
            ),
          ],
          if (mine)
            IconButton(
              tooltip: managing ? 'Back to group' : 'Manage group',
              icon: Icon(
                managing
                    ? Icons.forum_outlined
                    : Icons.manage_accounts_outlined,
              ),
              onPressed: () {
                setState(() {
                  managing = !managing;
                  editedName = null;
                  search = '';
                });
                if (!managing) {
                  WidgetsBinding.instance.addPostFrameCallback((_) {
                    if (mounted) mark();
                  });
                }
              },
            ),
          IconButton(
            tooltip: 'Refresh group',
            icon: const Icon(Icons.refresh),
            onPressed: () => load(),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: !loaded
          ? const Center(child: CircularProgressIndicator())
          : failed
          ? Center(
              child: TextButton.icon(
                onPressed: () => load(),
                icon: const Icon(Icons.refresh),
                label: const Text('Group unavailable · Try again'),
              ),
            )
          : managing
          ? management()
          : Column(
              children: [
                if (searching)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(12, 6, 12, 0),
                    child: TextField(
                      controller: filter,
                      autofocus: true,
                      maxLength: 120,
                      decoration: const InputDecoration(
                        prefixIcon: Icon(Icons.search),
                        hintText: 'Search messages',
                        counterText: '',
                      ),
                      onSubmitted: (_) => updateFilter(),
                      onChanged: (_) {
                        debounce?.cancel();
                        debounce = Timer(
                          const Duration(milliseconds: 300),
                          () => updateFilter(),
                        );
                      },
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 8,
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.lock_outline, size: 15, color: t.muted),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          members.map(name).join(' · '),
                          style: TextStyle(color: t.muted, fontSize: 12),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (before > 0)
                        TextButton(
                          onPressed: () => load(page: 0),
                          child: const Text('Latest messages'),
                        ),
                    ],
                  ),
                ),
                Expanded(
                  child: lines.isEmpty
                      ? Center(
                          child: Text(
                            query.isNotEmpty
                                ? 'No matching messages'
                                : pins
                                ? 'No pinned messages'
                                : members.length < 2
                                ? 'Waiting for a friend to accept.'
                                : before == 0
                                ? 'Start the conversation.'
                                : 'No earlier messages.',
                            style: TextStyle(color: t.muted),
                          ),
                        )
                      : ListView.builder(
                          controller: scroll,
                          reverse: true,
                          padding: const EdgeInsets.all(14),
                          itemCount:
                              lines.length + (lines.length == 100 ? 1 : 0),
                          itemBuilder: (context, index) {
                            if (index == lines.length) {
                              return TextButton(
                                onPressed: () => load(page: lines.last['id']),
                                child: const Text('Earlier messages'),
                              );
                            }
                            final row = lines[index];
                            final mine = row['author'] == self;
                            if (row['deleted'] == true) {
                              return Padding(
                                padding: const EdgeInsets.all(8),
                                child: Text(
                                  'Message deleted',
                                  style: TextStyle(
                                    color: t.muted,
                                    fontStyle: FontStyle.italic,
                                  ),
                                ),
                              );
                            }
                            final reactions =
                                (row['reactions'] as Map? ?? const {});
                            final selected = (row['mine'] as List? ?? const []);
                            final date = DateTime.parse(row['at']).toLocal();
                            final local = MaterialLocalizations.of(context);
                            return Align(
                              alignment: mine
                                  ? Alignment.centerRight
                                  : Alignment.centerLeft,
                              child: Container(
                                margin: const EdgeInsets.only(top: 6),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 8,
                                ),
                                constraints: BoxConstraints(
                                  maxWidth:
                                      MediaQuery.sizeOf(context).width * .76,
                                ),
                                decoration: BoxDecoration(
                                  color: mine ? t.accentWeak : t.paper2,
                                  border:
                                      widget.mention == row['id'] && before > 0
                                      ? Border.all(
                                          color: Theme.of(
                                            context,
                                          ).colorScheme.primary,
                                        )
                                      : null,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        if (row['pinned'] == true)
                                          const Icon(Icons.push_pin, size: 14),
                                        Flexible(
                                          child: Text(
                                            name(row['author']),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                              fontSize: 12,
                                              fontWeight: FontWeight.w600,
                                              color: t.accent2,
                                            ),
                                          ),
                                        ),
                                        if (row['edited'] == true)
                                          Text(
                                            ' · edited',
                                            style: TextStyle(
                                              color: t.muted,
                                              fontSize: 11,
                                            ),
                                          ),
                                        lineMenu(row),
                                      ],
                                    ),
                                    if (row['reply_to'] != null)
                                      Text(
                                        '↳ ${messagePreview(row["preview"] ?? "Message deleted")}',
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          color: t.muted,
                                          fontSize: 12,
                                        ),
                                      ),
                                    MessageBody(
                                      row['body'],
                                      key: ValueKey(row['id']),
                                    ),
                                    if (row['filename'] != null)
                                      PrivateDownload(
                                        api: widget.api,
                                        key: ValueKey((
                                          widget.api.drafts,
                                          widget.id,
                                          row['id'],
                                        )),
                                        name: row['filename'],
                                        fetch: () => command('download', {
                                          'message': row['id'],
                                        }),
                                      ),
                                    if (reactions.isNotEmpty)
                                      ReactionStrip(
                                        counts: reactions.cast<String, int>(),
                                        selected: selected.cast<String>(),
                                        toggle: (e) => _reaction(row, e),
                                        more: () => _reaction(row),
                                      ),
                                    Text(
                                      '${local.formatShortDate(date)} · ${local.formatTimeOfDay(TimeOfDay.fromDateTime(date))}',
                                      style: TextStyle(
                                        fontSize: 11,
                                        color: t.muted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                ),
                if (reply != null)
                  ListTile(
                    dense: true,
                    leading: const Icon(Icons.reply),
                    title: Text(
                      replyLabel(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: IconButton(
                      tooltip: 'Cancel reply',
                      icon: const Icon(Icons.close),
                      onPressed: () => setState(() {
                        reply = null;
                        retry = false;
                      }),
                    ),
                  ),
                if (retry)
                  TextButton.icon(
                    onPressed: send,
                    icon: const Icon(Icons.refresh),
                    label: const Text('Send unconfirmed · Retry'),
                  ),
                if (members.length > 1)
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
                        onPressed: sending
                            ? null
                            : () => setState(() {
                                file = null;
                                attempt = null;
                                nonce = null;
                                retry = false;
                              }),
                        icon: const Icon(Icons.close),
                      ),
                    ),
                if (members.length > 1)
                  SafeArea(
                    top: false,
                    child: Padding(
                      padding: const EdgeInsets.all(10),
                      child: Row(
                        children: [
                          IconButton(
                            tooltip: 'Attach private file',
                            icon: const Icon(Icons.attach_file),
                            onPressed: sending ? null : chooseFile,
                          ),
                          Expanded(
                            child: MentionPicker(
                              api: widget.api,
                              controller: input,
                              focus: composeFocus,
                              members: [
                                for (final id in members)
                                  if (self != null && id != self) id,
                              ],
                              child: MessageShortcuts(
                                child: EmojiComposer(
                                  api: widget.api,
                                  maxBytes: 8192,
                                  child: TextField(
                                    contextMenuBuilder: messageSelectionMenu,
                                    controller: input,
                                    focusNode: composeFocus,
                                    onSubmitted: (_) => send(),
                                    textInputAction: TextInputAction.send,
                                    onChanged: (_) {
                                      if (retry) setState(() => retry = false);
                                    },
                                    decoration: const InputDecoration(
                                      hintText: 'Message group',
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                          IconButton(
                            tooltip: 'Send to group',
                            onPressed: sending ? null : send,
                            icon: const Icon(Icons.send),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
    ).withFileDrop(
      editor: composeFocus,
      destination: (widget.api.token, widget.id),
      enabled:
          !sending &&
          loaded &&
          !failed &&
          !managing &&
          members.length > 1 &&
          file == null,
      attach: chooseFile,
    );
  }
}
