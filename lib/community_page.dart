import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';
import 'theme.dart';
import 'package:intl/intl.dart';

import 'api.dart';
import 'message_body.dart';
import 'emoji_picker.dart';
import 'live.dart';
import 'player_avatar.dart';
import 'community_news.dart';
import 'staff_panel.dart';
import 'post_share.dart';
import 'lobbies.dart';
import 'network_status.dart';
import 'open_url.dart';

import 'support_page.dart';
import 'verse_feed.dart';
import 'mentions.dart';

/// Uses the same baseline and bottom border as the right-pane app bars.
class CommunityHeader extends StatelessWidget {
  const CommunityHeader({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final flat = DesktopChrome.of(context);
    return Container(
      height: theme.appBarTheme.toolbarHeight ?? kToolbarHeight,
      decoration: BoxDecoration(
        color: flat ? theme.appBarTheme.backgroundColor : null,
        gradient: flat ? null : sectionGradient(context),
        border: Border(
          bottom: BorderSide(
            color: theme.dividerTheme.color ?? theme.dividerColor,
          ),
        ),
      ),
      child: child,
    );
  }
}

PopupMenuItem<String> notificationEntry(String scope, Map selected) {
  final muted =
      selected['${scope}_muted'] ??
      (scope == 'channel' && selected['muted'] == true);
  final target = switch (scope) {
    'channel' => '#${selected['name']}',
    'category' => selected['notification_group'],
    _ => 'whole app',
  };
  return PopupMenuItem(
    value: scope,
    child: Row(
      children: [
        Icon(
          muted
              ? Icons.notifications_active_outlined
              : Icons.notifications_off_outlined,
          size: 18,
        ),
        const SizedBox(width: 10),
        Flexible(child: Text("${muted ? 'Unmute' : 'Mute'} $target")),
      ],
    ),
  );
}

class CommunityPage extends StatefulWidget {
  const CommunityPage({
    super.key,
    required this.api,
    this.sidebar,
    this.contentPane,
    this.onShowChannel,
    this.titles,
    this.commands,
    this.onUnread,
  });
  final Widget Function(
    List<Map> channels,
    String current,
    ValueChanged<String> select,
  )?
  sidebar;
  final Widget Function(Widget channel, Widget calendar)? contentPane;
  final VoidCallback? onShowChannel;
  final Future<List<CatalogItem>>? titles;
  final Stream<String>? commands;
  final ValueChanged<int>? onUnread;
  final OpenPakApi api;

  @override
  State<CommunityPage> createState() => _CommunityPageState();
}

class _CommunityPageState extends State<CommunityPage> {
  final verseSearch = ValueNotifier(0);
  final timeline = ScrollController();
  final composer = FocusNode();
  Completer<void>? activeRequest;
  void jumpToLatest() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && timeline.hasClients) {
        timeline.jumpTo(0);
      }
    });
  }

  final draft = TextEditingController();
  late final Timer timer;
  StreamSubscription<String>? commands, live;
  late final Future<List<CatalogItem>> catalogue;
  final target = TextEditingController();
  final role = TextEditingController();
  List<Map> archive = [];
  Map? rulePost;
  bool newsFailed = false, searching = false;
  Future<void> readArchive() async {
    try {
      final items = await widget.api.communityNews();
      if (mounted) {
        setState(() {
          archive = (items['items'] as List? ?? []).cast<Map>();
          rulePost = items['rules'] as Map?;
          newsFailed = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => newsFailed = true);
    }
  }

  Map<String, dynamic>? snapshot;
  bool reviewing = false, retrySend = false;
  bool unavailable = false;
  String channel = 'updates';
  bool earlier = false;
  String? nonce, eventID;
  int capacity = 0, reply = 0, before = 0;
  String scope = 'channel',
      capability = 'view',
      effect = 'inherit',
      kind = 'role',
      inspection = '';
  final category = TextEditingController();

  @override
  void initState() {
    super.initState();
    readArchive();
    catalogue =
        widget.titles ??
        widget.api.requests().catchError((Object _) => <CatalogItem>[]);
    commands = widget.commands?.listen((cmd) {
      if (cmd.startsWith('mute/') || cmd.startsWith('unmute/')) {
        final parts = cmd.split('/');
        refresh(parts.first, {'scope': 'category', 'target': parts.last});
      } else if (cmd.startsWith('room/')) {
        refresh('list', {'channel': cmd.substring(5)});
      } else if (cmd == 'updates') {
        refresh('list', {'channel': 'updates'});
      } else if (cmd == 'read_all') {
        refresh('read_all');
      } else {
        refresh();
      }
    });
    refresh();
    live = LiveChanges.of(widget.api).events.listen((event) async {
      if (event != 'ready' && event != 'channel') return;
      final request = activeRequest;
      if (request != null) await request.future;
      if (mounted) await refresh();
    });
    timer = Timer.periodic(const Duration(seconds: 8), (_) {
      if (WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed &&
          ModalRoute.of(context)?.isCurrent == true) {
        refresh();
      }
    });
  }

  @override
  void dispose() {
    verseSearch.dispose();
    commands?.cancel();
    live?.cancel();
    timer.cancel();
    timeline.dispose();
    composer.dispose();
    draft.dispose();
    target.dispose();
    role.dispose();
    category.dispose();
    super.dispose();
  }

  Future<void> refresh([
    String action = 'list',
    Map<String, Object> args = const {},
  ]) async {
    final origin = channel;
    while (activeRequest != null) {
      if (action == 'list' && args.isEmpty) return;
      await activeRequest!.future;
      if (!mounted || origin != channel && args['channel'] == null) return;
      if (action == 'send' && (nonce != args['nonce'] || snapshot == null)) {
        return;
      }
    }
    activeRequest = Completer<void>();
    if (reviewing && action == 'list' && args.isEmpty) action = 'queue';
    if ((args['channel'] != null && args['channel'] != channel) ||
        action == 'send' ||
        action == 'queue') {
      searching = false;
      before = 0;
    }
    if (args['before'] is int) {
      before = args['before'] as int;
    }
    final prior = snapshot?['posts'] as List? ?? [];
    final reading =
        action == 'list' &&
        args.isEmpty &&
        before == 0 &&
        prior.isNotEmpty &&
        timeline.hasClients &&
        timeline.position.axisDirection == AxisDirection.up &&
        timeline.offset > 60;
    final text = draft.text;
    try {
      final result = await widget.api.community({
        'action': action,
        if (before > 0) 'before': before,
        if (reading) 'before': (prior.last['id'] as int) + 1,

        'channel': channel,
        ...args,
      });
      if (!mounted) return;
      setState(() {
        if (action == 'preview' || action == 'audit') {
          final v = result['preview'] as Map?;
          inspection = v != null
              ? (v['name'] == ''
                    ? 'Hidden'
                    : [
                        'Can view',
                        for (final k in ['history', 'write', 'react', 'manage'])
                          if (v[k] == true) k,
                      ].join(' · '))
              : (result['audit'] as List? ?? [])
                    .map(
                      (a) =>
                          "${a['at']} · ${a['actor']} · ${a['action']} ${a['subject'] ?? ''}",
                    )
                    .join('\n');
          if (inspection.isEmpty) inspection = 'No changes';
          return;
        }
        if (channel != result['channel'] ||
            action == 'override' ||
            action == 'category' ||
            !(result['roles'] as List).contains('admin')) {
          inspection = '';
          target.clear();
          role.clear();
          category.clear();
        }
        if (channel != result['channel'] ||
            !(result['channels'] as List).any(
              (c) => c['name'] == result['channel'] && c['write'] == true,
            ) ||
            (action == 'send' && draft.text == text)) {
          retrySend = false;
          draft.clear();
          resetFile();
          nonce = null;
          eventID = null;
          capacity = reply = 0;
        }
        if (eventID != null &&
            !(result['events'] as List? ?? []).any(
              (e) =>
                  e['id'] == eventID &&
                  DateTime.parse(e['end']).isAfter(DateTime.now()),
            )) {
          eventID = null;
          nonce = null;
          capacity = reply = 0;
          draft.clear();
          resetFile();
        }
        final changed = channel != result['channel'];
        if (changed) {
          earlier = args['before'] != null;
          toolsOpen = false;
          searching = false;
        }
        if (changed || action == 'send' || args['before'] != null) {
          jumpToLatest();
        }
        channel = result['channel'] as String;
        reviewing = action == 'queue';
        snapshot = result;
        unavailable = false;
      });
      if (result['channels'] is List) {
        widget.onUnread?.call(
          (result['channels'] as List)
              .where(
                (c) =>
                    c['name'] != 'welcome' &&
                    c['unread'] == true &&
                    c['muted'] != true,
              )
              .length,
        );
      }
      if (action == 'report' && mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('Report submitted')));
      }
    } catch (e) {
      if (!mounted) return;
      widget.onUnread?.call(0);
      final transient = e is! ApiException || e.statusCode >= 500;
      setState(() {
        reviewing = false;
        snapshot = null;
        unavailable = true;
        if (transient &&
            (action == 'send' || retrySend) &&
            nonce != null &&
            draft.text == text) {
          retrySend = true;
          inspection = '';
          target.clear();
          role.clear();
          category.clear();
          return;
        }
        retrySend = false;
        draft.clear();
        resetFile();
        target.clear();
        role.clear();
        category.clear();
        inspection = '';
        searching = false;
        before = 0;
        eventID = null;
        channel = 'updates';
        nonce = null;
        capacity = reply = 0;
      });
    } finally {
      activeRequest!.complete();
      activeRequest = null;
    }
  }

  Widget choice(
    String label,
    String current,
    List<String> options,
    ValueChanged<String> change,
  ) => DropdownButtonFormField<String>(
    decoration: InputDecoration(labelText: label),
    initialValue: current,
    items: [
      for (final option in options)
        DropdownMenuItem(value: option, child: Text(option)),
    ],
    onChanged: (v) {
      if (v != null) setState(() => change(v));
    },
  );

  String? filename, fileData;
  bool toolsOpen = false;
  void resetFile() {
    filename = null;
    fileData = null;
  }

  void notify(String message) {
    if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(message)));
    }
  }

  Future<void> attach() async {
    final room = channel;
    try {
      final file = (await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['png', 'jpg', 'jpeg', 'log', 'txt'],
        withData: false,
      ))?.files.single;
      if (file == null) return;
      if (file.size == 0 ||
          file.size > 1048576 ||
          !RegExp(
            r'^[a-zA-Z0-9][a-zA-Z0-9_. ()-]{0,95}$',
          ).hasMatch(file.name)) {
        notify('Choose a file up to 1 MiB with a short, simple filename.');
        return;
      }
      final bytes = file.bytes ?? await File(file.path!).readAsBytes();
      if (!mounted || room != channel || snapshot == null || capacity != 0) {
        return;
      }
      setState(() {
        filename = file.name;
        fileData = base64Encode(bytes);
        nonce = null;
        retrySend = false;
      });
    } catch (_) {
      notify('Unable to open the file.');
    }
  }

  Future<void> download(Map p) async {
    try {
      final room = channel;
      final data = await widget.api.community({
        'action': 'download',
        'post': p['id'],
        'channel': room,
      });
      if (!mounted || channel != room || snapshot == null) return;
      final bytes = base64Decode(data['attachment']);
      final path = await FilePicker.platform.saveFile(
        fileName: p['filename'],
        bytes: bytes,
      );
      if (path != null && !(Platform.isAndroid || Platform.isIOS)) {
        await File(path).writeAsBytes(bytes);
      }
      if (path != null) notify('Attachment saved');
    } catch (_) {
      notify(
        'Cannot save this attachment. Check channel access and try again.',
      );
    }
  }

  void send() {
    if (draft.text.trim().isEmpty && filename == null) return;
    final random = Random.secure();
    nonce ??= List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
    if (widget.sidebar != null) composer.requestFocus();
    refresh('send', {
      'body': draft.text.trim().isEmpty ? 'Attachment' : draft.text,
      if (filename != null) ...{'filename': filename!, 'attachment': fileData!},
      'nonce': nonce!,
      'post': reply,
      'capacity': capacity,
      if (eventID != null) 'event': eventID!,
    });
  }

  Widget eventCard(Map e, bool writable, {bool calendar = false}) {
    final now = DateTime.now(),
        start = DateTime.parse(e['start']).toLocal(),
        end = DateTime.parse(e['end']).toLocal();
    final live = !now.isBefore(start) && now.isBefore(end);
    final muted = (snapshot?['channels'] as List? ?? []).any(
      (c) => c['name'] == e['channel'] && c['muted'] == true,
    );
    final due = e['remind'] == true && live && !muted;
    if (!calendar && channel != 'updates' && channel != e['channel'] && !due) {
      return const SizedBox.shrink();
    }
    final local = MaterialLocalizations.of(context);
    String date(DateTime dt) => local.formatShortDate(dt);
    String time(DateTime dt) => local.formatTimeOfDay(
      TimeOfDay.fromDateTime(dt),
      alwaysUse24HourFormat: true,
    );
    final when =
        '${date(start)}  ·  ${time(start)} – ${DateUtils.isSameDay(start, end) ? "" : "${date(end)} "}${time(end)}';
    void remind() => refresh(e['remind'] == true ? 'forget' : 'remind', {
      'event': e['id'] as String,
    });
    void players() {
      if (calendar) widget.onShowChannel?.call();
      refresh('list', {'channel': e['channel'] as String});
    }

    if (calendar) {
      final saved = e['remind'] == true;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 10,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: live
                      ? const Color(0xff174643)
                      : const Color(0xff243f5b),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  live ? '●  LIVE NOW' : 'UPCOMING',
                  style: TextStyle(
                    color: live
                        ? const Color(0xff75e4c9)
                        : const Color(0xffaecbff),
                    fontSize: 12,
                    letterSpacing: .7,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              Text(
                e['game'],
                style: const TextStyle(
                  color: Color(0xffbed1e1),
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            e['title'],
            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              const Icon(Icons.schedule, size: 17, color: Color(0xffacc2d2)),
              const SizedBox(width: 7),
              Expanded(
                child: Text(
                  when,
                  style: const TextStyle(color: Color(0xffc7d7e3)),
                ),
              ),
            ],
          ),
          if ((e['code'] as String? ?? '').isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: SelectableText(
                "Room code   ${e['code']}",
                style: const TextStyle(
                  letterSpacing: 1,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              FilledButton.icon(
                onPressed: players,
                icon: const Icon(Icons.group_outlined, size: 17),
                label: const Text('Find players'),
              ),
              OutlinedButton.icon(
                onPressed: remind,
                icon: Icon(
                  saved
                      ? Icons.notifications_active_outlined
                      : Icons.notifications_none,
                  size: 17,
                ),
                label: Text(saved ? 'Remove reminder' : 'Remind me'),
              ),
            ],
          ),
        ],
      );
    }
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      color: live ? const Color(0xff123436) : const Color(0xff162534),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: live ? const Color(0xff317368) : const Color(0xff283a4b),
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 10,
              runSpacing: 4,
              children: [
                Text(
                  due
                      ? 'REMINDER'
                      : live
                      ? '●  LIVE NOW'
                      : now.isBefore(start)
                      ? 'UPCOMING'
                      : 'ENDED',
                  style: const TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 1,
                    color: Color(0xff70e5d3),
                  ),
                ),
                Text(
                  when,
                  style: const TextStyle(
                    fontSize: 13,
                    color: Color(0xffbbcbd7),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              "${e['game']} · ${e['title']}",
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
            if (e['detail'] != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  e['detail'],
                  style: const TextStyle(fontSize: 14, height: 1.55),
                ),
              ),
            if (now.isBefore(end) && e['code'] != null)
              SelectableText(
                "Room code  ${e['code']}",
                style: const TextStyle(fontSize: 14),
              ),
            Wrap(
              children: [
                if (now.isBefore(end))
                  TextButton(
                    onPressed: remind,
                    child: Text(
                      e['remind'] == true ? 'Remove reminder' : 'Remind me',
                    ),
                  ),
                if (channel != e['channel'])
                  TextButton(
                    onPressed: players,
                    child: const Text('Find players'),
                  ),
                if (channel == e['channel'] && writable && live)
                  TextButton(
                    onPressed: () => setState(() {
                      resetFile();
                      eventID = e['id'];
                      draft.text = e['title'];
                      capacity = 4;
                      nonce = null;
                      reply = 0;
                    }),
                    child: const Text('Plan a room'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget post(Map p, bool mod, bool writable, bool react) {
    final id = p['id'] as int;
    final author = p['author'] as String;
    final body = p['body'] as String;
    final ref = postLink.firstMatch(body);
    final preview = ref == null ? null : snapshot?['previews']?[ref[2]] as Map?;
    final note = body.replaceFirst(postLink, '');
    final size = p['capacity'] as int? ?? 0;
    Widget act(String title, String action) => TextButton(
      onPressed: () => refresh(action, {'post': id}),
      child: Text(title),
    );
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                PlayerAvatar(
                  api: widget.api,
                  peer: author,
                  name: '',
                  self: p['own'] == true,
                  avatarUrl: widget.api.absolute(
                    '/media/avatars/${Uri.encodeComponent(author)}/256',
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    "${p['own'] == true ? 'You' : 'Player ${author.substring(0, min(8, author.length))}'} · #$id${p['created'] == null ? '' : '  ·  ${MaterialLocalizations.of(context).formatTimeOfDay(TimeOfDay.fromDateTime(DateTime.parse(p['created']).toLocal()))}'}",
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            if (p['pinned'] == true) const Text('Pinned'),
            if (mod && p['review'] != null) Text("Pakka · ${p['review']}"),
            if (p['reply'] != null) Text('Reply to #${p['reply']}'),
            if (note.isNotEmpty)
              MessageBody(
                note,
                key: ValueKey(id),
                style: const TextStyle(fontSize: 15, height: 1.45),
              ),

            if (ref != null)
              SharedPost(
                preview: preview,
                open: () async {
                  if (preview == null) return;
                  final original = preview['id'] as int;
                  final origin = preview['channel'] as String;
                  await refresh('list', {
                    'channel': origin,
                    'before': original + 1,
                  });
                  if (channel != origin ||
                      !(snapshot?['posts'] as List? ?? []).any(
                        (p) => p['id'] == original,
                      )) {
                    notify('Original unavailable');
                  }
                },
              ),
            if (p['filename'] != null)
              TextButton.icon(
                onPressed: () => download(p),
                icon: const Icon(Icons.download),
                label: Text(
                  "${p['filename']} · ${((p['size'] as int) / 1024).ceil()} KB",
                ),
              ),
            if (size > 0)
              Text(
                "${p['players'] ?? 0}/$size players · ${p['expires'] == null ? '2h room' : 'until ${DateTime.parse(p['expires']).toLocal()}'}",
              ),
            Wrap(
              children: [
                if (size > 0 && p['joined'] == true)
                  act(p['own'] == true ? 'Close room' : 'Leave', 'leave')
                else if (size > 0 && writable && (p['players'] ?? 0) < size)
                  act('Join room', 'join'),
                if (writable)
                  TextButton(
                    onPressed: () => setState(() {
                      reply = id;
                      nonce = null;
                    }),
                    child: const Text('Reply'),
                  ),
                if (size == 0 && !reviewing && ref == null)
                  TextButton.icon(
                    onPressed: () async {
                      final dest = await sharePost(
                        context,
                        widget.api,
                        channel,
                        p,
                        (snapshot!['channels'] as List).cast<Map>(),
                      );
                      if (dest != null) {
                        notify('Shared to #$dest');
                      }
                    },
                    icon: const Icon(Icons.shortcut, size: 16),
                    label: const Text('Share'),
                  ),
                if (react)
                  act(
                    "${p['liked'] == true ? '♥' : '♡'} ${p['likes'] ?? 0}",
                    p['liked'] == true ? 'unlike' : 'like',
                  ),
                if (mod)
                  act(
                    p['pinned'] == true ? 'Unpin' : 'Pin',
                    p['pinned'] == true ? 'unpin' : 'pin',
                  ),
                if (p['own'] != true) act('Report', 'report'),
                if (mod || p['own'] == true) act('Remove', 'remove'),
                if (mod && p['reported'] == true)
                  act('Dismiss report', 'dismiss'),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final channels = (snapshot?['channels'] as List? ?? []).cast<Map>();
    // Events and groups still reference these rooms outside navigation.
    const hiddenRooms = {
      'welcome',
      'splatoon',
      'mario-kart',
      'minecraft',
      'openmaker',
    };
    final navigation = channels
        .where((c) => !hiddenRooms.contains(c['name']))
        .toList();
    final posts = (snapshot?['posts'] as List? ?? []).cast<Map>();
    final roles = snapshot?['roles'] as List? ?? [];
    final selected = channels.where((c) => c['name'] == channel).firstOrNull;
    final staff =
        !reviewing &&
        staffTools.contains(channel) &&
        selected?['private'] == true &&
        ((channel == 'logs' && selected?['activity'] == true) ||
            (selected?['history'] == true && selected?['manage'] == true));
    final roomUrl = selected?['verse_url'] as String?;
    final mapped =
        roomUrl != null &&
        selected?['private'] != true &&
        selected?['history'] == true;
    final showRoom =
        mapped && !earlier && !reviewing && !toolsOpen && !searching;
    final write = !mapped && !staff && !reviewing && selected?['write'] == true;
    final desktop = widget.sidebar != null;
    final status =
        channel == 'status' && selected != null && selected['history'] != false;
    final news = <Map>[
      if (channel == 'rules' &&
          selected != null &&
          selected['history'] != false &&
          rulePost != null)
        rulePost!,
      if (channel == 'updates' &&
          selected != null &&
          selected['history'] != false) ...[
        ...(snapshot?['announcements'] as List? ?? []).cast<Map>(),
        ...archive,
      ],
    ];

    if (channel == 'updates') {
      news.sort(
        (a, b) => (a['date'] ?? '9999').toString().compareTo(
          (b['date'] ?? '9999').toString(),
        ),
      );
    }
    final bottomUp =
        !staff &&
        !reviewing &&
        !status &&
        !toolsOpen &&
        channel != 'rules' &&
        (posts.isNotEmpty || news.isNotEmpty);
    List<Widget> ordered(List<Widget> items) =>
        bottomUp ? items.reversed.toList() : items;
    final now = DateTime.now();
    final events = (snapshot?['events'] as List? ?? [])
        .cast<Map>()
        .where(
          (e) =>
              DateTime.parse(e['end']).isAfter(now) &&
              (channel == 'updates' ||
                  channel == e['channel'] ||
                  e['remind'] == true &&
                      !DateTime.parse(e['start']).isAfter(now)),
        )
        .toList();
    final upcoming = events
        .where((e) => DateTime.parse(e['start']).isAfter(now))
        .toList();
    final subtitle = reviewing
        ? 'Reports and flagged messages'
        : switch (channel) {
            'help' => 'Ask a question in English.',
            'ayuda' => 'Pregúntanos en español.',
            'ajuda' => 'Faça a sua pergunta em português.',
            'bugs' => 'Include your device and game version.',
            'suggestions' => 'Suggest improvements to OpenPak.',
            'updates' => 'News from Pakka',
            'rules' => 'Community guidelines',
            'status' => 'Services across all networks',
            'staff' => 'Private staff discussion',
            'tickets' => 'Player support',
            'moderation' => 'Review reports and appeals',
            'alerts' => 'Service incidents and reports',
            'logs' => 'Staff activity',
            'english' =>
              mapped
                  ? 'OpenVerse discussions in English'
                  : 'Community chat in English',
            'deutsch' => 'Unterhalte dich auf Deutsch.',
            'español' => 'Conversa en español.',
            'français' => 'Discutez en français.',
            'italiano' => 'Parliamo in italiano.',
            'português' => 'Converse em português.',
            _ =>
              selected?['private'] == true
                  ? 'Private channel'
                  : selected?['category'] == 'platforms'
                  ? 'Platform discussion'
                  : write
                  ? 'Community discussion'
                  : 'Read-only channel',
          };
    final empty =
        !staff &&
        !toolsOpen &&
        !unavailable &&
        selected != null &&
        !status &&
        channel != 'rules' &&
        channel != 'updates' &&
        posts.isEmpty &&
        (reviewing || events.isEmpty) &&
        before == 0 &&
        (snapshot?['notices'] ?? []).isEmpty &&
        (snapshot?['appeals'] ?? []).isEmpty;
    final page = Scaffold(
      appBar: desktop
          ? null
          : AppBar(
              flexibleSpace: const SectionSurface(),
              title: const Text('Community'),
              actions: [
                IconButton(
                  tooltip: 'Mentions',
                  icon: const Icon(Icons.alternate_email),
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => MentionsPage(api: widget.api),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Game reports',
                  icon: const Icon(Icons.how_to_vote_outlined),
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) =>
                          GameResults(api: widget.api, catalogue: catalogue),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Lobbies',
                  icon: const Icon(Icons.groups_outlined),
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) =>
                          Lobbies(api: widget.api, catalogue: catalogue),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Help & tickets',
                  icon: const Icon(Icons.support_agent),
                  onPressed: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => SupportPage(api: widget.api),
                    ),
                  ),
                ),
              ],
            ),
      body: SafeArea(
        child: Column(
          children: [
            Material(
              color: const Color(0xff111e2a),
              child: CommunityHeader(
                key: const ValueKey("room-header"),
                child: Padding(
                  padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 14, 0),
                  child: Row(
                    children: [
                      Icon(
                        channel == 'updates'
                            ? Icons.campaign_outlined
                            : selected?['private'] == true
                            ? Icons.lock_outline
                            : Icons.tag,
                        color: desktop
                            ? const Color(0xff9aafbe)
                            : const Color(0xff70e5d3),
                        size: desktop ? 19 : 23,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              reviewing
                                  ? 'Report queue'
                                  : status
                                  ? 'Network status'
                                  : channel == 'updates'
                                  ? 'Updates'
                                  : channel == 'staff'
                                  ? 'staff-chat'
                                  : channel,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontWeight: desktop
                                    ? FontWeight.w600
                                    : FontWeight.w800,
                                fontSize: desktop ? 14 : 15,
                                height: 1.2,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Tooltip(
                              message: subtitle,
                              child: Text(
                                subtitle,
                                overflow: TextOverflow.ellipsis,
                                maxLines: 1,
                                style: const TextStyle(
                                  fontSize: 12,
                                  height: 1.25,
                                  color: Color(0xffadbed0),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      if (selected != null) ...[
                        if (desktop &&
                            mapped &&
                            !reviewing &&
                            !toolsOpen &&
                            !searching)
                          IconButton(
                            tooltip: earlier
                                ? 'Back to OpenVerse'
                                : 'Earlier messages',
                            onPressed: () => setState(() => earlier = !earlier),
                            icon: Icon(
                              earlier ? Icons.forum_outlined : Icons.history,
                              size: 19,
                            ),
                          ),
                        if (!staff &&
                            !reviewing &&
                            !status &&
                            selected['history'] != false)
                          IconButton(
                            tooltip: showRoom
                                ? 'Search posts'
                                : mapped
                                ? 'Search earlier messages'
                                : 'Search',
                            onPressed: showRoom
                                ? () => verseSearch.value++
                                : () => setState(() => searching = !searching),
                            icon: const Icon(Icons.search, size: 21),
                          ),
                        PopupMenuButton<String>(
                          tooltip: 'Notification settings',
                          onSelected: (scope) {
                            final muted =
                                selected['${scope}_muted'] ??
                                (scope == 'channel' &&
                                    selected['muted'] == true);
                            refresh(muted ? 'unmute' : 'mute', {
                              'scope': scope,
                            });
                          },
                          icon: Icon(
                            selected['muted'] == true
                                ? Icons.notifications_off_outlined
                                : Icons.notifications_outlined,
                            size: 20,
                            color: desktop ? const Color(0xffa4b4c3) : null,
                          ),
                          itemBuilder: (_) => [
                            for (final scope in [
                              'channel',
                              if (selected['notification_group'] != null) ...[
                                'category',
                                'app',
                              ],
                            ])
                              notificationEntry(scope, selected),
                          ],
                        ),
                        IconButton(
                          tooltip: 'Channel settings',
                          isSelected: toolsOpen,
                          onPressed: () {
                            setState(() => toolsOpen = !toolsOpen);
                            if (toolsOpen && timeline.hasClients) {
                              timeline.jumpTo(0);
                            }
                          },
                          icon: const Icon(Icons.more_horiz),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
            if (!desktop && navigation.isNotEmpty)
              DropdownButton<String>(
                isExpanded: true,
                value: navigation.any((c) => c['name'] == channel)
                    ? channel
                    : null,
                items: [
                  for (final c in navigation)
                    DropdownMenuItem(
                      value: c['name'] as String,
                      child: Text(
                        "${c['following'] == true ? '★ ' : ''}${c['private'] == true ? 'Private · ' : '# '}${c['name']}${c['unread'] == true && c['muted'] != true ? ' •' : ''}",
                      ),
                    ),
                ],
                onChanged: (v) {
                  if (v != null) refresh('list', {'channel': v});
                },
              ),

            if (!desktop && mapped && !reviewing && !toolsOpen && !searching)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton.icon(
                  onPressed: () => setState(() => earlier = !earlier),
                  icon: Icon(
                    earlier ? Icons.forum_outlined : Icons.history,
                    size: 16,
                  ),
                  label: Text(
                    earlier ? 'Back to OpenVerse' : 'Earlier messages',
                  ),
                ),
              ),
            if (staff &&
                !toolsOpen &&
                (channel == 'tickets' || channel == 'logs'))
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(14, 8, 14, 12),
                  child: StaffPanel(
                    key: ValueKey(channel),
                    api: widget.api,
                    tool: channel,
                    channels: channels,
                    admin: roles.contains('admin'),
                    review: (name) => refresh('queue', {'channel': name}),
                  ),
                ),
              )
            else if (showRoom)
              Expanded(
                child: VerseFeed(
                  key: ValueKey(roomUrl),
                  searchSignal: verseSearch,
                  api: widget.api,
                  game: CatalogItem(
                    id: channel,
                    kind: 'room',
                    name: '#$channel',
                    verseUrl: roomUrl,
                  ),
                  votes: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (channel == 'welcome')
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 16),
                          child: Text(
                            'Welcome to OpenPak! Read the rules, choose your language and visit #help if you need a hand.',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      if (channel == 'rules' && rulePost != null)
                        NewsPost(api: widget.api, item: rulePost!),
                      if (channel == 'rules' && newsFailed)
                        TextButton(
                          onPressed: readArchive,
                          child: const Text('Retry rules'),
                        ),
                    ],
                  ),
                ),
              )
            else
              Expanded(
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    RefreshIndicator(
                      onRefresh: () => refresh(),
                      child: ListView(
                        key: ValueKey((channel, bottomUp, before)),
                        reverse: bottomUp,
                        controller: timeline,
                        padding: const EdgeInsets.all(16),
                        physics: const AlwaysScrollableScrollPhysics(),
                        children: ordered([
                          if (!toolsOpen &&
                              !reviewing &&
                              snapshot?['older'] != null)
                            TextButton(
                              onPressed: () {
                                before = snapshot!['older'];
                                refresh();
                              },
                              child: const Text('Older messages'),
                            ),
                          if (staff && !toolsOpen)
                            StaffPanel(
                              key: ValueKey(channel),
                              api: widget.api,
                              tool: channel,
                              channels: channels,
                              admin: roles.contains('admin'),
                              review: (name) =>
                                  refresh('queue', {'channel': name}),
                            ),
                          if (toolsOpen) ...[
                            if (selected != null) ...[
                              Wrap(
                                crossAxisAlignment: WrapCrossAlignment.center,
                                spacing: 12,
                                runSpacing: 8,
                                children: [
                                  TextButton(
                                    onPressed: () => refresh(
                                      selected['following'] == true
                                          ? 'unfollow'
                                          : 'follow',
                                    ),
                                    child: Text(
                                      selected['following'] == true
                                          ? 'Unfollow'
                                          : 'Follow',
                                    ),
                                  ),
                                  if (snapshot?['older'] != null)
                                    TextButton(
                                      onPressed: () {
                                        before = snapshot!['older'] as int;
                                        refresh();
                                      },
                                      child: const Text('Older messages'),
                                    ),
                                  if (before != 0)
                                    TextButton(
                                      onPressed: () {
                                        before = 0;

                                        refresh();
                                      },
                                      child: const Text('Latest'),
                                    ),
                                  if (selected['manage'] == true)
                                    PopupMenuButton<int>(
                                      onSelected: (n) =>
                                          refresh('slow', {'seconds': n}),
                                      itemBuilder: (_) => [
                                        for (final n in [0, 5, 15, 30, 60, 300])
                                          PopupMenuItem(
                                            value: n,
                                            child: Text(
                                              n == 0 ? 'Off' : '$n seconds',
                                            ),
                                          ),
                                      ],
                                      child: Text(
                                        "Slow mode · ${selected['slow'] ?? 0}s",
                                      ),
                                    ),
                                  if (selected['manage'] == true)
                                    Text(
                                      "${selected['pending'] ?? 0} awaiting Pakka",
                                    ),
                                  if (selected['manage'] == true)
                                    TextButton(
                                      onPressed: () => refresh(
                                        reviewing ? 'list' : 'queue',
                                        {'channel': channel},
                                      ),
                                      child: Text(
                                        reviewing
                                            ? 'Back to chat'
                                            : "Review reports (${selected['reports'] ?? 0})",
                                      ),
                                    ),
                                  if (!reviewing &&
                                      posts.isNotEmpty &&
                                      selected['unread'] == true)
                                    TextButton(
                                      onPressed: () => refresh('read', {
                                        'post': posts
                                            .map((p) => p['id'] as int)
                                            .reduce(max),
                                      }),
                                      child: const Text('Mark read'),
                                    ),
                                ],
                              ),
                            ],
                            if (roles.contains('admin'))
                              ExpansionTile(
                                title: const Text('Roles & private channels'),
                                children: [
                                  TextField(
                                    controller: target,
                                    decoration: const InputDecoration(
                                      labelText: 'Member ID or channel slug',
                                    ),
                                  ),
                                  TextField(
                                    controller: role,
                                    decoration: const InputDecoration(
                                      labelText: 'Role',
                                    ),
                                  ),
                                  Wrap(
                                    children: [
                                      for (final entry in const {
                                        'grant': 'Grant',
                                        'revoke': 'Revoke',
                                        'create_private': 'Create private',
                                        'allow_role': 'Allow role',
                                        'deny_role': 'Remove role',
                                      }.entries)
                                        TextButton(
                                          onPressed: () {
                                            final isMember = [
                                              'grant',
                                              'revoke',
                                            ].contains(entry.key);
                                            refresh(entry.key, {
                                              (isMember ? 'target' : 'channel'):
                                                  target.text.trim(),
                                              'role': role.text.trim(),
                                            });
                                          },
                                          child: Text(entry.value),
                                        ),
                                    ],
                                  ),
                                ],
                              ),
                            if (roles.contains('admin') && selected != null)
                              ExpansionTile(
                                title: Text('Permissions · $channel'),
                                children: [
                                  TextField(
                                    controller: category,
                                    decoration: InputDecoration(
                                      labelText:
                                          "Category · ${selected['category'] ?? ''}",
                                    ),
                                  ),
                                  TextButton(
                                    onPressed: () => refresh('category', {
                                      'category': category.text.trim(),
                                    }),
                                    child: const Text('Move channel'),
                                  ),
                                  choice('Applies to', kind, [
                                    'role',
                                    'member',
                                  ], (v) => kind = v),
                                  TextField(
                                    controller: kind == 'role' ? role : target,
                                    decoration: InputDecoration(
                                      labelText: kind == 'role'
                                          ? 'Role slug'
                                          : 'Member ID',
                                    ),
                                  ),
                                  choice('Scope', scope, [
                                    'channel',
                                    'category',
                                  ], (v) => scope = v),
                                  choice('Permission', capability, [
                                    'view',
                                    'history',
                                    'send',
                                    'react',
                                    'manage',
                                  ], (v) => capability = v),
                                  choice('Decision', effect, [
                                    'inherit',
                                    'deny',
                                    'allow',
                                  ], (v) => effect = v),
                                  Wrap(
                                    children: [
                                      for (final action in [
                                        'preview',
                                        'override',
                                      ])
                                        TextButton(
                                          onPressed: () => refresh(action, {
                                            if (kind == 'role')
                                              'role': role.text.trim()
                                            else
                                              'target': target.text.trim(),
                                            'scope': scope,
                                            'capability': capability,
                                            'effect': effect,
                                          }),
                                          child: Text(
                                            action == 'preview'
                                                ? 'Check current access'
                                                : 'Save rule',
                                          ),
                                        ),
                                      TextButton(
                                        onPressed: () => refresh('audit'),
                                        child: const Text('Recent changes'),
                                      ),
                                    ],
                                  ),
                                  if (inspection.isNotEmpty)
                                    SelectableText(inspection),
                                ],
                              ),

                            const Divider(height: 24),
                          ],
                          if (!toolsOpen && reviewing)
                            TextButton(
                              onPressed: () =>
                                  refresh('list', {'channel': channel}),
                              child: const Text('Back to chat'),
                            ),
                          if (!bottomUp && !toolsOpen && (before > 0))
                            TextButton(
                              onPressed: () {
                                before = 0;

                                refresh();
                              },
                              child: const Text('Latest'),
                            ),
                          for (final n in (snapshot?['notices'] as List? ?? []))
                            Card(
                              child: ListTile(
                                title: Text(
                                  "Private · Pakka #${n['post']} · ${n['status']}",
                                ),
                                subtitle: Text(
                                  "${n['category']} · ${n['count']} of 3 at issue · ${n['issued']}${n['until'] == null ? '' : ' · Original timeout end ${n['until']}'}",
                                ),
                                trailing: n['status'] == 'issued'
                                    ? TextButton(
                                        onPressed: () => refresh('appeal', {
                                          'post': n['post'] as int,
                                        }),
                                        child: const Text('Appeal'),
                                      )
                                    : null,
                              ),
                            ),
                          for (final n in (snapshot?['appeals'] as List? ?? []))
                            Card(
                              child: Column(
                                children: [
                                  Text(
                                    "Private appeal #${n['post']} · ${n['category']}",
                                  ),
                                  Wrap(
                                    children: [
                                      for (final action in [
                                        'reverse',
                                        'uphold',
                                      ])
                                        TextButton(
                                          onPressed: () => refresh(action, {
                                            'post': n['post'] as int,
                                          }),
                                          child: Text(action),
                                        ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          if (!staff && !reviewing && before == 0) ...[
                            if (status) NetworkDashboard(api: widget.api),
                            if (!status &&
                                channel != 'rules' &&
                                (!desktop || channel != 'updates'))
                              for (final ev in events)
                                if (!DateTime.parse(ev['start']).isAfter(now))
                                  eventCard(ev, write),
                            if (!desktop &&
                                !status &&
                                channel != 'rules' &&
                                upcoming.isNotEmpty)
                              ExpansionTile(
                                tilePadding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                ),
                                leading: const Icon(
                                  Icons.calendar_month_outlined,
                                ),
                                title: Text(
                                  'Upcoming events (${upcoming.length})',
                                ),
                                children: [
                                  for (final ev in upcoming)
                                    eventCard(ev, write),
                                ],
                              ),
                            for (final item in news)
                              NewsPost(api: widget.api, item: item),
                            if ((channel == 'updates' || channel == 'rules') &&
                                newsFailed)
                              TextButton(
                                onPressed: readArchive,
                                child: const Text('Retry Pakka news'),
                              ),
                            if (channel == 'updates') ...[
                              if (!desktop)
                                FutureBuilder<List<CatalogItem>>(
                                  future: catalogue,
                                  builder: (_, state) {
                                    final games = {
                                      for (final g
                                          in state.data ?? <CatalogItem>[])
                                        if (g.isTitle &&
                                            g.verseUrl.startsWith(
                                              'https://verse.openpak.org/communities/',
                                            ))
                                          g.name: g.verseUrl,
                                    };
                                    if (games.isEmpty) {
                                      return const SizedBox.shrink();
                                    }
                                    return ExpansionTile(
                                      title: const Text(
                                        'OpenVerse game communities',
                                      ),
                                      children: [
                                        for (final g in games.entries)
                                          ListTile(
                                            title: Text(g.key),
                                            onTap: () => openExternalUrl(
                                              Uri.parse(g.value),
                                            ),
                                          ),
                                      ],
                                    );
                                  },
                                ),
                            ],
                          ],
                          if (unavailable && retrySend)
                            TextButton(
                              onPressed: () => refresh(),
                              child: const Text('Check delivery access'),
                            ),
                          if (unavailable)
                            const Text(
                              'Community pilot unavailable. Pull down to retry.',
                            ),
                          if (!staff)
                            for (final p in posts)
                              post(
                                p,
                                selected?['manage'] == true,
                                write,
                                selected?['react'] == true,
                              ),
                        ]),
                      ),
                    ),
                    if (empty)
                      IgnorePointer(
                        child: Center(
                          child: SingleChildScrollView(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 18,
                              ),
                              child: Column(
                                key: const ValueKey('empty-conversation'),
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  CircleAvatar(
                                    radius: 27,
                                    backgroundColor: const Color(0xff183c40),
                                    child: Icon(
                                      reviewing
                                          ? Icons.task_alt
                                          : Icons.forum_outlined,
                                      color: const Color(0xff70e5d3),
                                      size: 25,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  Text(
                                    reviewing
                                        ? 'No reports to review'
                                        : switch (channel) {
                                            'ayuda' =>
                                              'Todavía no hay mensajes',
                                            'ajuda' => 'Ainda não há mensagens',
                                            _ => 'No messages yet',
                                          },
                                    textAlign: TextAlign.center,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                      fontSize: 17,
                                    ),
                                  ),
                                  if (write) ...[
                                    const SizedBox(height: 4),
                                    Text(
                                      switch (channel) {
                                        'ayuda' =>
                                          'Escribe tu primera pregunta aquí.',
                                        'ajuda' =>
                                          'Faça a primeira pergunta aqui.',
                                        'help' =>
                                          'Ask the first question here.',
                                        _ =>
                                          'Start the conversation in #$channel.',
                                      },
                                      textAlign: TextAlign.center,
                                      style: const TextStyle(
                                        color: Color(0xffadbed0),
                                        fontSize: 13,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    if (bottomUp && before > 0)
                      Align(
                        alignment: Alignment.bottomRight,
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: FilledButton.icon(
                            onPressed: () {
                              before = 0;
                              refresh();
                              jumpToLatest();
                            },
                            icon: const Icon(Icons.arrow_downward),
                            label: const Text('Latest'),
                          ),
                        ),
                      ),
                    Align(
                      alignment: Alignment.topCenter,
                      child: AnimatedSwitcher(
                        duration: const Duration(milliseconds: 170),
                        transitionBuilder: (child, anim) => SlideTransition(
                          position: Tween<Offset>(
                            begin: const Offset(0, -1),
                            end: Offset.zero,
                          ).animate(anim),
                          child: child,
                        ),
                        child:
                            searching &&
                                selected != null &&
                                selected['history'] != false
                            ? ChannelSearch(
                                key: ValueKey(channel),
                                api: widget.api,
                                channel: channel,
                                news: news,
                                close: () => setState(() => searching = false),
                              )
                            : const SizedBox.shrink(),
                      ),
                    ),
                  ],
                ),
              ),
            if (write) ...[
              if (retrySend)
                TextButton(
                  onPressed: send,
                  child: const Text('Delivery unconfirmed · Retry send'),
                ),
              if (eventID != null)
                TextButton(
                  onPressed: () => setState(() {
                    eventID = null;
                    nonce = null;
                    capacity = 0;
                    draft.clear();
                    resetFile();
                  }),
                  child: const Text('Cancel event room'),
                ),
              if (reply != 0)
                TextButton(
                  onPressed: () => setState(() {
                    reply = 0;
                    nonce = null;
                  }),
                  child: Text('Cancel reply to #$reply'),
                ),

              if (filename != null)
                ListTile(
                  dense: true,
                  title: Text(filename!, overflow: TextOverflow.ellipsis),
                  trailing: IconButton(
                    tooltip: 'Remove attachment',
                    onPressed: () => setState(() {
                      resetFile();
                      nonce = null;
                      retrySend = false;
                    }),
                    icon: const Icon(Icons.close),
                  ),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(6, 6, 6, 12),
                child: Row(
                  children: [
                    if (capacity == 0)
                      IconButton(
                        tooltip: 'Attach file · PNG, JPEG, TXT or LOG · 1 MiB',
                        onPressed: attach,
                        icon: const Icon(Icons.attach_file),
                      ),
                    Expanded(
                      child: MessageShortcuts(
                        child: EmojiComposer(
                          api: widget.api,
                          maxBytes: 4000,
                          child: TextField(
                            contextMenuBuilder: messageSelectionMenu,
                            controller: draft,
                            focusNode: composer,
                            onEditingComplete: () {},
                            onChanged: (_) {
                              nonce = null;
                              if (retrySend) setState(() => retrySend = false);
                            },
                            maxLength: 1000,
                            onSubmitted: (_) => send(),
                            decoration: InputDecoration(
                              counterText: '',
                              hintText: capacity == 0
                                  ? 'Message #$channel'
                                  : 'Room for $capacity',
                            ),
                          ),
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Send',
                      onPressed: send,
                      icon: const Icon(Icons.send),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
    if (!desktop) return page;
    return Row(
      children: [
        widget.sidebar!(
          navigation,
          channel,
          (next) => refresh('list', {'channel': next}),
        ),
        SizedBox(
          width: 1,
          child: Column(
            children: [
              const CommunityHeader(child: SizedBox.expand()),
              Expanded(
                child: ColoredBox(
                  color: Theme.of(context).dividerColor,
                  child: const SizedBox.expand(),
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child:
              widget.contentPane?.call(
                page,
                EventCalendar(
                  api: widget.api,
                  titles: catalogue,
                  events: (snapshot?['events'] as List? ?? [])
                      .cast<Map>()
                      .where((e) => DateTime.parse(e['end']).isAfter(now))
                      .toList(),
                  unavailable:
                      unavailable ||
                      (snapshot?['offline'] as List? ?? []).isNotEmpty,
                  card: (e) => eventCard(e, false, calendar: true),
                ),
              ) ??
              page,
        ),
      ],
    );
  }
}

class GameResults extends StatefulWidget {
  const GameResults({
    super.key,
    required this.api,
    this.catalogue,
    this.desktop = false,
    this.game,
    this.initialDevice,
  });
  final Future<List<CatalogItem>>? catalogue;
  final bool desktop;
  final CatalogItem? game;
  final String? initialDevice;
  final OpenPakApi api;
  @override
  State<GameResults> createState() => _GameResultsState();
}

class _GameResultsState extends State<GameResults> {
  List<Map<String, dynamic>> rows = [];
  String filter = '';
  bool busy = true, failed = false;
  @override
  void initState() {
    super.initState();
    device = widget.initialDevice;
    load();
    loadCovers();
  }

  Future<void> load([Map<String, dynamic>? row, bool? works]) async {
    setState(() {
      busy = true;
      failed = false;
    });
    try {
      final next = await widget.api.gameResults({
        if (row != null) ...{
          'game': row['game'] as int,
          'client': row['client'] as String,
          'os': row['os'] as String,
          'works': works!,
        },
      });
      if (!mounted) return;
      setState(() {
        rows = widget.game == null
            ? next
            : next
                  .where((r) => r['game'].toString() == widget.game!.id)
                  .toList();
        if (row != null) choices[choiceKey(row)] = works!;
        busy = false;
      });
      if (row != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              "Result saved for ${row['name']} · ${row['client']} / ${row['os']}",
            ),
          ),
        );
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          busy = false;
          failed = true;
          rows = [];
        });
      }
    }
  }

  String setup(Map r) => r['os'] == 'hardware'
      ? "${r['client']} · Hardware"
      : "${r['client']} · ${r['os']}";
  String? device, console;
  List<CatalogItem> catalogueTitles = [];
  final choices = <(int, String, String), bool>{};
  (int, String, String) choiceKey(Map r) =>
      (r['game'] as int, r['client'] as String, r['os'] as String);
  final Map<String, String> art = {};
  Future<void> loadCovers() async {
    try {
      final titles = await (widget.catalogue ?? widget.api.requests());
      if (mounted) {
        setState(() {
          catalogueTitles = titles
              .where((t) => t.isTitle && t.console.isNotEmpty)
              .toList();
          for (final t in titles) {
            if (t.isTitle && t.artUrl.startsWith('/')) {
              art[t.id] = widget.api.absolute(t.artUrl);
            }
          }
        });
      }
    } catch (_) {
      /* Results remain usable without catalogue art. */
    }
  }

  Widget vote(Map<String, dynamic> row, bool value) {
    final name = row['name'] as String;
    final selected = choices[choiceKey(row)];
    final label = value ? 'Worked' : 'Didn’t work';
    final color = value ? const Color(0xff62e1ca) : const Color(0xffff9d9d);
    final active = selected == value;
    return Expanded(
      child: Tooltip(
        message: label,
        child: Semantics(
          button: true,
          selected: active,
          label: "$label · $name · ${setup(row)}",
          child: Material(
            color: active ? color : color.withValues(alpha: .09),
            borderRadius: BorderRadius.circular(8),
            child: InkWell(
              borderRadius: BorderRadius.circular(8),
              onTap: busy ? null : () => load(row, value),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(
                    value
                        ? Icons.thumb_up_alt_outlined
                        : Icons.thumb_down_alt_outlined,
                    size: 16,
                    color: active ? const Color(0xff101c26) : color,
                  ),
                  const SizedBox(width: 5),
                  Flexible(
                    child: Text(
                      "${row[value ? 'works' : 'broken']}",
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: active ? const Color(0xff101c26) : color,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget tile(Map<String, dynamic> row, {String? status}) {
    final name = row['name'] as String;
    final url = art[row['game'].toString()];

    final title = catalogueTitles
        .where(
          (g) =>
              g.id == row['game'].toString() &&
              g.verseUrl.startsWith('https://verse.openpak.org/communities/'),
        )
        .firstOrNull;
    void openVerse() {
      if (title == null) return;
      Navigator.of(context)
          .push(
            MaterialPageRoute<void>(
              builder: (_) => GameResults(
                api: widget.api,
                desktop: widget.desktop,
                game: title,
                initialDevice: setup(row),
                catalogue: widget.catalogue,
              ),
            ),
          )
          .then((_) {
            if (mounted) load();
          });
    }

    final fallback = ColoredBox(
      color: const Color(0xff20374a),
      child: Center(
        child: Icon(
          Icons.sports_esports_outlined,
          color: Theme.of(context).colorScheme.primary,
          size: 32,
        ),
      ),
    );
    return Card(
      key: status == null ? ValueKey(choiceKey(row)) : ValueKey(row["game"]),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: Column(
          children: [
            Expanded(
              child: Tooltip(
                message: title == null ? name : 'Open $name on OpenVerse',
                child: InkWell(
                  key: ValueKey("report-${row['game']}"),
                  onTap: title == null ? null : openVerse,
                  child: Column(
                    children: [
                      Expanded(
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(9),
                              child: url == null
                                  ? fallback
                                  : Image.network(
                                      url,
                                      fit: BoxFit.cover,
                                      cacheWidth: 320,
                                      excludeFromSemantics: true,
                                      errorBuilder: (_, _, _) => fallback,
                                    ),
                            ),
                            Positioned(
                              left: 5,
                              bottom: 5,
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  color: const Color(0xd9111b26),
                                  borderRadius: BorderRadius.circular(5),
                                ),
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 6,
                                    vertical: 2,
                                  ),
                                  child: Text(
                                    row['console'],
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      SizedBox(
                        height: max(
                          42.0,
                          MediaQuery.textScalerOf(context).scale(13) * 2.65,
                        ),
                        child: Align(
                          alignment: Alignment.centerLeft,
                          child: Text(
                            name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 13,
                              height: 1.2,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            SizedBox(
              height: widget.desktop ? 32 : 44,
              child: status != null
                  ? Center(
                      child: Text(
                        status,
                        style: const TextStyle(color: Color(0xffabbccc)),
                      ),
                    )
                  : Row(
                      children: [
                        vote(row, true),
                        const SizedBox(width: 6),
                        vote(row, false),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final consoles = <String>{
      for (final r in rows) r['console'] as String,
      for (final t in catalogueTitles) t.console,
      // Platform rooms can exist before their first catalogue entry.
      'PS3', 'PS4', 'Xbox', 'Xbox 360',
    }.toList()..sort();
    final scoped = rows.where(
      (r) => console == null || r['console'] == console,
    );
    const native = 'Original hardware';
    final devices = <String>{
      if (console == null &&
          widget.game == null &&
          scoped.any(
            (r) => r['os'] == 'hardware' && r['client'] == r['console'],
          ))
        native,
      ...scoped.map(setup),
    };
    final selected = devices.contains(device) ? device : devices.firstOrNull;
    bool matches(String name, String platform) =>
        '$name $platform'.toLowerCase().contains(filter);
    final visible = scoped
        .where(
          (r) =>
              (selected == native
                  ? r['os'] == 'hardware' && r['client'] == r['console']
                  : setup(r) == selected) &&
              matches(r['name'], r['console']),
        )
        .toList();
    final preview = console != null && scoped.isEmpty && !busy && !failed;
    if (preview) {
      for (final t in catalogueTitles.where(
        (t) => t.console == console && matches(t.name, t.console),
      )) {
        visible.add({
          'game': t.id,
          'name': t.name,
          'console': t.console,
          'status': toBeginningOfSentenceCase(t.status),
        });
      }
    }
    final platform = DropdownButtonFormField<String>(
      key: const ValueKey('reports-console'),
      initialValue: console ?? '',
      isExpanded: true,
      decoration: const InputDecoration(isDense: true, labelText: 'Console'),
      items: [
        const DropdownMenuItem(value: '', child: Text('All consoles')),
        for (final name in consoles)
          DropdownMenuItem(
            value: name,
            child: Text(name, overflow: TextOverflow.ellipsis),
          ),
      ],
      onChanged: (v) => setState(() {
        console = v == '' ? null : v;
        device = null;
      }),
    );
    final search = TextField(
      decoration: const InputDecoration(
        isDense: true,
        prefixIcon: Icon(Icons.search, size: 19),
        hintText: 'Search games',
      ),
      onChanged: (v) => setState(() => filter = v.trim().toLowerCase()),
    );
    final picker = DropdownButtonFormField<String>(
      key: ValueKey((console, selected)),
      initialValue: selected,
      isExpanded: true,
      decoration: const InputDecoration(
        isDense: true,
        labelText: 'Tested on',
        hintText: 'Unavailable',
      ),
      items: [
        for (final d in devices)
          DropdownMenuItem(
            value: d,
            child: Text(
              d,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 14),
            ),
          ),
      ],
      onChanged: devices.isEmpty
          ? null
          : (value) => setState(() => device = value),
    );
    return Scaffold(
      appBar: AppBar(
        flexibleSpace: const SectionSurface(),
        title: Text(
          widget.game?.name ?? 'Game reports',
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          IconButton(
            tooltip: 'How voting works',
            icon: const Icon(Icons.info_outline, size: 20),
            onPressed: () => showDialog<void>(
              context: context,
              builder: (ctx) => AlertDialog(
                title: const Text('Online play results'),
                content: const Text(
                  'Choose the game console, then the device you tested. Original hardware uses each game’s own console. Only live and beta games accept reports. Thumbs up means online play worked. Thumbs down means it failed. A new vote replaces your result for that setup. These counts are player reports, separate from verification.',
                ),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.pop(ctx),
                    child: const Text('Close'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 0),
          child: LayoutBuilder(
            builder: (context, box) {
              final count = max(1, (box.maxWidth / 148).round());
              final width = (box.maxWidth - (count - 1) * 12) / count;
              final scale = MediaQuery.textScalerOf(context).scale(13) / 13;
              if (widget.game != null) {
                final r = visible.firstOrNull;
                return VerseFeed(
                  key: ValueKey(widget.game!.id),
                  api: widget.api,
                  game: widget.game!,
                  votes: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (busy) const LinearProgressIndicator(),
                      if (failed)
                        TextButton(
                          onPressed: () => load(),
                          child: const Text('Retry game reports'),
                        ),
                      if (r != null)
                        Wrap(
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 10,
                          runSpacing: 8,
                          children: [
                            if (widget.game!.artUrl.startsWith('/'))
                              ClipRRect(
                                borderRadius: BorderRadius.circular(9),
                                child: Image.network(
                                  widget.api.absolute(widget.game!.artUrl),
                                  width: 54,
                                  height: 54,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, _, _) =>
                                      const Icon(Icons.sports_esports_outlined),
                                ),
                              ),
                            SizedBox(
                              width: min(box.maxWidth - 30, 211),
                              child: picker,
                            ),
                            SizedBox(
                              width: 135,
                              height: 34,
                              child: Row(
                                children: [
                                  vote(r, true),
                                  const SizedBox(width: 6),
                                  vote(r, false),
                                ],
                              ),
                            ),
                          ],
                        ),
                      const Divider(height: 18),
                    ],
                  ),
                );
              }
              return Column(
                children: [
                  if (box.maxWidth >= 590)
                    Row(
                      children: [
                        Expanded(child: search),
                        const SizedBox(width: 10),
                        SizedBox(width: 156, child: platform),
                        const SizedBox(width: 10),
                        SizedBox(width: 194, child: picker),
                      ],
                    )
                  else ...[
                    search,
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(child: platform),
                        const SizedBox(width: 8),
                        Expanded(child: picker),
                      ],
                    ),
                  ],
                  const SizedBox(height: 10),
                  SizedBox(
                    height: 2,
                    child: busy ? const LinearProgressIndicator() : null,
                  ),
                  if (failed)
                    TextButton(
                      onPressed: () => load(),
                      child: const Text('Results unavailable · Retry'),
                    ),
                  if (preview)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Text(
                        'No live or beta games for $console yet. Voting opens when a game enters beta.',
                      ),
                    ),
                  if (!failed &&
                      !busy &&
                      visible.isEmpty &&
                      (!preview || filter.isNotEmpty))
                    Text(
                      widget.game == null
                          ? 'No matching games'
                          : 'No voting options for this game.',
                    ),
                  Expanded(
                    child: GridView.builder(
                      key: ValueKey((console, selected, filter)),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: count,
                        crossAxisSpacing: 12,
                        mainAxisSpacing: 12,
                        mainAxisExtent:
                            width * .76 +
                            90 +
                            (widget.desktop ? 0 : 12) +
                            max(0, scale - 1) * 30,
                      ),
                      itemCount: visible.length,
                      itemBuilder: (_, i) =>
                          tile(visible[i], status: visible[i]['status']),
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class EventCalendar extends StatefulWidget {
  final Future<List<CatalogItem>> titles;
  final OpenPakApi api;
  const EventCalendar({
    required this.titles,
    required this.api,
    super.key,
    required this.events,
    required this.card,
    required this.unavailable,
  });
  final List<Map> events;
  final Widget Function(Map event) card;
  final bool unavailable;
  @override
  State<EventCalendar> createState() => _EventCalendarState();
}

class _EventCalendarState extends State<EventCalendar> {
  String? eventId;
  bool dayView = false;
  DateTime day = DateUtils.dateOnly(DateTime.now());
  bool includes(Map e, DateTime date) =>
      DateTime.parse(
        e['start'],
      ).isBefore(DateTime(date.year, date.month, date.day + 1)) &&
      DateTime.parse(e['end']).isAfter(date);
  @override
  Widget build(BuildContext context) {
    final loc = MaterialLocalizations.of(context);
    final first = DateTime(day.year, day.month);
    final offset = DateUtils.firstDayOffset(day.year, day.month, loc);
    final days = DateUtils.getDaysInMonth(day.year, day.month);
    final agenda = widget.events.where((e) => includes(e, day)).toList()
      ..sort((a, b) => a['start'].compareTo(b['start']));
    const teal = Color(0xff70e5d3);
    final weeks = (days + offset + 6) ~/ 7;
    final locale = Localizations.localeOf(context).toString();
    Widget cell(DateTime d) {
      final picked = DateUtils.isSameDay(d, day);
      final today = DateUtils.isSameDay(d, DateTime.now());
      final events = widget.events.where((e) => includes(e, d)).toList();
      final titles = events.map((e) => e['title'] as String).toSet();
      final n = events.length;
      final accent = events.firstOrNull?['channel'] == 'mario-kart'
          ? const Color(0xffffca83)
          : const Color(0xff9fbcff);
      return Tooltip(
        message: [loc.formatMediumDate(d), ...titles].join('\n'),
        child: Material(
          color: picked ? const Color(0xff194142) : const Color(0xff112431),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(7),
            side: BorderSide(color: today ? teal : const Color(0xff223844)),
          ),
          child: InkWell(
            borderRadius: BorderRadius.circular(7),
            key: ValueKey('day-${d.day}'),
            onTap: () => setState(() {
              day = d;
              dayView = true;
            }),
            child: LayoutBuilder(
              builder: (_, box) {
                final small = box.maxWidth < 76;
                final line =
                    MediaQuery.textScalerOf(context).scale(12) * 1.3 + 6;
                final capacity = ((box.maxHeight - 30) / line).floor();
                return Padding(
                  padding: const EdgeInsets.all(5),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      SizedBox(
                        height: 19,
                        child: Row(
                          children: [
                            Expanded(
                              child: Align(
                                alignment: Alignment.centerLeft,
                                child: FittedBox(
                                  fit: BoxFit.scaleDown,
                                  child: Text(
                                    '${d.day}',
                                    style: TextStyle(
                                      fontWeight: n > 0 || picked
                                          ? FontWeight.w700
                                          : FontWeight.w500,
                                      color: today
                                          ? teal
                                          : n > 0
                                          ? Colors.white
                                          : const Color(0xff9ab1c1),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            if (n > 0 && box.maxWidth >= 45)
                              FittedBox(
                                child: Text(
                                  '$n',
                                  style: TextStyle(
                                    color: accent,
                                    fontSize: 12,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                      if (n > 0 && (small || capacity < 1)) ...[
                        const Spacer(),
                        Container(
                          height: 4,
                          decoration: BoxDecoration(
                            color: accent,
                            borderRadius: BorderRadius.circular(3),
                          ),
                        ),
                      ] else
                        for (final title in titles.take(max(0, capacity)))
                          Container(
                            height: line - 2,
                            margin: const EdgeInsets.only(top: 2),
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                            alignment: Alignment.centerLeft,
                            decoration: BoxDecoration(
                              color: accent.withValues(alpha: .14),
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: Text(
                              title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: accent,
                              ),
                            ),
                          ),
                    ],
                  ),
                );
              },
            ),
          ),
        ),
      );
    }

    final calendar = Column(
      children: [
        Row(
          children: [
            IconButton(
              tooltip: 'Previous month',
              onPressed: () =>
                  setState(() => day = DateTime(day.year, day.month - 1)),
              icon: const Icon(Icons.chevron_left),
            ),
            Expanded(
              child: Text(
                loc.formatMonthYear(first),
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            IconButton(
              tooltip: 'Next month',
              onPressed: () =>
                  setState(() => day = DateTime(day.year, day.month + 1)),
              icon: const Icon(Icons.chevron_right),
            ),
          ],
        ),
        if (widget.unavailable) const Text('Some schedules are unavailable.'),
        SizedBox(
          height: 28,
          child: Row(
            children: [
              for (int j = 0; j < 7; j++)
                Expanded(
                  child: Center(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        DateFormat.E(locale)
                            .format(
                              DateTime(
                                2023,
                                1,
                                1 + j + loc.firstDayOfWeekIndex,
                              ),
                            )
                            .toUpperCase(),
                        style: const TextStyle(
                          color: teal,
                          letterSpacing: 1,
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: LayoutBuilder(
            builder: (_, grid) {
              final height = max(44.0, grid.maxHeight / weeks);
              return SingleChildScrollView(
                child: Column(
                  children: [
                    for (int i = 0; i < weeks * 7; i += 7)
                      SizedBox(
                        height: height,
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            for (int j = i; j < i + 7; j++)
                              Expanded(
                                child: Padding(
                                  padding: const EdgeInsets.all(2),
                                  child: j < offset || j >= days + offset
                                      ? const SizedBox()
                                      : cell(
                                          DateTime(
                                            day.year,
                                            day.month,
                                            j - offset + 1,
                                          ),
                                        ),
                                ),
                              ),
                          ],
                        ),
                      ),
                  ],
                ),
              );
            },
          ),
        ),
      ],
    );
    final detail = agenda.where((e) => e['id'] == eventId).firstOrNull;
    final locTime = MaterialLocalizations.of(context);
    String clock(String value) => locTime.formatTimeOfDay(
      TimeOfDay.fromDateTime(DateTime.parse(value).toLocal()),
      alwaysUse24HourFormat: true,
    );
    Widget art(Map e, double size) {
      final name = e['game'].toString().split(' · ').first;
      final placeholder = ColoredBox(
        color: const Color(0xff183043),
        child: Center(
          child: Icon(
            e['channel'] == 'mario-kart'
                ? Icons.emoji_events_outlined
                : Icons.sports_esports_outlined,
            color: teal,
            size: size * .4,
          ),
        ),
      );
      return SizedBox.square(
        dimension: size,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: FutureBuilder<List<CatalogItem>>(
            future: widget.titles,
            builder: (_, state) {
              final game = state.data
                  ?.where(
                    (g) =>
                        g.isTitle && g.name == name && g.artUrl.startsWith('/'),
                  )
                  .firstOrNull;
              if (game == null) return placeholder;
              return Image.network(
                widget.api.absolute(game.artUrl),
                semanticLabel: '$name cover',
                fit: BoxFit.cover,
                cacheWidth: 520,
                errorBuilder: (_, _, _) => placeholder,
              );
            },
          ),
        ),
      );
    }

    void back() {
      if (eventId != null) {
        setState(() => eventId = null);
      } else {
        setState(() => dayView = false);
      }
    }

    final list = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            IconButton(
              tooltip: 'Previous day',
              icon: const Icon(Icons.chevron_left),
              onPressed: () => setState(
                () => day = DateTime(day.year, day.month, day.day - 1),
              ),
            ),
            Expanded(
              child: Text(
                loc.formatFullDate(day),
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
            IconButton(
              tooltip: 'Next day',
              icon: const Icon(Icons.chevron_right),
              onPressed: () => setState(
                () => day = DateTime(day.year, day.month, day.day + 1),
              ),
            ),
          ],
        ),
        if (widget.unavailable) const Text('Some schedules are unavailable.'),
        if (agenda.isEmpty)
          const Padding(
            padding: EdgeInsets.all(24),
            child: Center(child: Text('No events scheduled for this day.')),
          ),
        for (final e in agenda)
          Card(
            margin: const EdgeInsets.only(top: 10),
            child: ListTile(
              key: ValueKey("event-${e['id']}"),
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 12,
                vertical: 6,
              ),
              leading: art(e, 46),
              title: Text(
                e['title'],
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                ),
              ),
              subtitle: Text(
                "${e['game']}\n${DateTime.parse(e['start']).toLocal().isBefore(day) ? 'Continues' : clock(e['start'])} – ${DateUtils.isSameDay(day, DateTime.parse(e['end']).toLocal()) ? clock(e['end']) : loc.formatShortDate(DateTime.parse(e['end']).toLocal())}",
              ),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => setState(() => eventId = e['id']),
            ),
          ),
      ],
    );
    final body = eventId == null
        ? list
        : detail == null
        ? const Center(child: Text('This event is no longer scheduled.'))
        : LayoutBuilder(
            builder: (_, box) {
              final wide = box.maxWidth >= 510;
              final cover = art(
                detail,
                min(
                  box.maxWidth,
                  wide ? box.maxWidth.clamp(520, 800) * .26 : 148.0,
                ),
              );
              final info = widget.card(detail);
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Card(
                    margin: EdgeInsets.zero,
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: wide
                          ? Row(
                              children: [
                                cover,
                                const SizedBox(width: 20),
                                Expanded(child: info),
                              ],
                            )
                          : Column(
                              children: [
                                cover,
                                const SizedBox(height: 12),
                                info,
                              ],
                            ),
                    ),
                  ),
                  if (detail['detail'] != null)
                    _EventBreakdown(detail['detail']),
                ],
              );
            },
          );
    return Scaffold(
      appBar: AppBar(
        flexibleSpace: const SectionSurface(),
        leading: dayView
            ? IconButton(
                tooltip: eventId == null ? 'Back to month' : 'Back to day',
                onPressed: back,
                icon: const Icon(Icons.arrow_back),
              )
            : null,
        title: Text(
          eventId != null
              ? 'Event details'
              : dayView
              ? 'Day schedule'
              : 'Calendar',
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          OutlinedButton(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size(0, 32),
              padding: const EdgeInsets.symmetric(horizontal: 14),
              side: const BorderSide(color: Color(0xff32796e)),
              backgroundColor: const Color(0xff143338),
            ),
            onPressed: () => setState(() {
              day = DateUtils.dateOnly(DateTime.now());
              eventId = null;
            }),
            child: const Text('Today'),
          ),
        ],
      ),
      body: !dayView
          ? Padding(
              padding: const EdgeInsets.fromLTRB(12, 4, 12, 12),
              child: calendar,
            )
          : SingleChildScrollView(
              key: ValueKey((dayView, eventId, day)),
              padding: const EdgeInsets.all(14),
              child: body,
            ),
    );
  }
}

class _EventBreakdown extends StatelessWidget {
  const _EventBreakdown(this.text);
  final String text;
  @override
  Widget build(BuildContext context) {
    final rows = text.split('\n').map((line) => line.split(' · ')).toList();
    final rotation = rows.every(
      (r) => r.length == 3 && r.last.startsWith('stages '),
    );
    Widget row(List<String> cells, {bool header = false}) => Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
      child: Row(
        children: [
          for (int i = 0; i < cells.length; i++)
            Expanded(
              flex: i == 2 ? 2 : 3,
              child: Text(
                cells[i],
                textAlign: i == 2 ? TextAlign.end : TextAlign.start,
                style: TextStyle(
                  color: header
                      ? const Color(0xff82b6c3)
                      : i == 2
                      ? const Color(0xff85e5d7)
                      : Colors.white,
                  fontSize: header ? 12 : 14,
                  fontWeight: header || i == 0
                      ? FontWeight.w700
                      : FontWeight.normal,
                ),
              ),
            ),
        ],
      ),
    );
    return Card(
      margin: const EdgeInsets.only(top: 14),
      child: rotation
          ? Column(
              children: [
                row(['MODE', 'RULE', 'STAGES'], header: true),
                for (final r in rows) ...[
                  const Divider(height: 1),
                  row([
                    toBeginningOfSentenceCase(r[0]),
                    toBeginningOfSentenceCase(r[1]),
                    r.last.substring(7),
                  ]),
                ],
              ],
            )
          : Padding(padding: const EdgeInsets.all(16), child: Text(text)),
    );
  }
}
