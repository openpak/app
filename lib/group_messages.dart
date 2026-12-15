import 'dart:async';
import 'dart:math';
import 'package:flutter/material.dart';
import 'api.dart';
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
  const GroupConversation({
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
  late final ConversationDrafts drafts;
  String get draftKey => "group:${widget.id}";

  @override
  void initState() {
    super.initState();
    drafts = widget.api.drafts;
    final draft = drafts.take(draftKey);
    if (draft != null) {
      input.text = draft.text;
      attempt = draft.attempt;
      nonce = draft.nonce;
      retry = attempt != null && attempt == input.text.trim();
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
      ConversationDraft(input.text, attempt: attempt, nonce: nonce),
    );
    timer?.cancel();
    live.cancel();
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
      final data = await command('history', {'before': page ?? before});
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
    if (sending || body.isEmpty || failed) return;
    if (attempt != body) {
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
      await command('send', {'body': body, 'nonce': nonce!});
      drafts.delivered(draftKey, nonce, body);
      if (!mounted) return;
      attempt = null;
      if (input.text.trim() == body) input.clear();
      await load(page: 0);
    } catch (_) {
      if (mounted) {
        setState(() => retry = input.text.trim() == body);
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

  String? editedName;
  String name(String id) => id == self ? 'You' : widget.names[id] ?? 'Member';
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
              : title ?? widget.title,
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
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
                            members.length < 2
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
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      name(row['author']),
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                        color: t.accent2,
                                      ),
                                    ),
                                    SelectableText(row['body']),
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
                if (retry)
                  TextButton.icon(
                    onPressed: send,
                    icon: const Icon(Icons.refresh),
                    label: const Text('Send unconfirmed · Retry'),
                  ),
                if (members.length > 1)
                  SafeArea(
                    top: false,
                    child: Padding(
                      padding: const EdgeInsets.all(10),
                      child: Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: input,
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
    );
  }
}
