import 'dart:async';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:flutter/material.dart';
import 'theme.dart';
import 'package:intl/intl.dart';
import 'api.dart';
import 'network_status.dart';
import 'pakka_page.dart' show PakkaAvatar;
import 'widgets.dart' show Avatar;

const staffTools = {'tickets', 'alerts', 'moderation', 'logs'};

class StaffPanel extends StatefulWidget {
  const StaffPanel({
    super.key,
    required this.api,
    required this.tool,
    required this.channels,
    required this.review,
    required this.admin,
  });
  final OpenPakApi api;
  final String tool;
  final List<Map> channels;
  final ValueChanged<String> review;
  final bool admin;
  @override
  State<StaffPanel> createState() => _StaffPanelState();
}

class _StaffPanelState extends State<StaffPanel> {
  final draft = TextEditingController();
  String status = 'open', error = '', filter = '';
  Timer? timer;
  Map? data;
  int? id;
  bool busy = false, note = false;
  @override
  void initState() {
    super.initState();
    if (widget.tool == 'logs') {
      timer = Timer.periodic(const Duration(minutes: 1), (_) {
        if (ModalRoute.of(context)?.isCurrent == true) load();
      });
    }
    if (widget.tool == 'logs' || widget.tool == 'tickets') {
      load();
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    draft.dispose();
    super.dispose();
  }

  Future<void> load([String action = '']) async {
    if (busy) return;
    final logs = widget.tool == 'logs';
    setState(() {
      busy = true;
      error = '';
    });
    try {
      if (action.isNotEmpty) {
        final v = await widget.api.staffTickets({
          'action': action,
          'id': id!,
          if (action == 'reply' || action == 'note')
            'message': draft.text.trim(),
        });
        if (!mounted) return;
        if (action == 'draft') {
          draft.text = v['result'];
          note = false;
          return;
        }
        if (action == 't3') {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text(v['result'])));
          return;
        }
        draft.clear();
        note = false;
      }
      final result = logs
          ? await widget.api.staffActivity()
          : await widget.api.staffTickets(
              id == null
                  ? {'action': 'list', 'status': status}
                  : {'action': 'view', 'id': id!},
            );
      if (mounted) {
        data = result;
      }
    } catch (_) {
      data = null;
      error = action.isEmpty
          ? 'Unable to load. Check your staff permissions and retry.'
          : 'Action unconfirmed. Refresh and check before trying again.';
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
        });
      }
    }
  }

  Future<void> escalate() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Open T3 Code for #$id?'),
        content: const Text(
          'Pakka will share the ticket subject and public discussion with T3 Code. Staff notes and files are excluded.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Open thread'),
          ),
        ],
      ),
    );
    if (ok == true && mounted) {
      await load('t3');
    }
  }

  String time(String? s) => s == null
      ? ''
      : DateFormat.MMMd().add_Hm().format(DateTime.parse(s).toLocal());
  void select(int? value) {
    id = value;
    data = null;
    note = false;
    draft.clear();
    load();
  }

  @override
  Widget build(BuildContext context) {
    final tool = widget.tool;
    final queues = widget.channels.where(
      (c) =>
          c['manage'] == true &&
          ((c['reports'] ?? 0) > 0 || (c['pending'] ?? 0) > 0),
    );
    final ticket = data?['ticket'];
    final closed = ticket?['status'] == 'closed';
    final logs = tool == 'logs';
    final desk = tool == 'tickets';
    if (logs) return activity();
    if (desk && id != null && ticket != null) return thread(ticket, closed);
    final content = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (tool != 'alerts')
          Row(
            children: [
              if (id != null)
                IconButton(
                  tooltip: 'All tickets',
                  onPressed: busy ? null : () => select(null),
                  icon: const Icon(Icons.arrow_back),
                ),
              Expanded(
                child: Text(
                  {
                    'moderation': 'Review queue',
                    'alerts': 'Active alerts',

                    'tickets': id == null ? 'Support tickets' : 'Ticket #$id',
                  }[tool]!,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              if (desk)
                IconButton(
                  tooltip: 'Refresh',
                  onPressed: busy ? null : () => load(),
                  icon: const Icon(Icons.refresh),
                ),
            ],
          ),
        if (busy) const LinearProgressIndicator(),
        if (error.isNotEmpty) Text(error),
        if (tool == 'alerts')
          NetworkDashboard(api: widget.api, alertsOnly: true),
        if (!desk) ...[
          if (tool == 'alerts')
            const Padding(
              padding: EdgeInsets.only(top: 18, bottom: 6),
              child: Text(
                'Community reports',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
              ),
            ),
          if (queues.isEmpty)
            const ListTile(
              leading: Icon(Icons.check_circle_outline),
              title: Text('No pending checks or reports'),
            ),
          for (final c in queues)
            Card(
              child: ListTile(
                leading: const Icon(Icons.flag_outlined),
                title: Text("#${c['name']}"),
                subtitle: Text(
                  "${c['reports'] ?? 0} reports · ${c['pending'] ?? 0} pending",
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => widget.review(c['name']),
              ),
            ),
        ],
        if (desk && id == null) ...[
          Wrap(
            spacing: 8,
            children: [
              for (final s in ['open', 'waiting', 'closed'])
                SectionTab(
                  icon: s == 'open'
                      ? Icons.inbox_outlined
                      : s == 'waiting'
                      ? Icons.schedule
                      : Icons.task_alt,
                  label: s[0].toUpperCase() + s.substring(1),
                  selected: status == s,
                  onTap: busy
                      ? null
                      : () {
                          status = s;
                          select(null);
                        },
                ),
            ],
          ),
          if (data != null && data!['tickets'].isEmpty)
            Text('No $status tickets.'),
          for (final t in data?['tickets'] ?? [])
            ListTile(
              enabled: !busy,
              title: Text("#${t['id']}  ${t['subject']}"),
              subtitle: Text("${t['category']} · ${time(t['updated_at'])}"),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => select(t['id']),
            ),
        ],
      ],
    );
    return desk ? SingleChildScrollView(child: content) : content;
  }

  Widget activity() {
    final events = (data?['events'] as List? ?? [])
        .cast<Map>()
        .where(
          (e) => "${e['message']} ${e['kind']}".toLowerCase().contains(filter),
        )
        .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: TextField(
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  hintText: 'Filter activity',
                ),
                onChanged: (v) =>
                    setState(() => filter = v.toLowerCase().trim()),
              ),
            ),
            IconButton(
              tooltip: 'Refresh activity',
              onPressed: busy ? null : () => load(),
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        if (busy) const LinearProgressIndicator(),
        if (error.isNotEmpty) Text(error),
        for (final source in data?['unavailable'] ?? [])
          Text('$source unavailable'),
        const SizedBox(height: 8),
        Expanded(
          child: events.isEmpty
              ? Center(
                  child: Text(
                    data == null
                        ? ''
                        : filter.isEmpty
                        ? 'No recent activity'
                        : 'No matching activity',
                  ),
                )
              : ListView.separated(
                  itemCount: events.length,
                  separatorBuilder: (_, i) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final e = events[i];
                    final icon = switch (e['kind']) {
                      'error' => Icons.error_outline,
                      'account' => Icons.account_circle_outlined,
                      'service' => Icons.dns_outlined,
                      _ => Icons.shield_outlined,
                    };
                    final colors = Theme.of(context).colorScheme;
                    final color = switch (e['kind']) {
                      'error' => colors.error,
                      'service' => colors.primary,
                      'account' => colors.tertiary,
                      _ => colors.onSurfaceVariant,
                    };
                    final date = DateTime.parse(e['at']).toLocal();
                    return Padding(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      child: Row(
                        children: [
                          Tooltip(
                            message: DateFormat.yMMMd().add_Hms().format(date),
                            child: Text(
                              DateUtils.isSameDay(date, DateTime.now())
                                  ? DateFormat.Hms().format(date)
                                  : DateFormat.MMMd().add_Hm().format(date),
                              style: TextStyle(
                                color: colors.onSurfaceVariant,
                                fontSize: 12,
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Icon(
                            icon,
                            size: 17,
                            color: color,
                            semanticLabel: e['kind'],
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: SelectableText(
                              e['message'],
                              style: const TextStyle(fontSize: 14),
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
  }

  Widget thread(Map ticket, bool closed) {
    final colors = Theme.of(context).colorScheme;
    final messages = (data!['messages'] as List).cast<Map>();
    final accent = note ? colors.tertiary : colors.primary;
    final heading = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            IconButton(
              tooltip: 'All tickets',
              onPressed: busy ? null : () => select(null),
              icon: const Icon(Icons.arrow_back, size: 19),
            ),
            Expanded(
              child: Text(
                "Ticket #$id · ${ticket['category']}",
                style: TextStyle(color: colors.onSurfaceVariant, fontSize: 13),
              ),
            ),
            Icon(
              Icons.circle,
              size: 8,
              color: closed ? colors.outline : colors.primary,
            ),
            const SizedBox(width: 6),
            Text(ticket['status'], style: const TextStyle(fontSize: 13)),
            IconButton(
              tooltip: 'Refresh',
              onPressed: busy ? null : () => load(),
              icon: const Icon(Icons.refresh, size: 19),
            ),
          ],
        ),
        Text(
          ticket['subject'],
          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 19),
        ),
        Wrap(
          spacing: 8,
          children: [
            TextButton.icon(
              onPressed: busy ? null : escalate,
              icon: const Icon(Icons.open_in_new, size: 16),
              label: const Text('Open T3 Code thread'),
            ),
            TextButton.icon(
              onPressed: busy || draft.text.isNotEmpty
                  ? null
                  : () => load(closed ? 'reopen' : 'close'),
              icon: Icon(closed ? Icons.restore : Icons.task_alt, size: 16),
              label: Text(closed ? 'Reopen' : 'Close ticket'),
            ),
          ],
        ),
        if (busy) const LinearProgressIndicator(),
      ],
    );
    final composer = Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(14),
        color: accent.withValues(alpha: note ? 0.09 : 0.035),
        border: Border.all(color: accent.withValues(alpha: .35)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              for (final internal in [false, true])
                Flexible(
                  child: SectionTab(
                    icon: internal ? Icons.lock_outline : Icons.reply,
                    label: internal ? 'Internal note' : 'Reply as Pakka',
                    selected: internal == note,
                    onTap: busy || draft.text.isNotEmpty
                        ? null
                        : () => setState(() => note = internal),
                  ),
                ),
            ],
          ),
          TextField(
            controller: draft,
            enabled: !busy,
            minLines: 1,
            maxLines: 3,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              filled: false,
              hintText: note
                  ? 'Only staff can see this note'
                  : 'Write a reply…',
            ),
          ),
          Row(
            children: [
              if (!note)
                Expanded(
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                      onPressed: busy || draft.text.isNotEmpty
                          ? null
                          : () => load('draft'),
                      icon: const Icon(Icons.auto_awesome_outlined, size: 16),
                      label: const Text('Draft with Pakka'),
                    ),
                  ),
                ),
              if (note)
                Expanded(
                  child: Text('Staff only', style: TextStyle(color: accent)),
                ),
              const SizedBox(width: 8),
              FilledButton(
                onPressed: busy || draft.text.trim().isEmpty
                    ? null
                    : () => load(note ? 'note' : 'reply'),
                child: Text(note ? 'Save note' : 'Send reply'),
              ),
            ],
          ),
        ],
      ),
    );
    return LayoutBuilder(
      builder: (_, box) {
        final compact = !box.hasBoundedHeight || box.maxHeight < 500;
        if (compact) {
          return SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                heading,
                for (final m in messages) message(m),
                if (!closed) composer,
              ],
            ),
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            heading,
            Expanded(
              child: ListView.builder(
                key: ValueKey(id),
                itemCount: messages.length,
                itemBuilder: (_, i) => message(messages[i]),
              ),
            ),
            if (!closed) composer,
          ],
        );
      },
    );
  }

  Future<void> openLink(Uri uri) async {
    if (!['https', 'http'].contains(uri.scheme) ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty) {
      return;
    }
    try {
      if (await launchUrl(uri, mode: LaunchMode.externalApplication)) return;
    } catch (_) {}
    if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Could not open link')));
    }
  }

  Widget message(Map m) {
    final internal = m['internal'] == true, staff = m['from'] == 'staff';
    final colors = Theme.of(context).colorScheme;
    final accent = internal
        ? colors.tertiary
        : staff
        ? colors.primary
        : colors.onSurfaceVariant;
    final file = m['attachment'];
    final creator = data?['ticket']?['creator'] as Map?;
    final handle = creator?['handle'] as String? ?? '';
    final url = creator?['avatar_url'] as String? ?? '';
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      color: internal ? colors.tertiaryContainer : null,
      child: Padding(
        padding: const EdgeInsets.all(15),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                if (internal)
                  Icon(Icons.lock_outline, color: accent, size: 19)
                else if (staff)
                  const PakkaAvatar(size: 30)
                else if (handle.isNotEmpty)
                  SizedBox.square(
                    dimension: 30,
                    child: FittedBox(
                      child: Avatar(
                        name: handle,
                        avatarUrl: url.startsWith('/media/avatars/')
                            ? widget.api.absolute(url)
                            : null,
                      ),
                    ),
                  )
                else
                  Icon(Icons.person_outline, color: accent, size: 22),
                const SizedBox(width: 7),
                Expanded(
                  child: Text(
                    internal
                        ? 'Internal note'
                        : staff
                        ? 'Pakka'
                        : handle.isEmpty
                        ? 'Player'
                        : '@$handle',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 14,
                      color: accent,
                    ),
                  ),
                ),
                Text(
                  time(m['created_at']),
                  style: TextStyle(
                    fontSize: 12,
                    color: colors.onSurfaceVariant,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            MarkdownBody(
              data: m['body'],
              selectable: true,
              imageBuilder: (_, __, alt) => Text(alt ?? 'Image omitted'),
              onTapLink: (_, link, __) {
                final uri = Uri.tryParse(link ?? '');
                if (uri != null) openLink(uri);
              },
              styleSheet: MarkdownStyleSheet.fromTheme(Theme.of(context))
                  .copyWith(
                    p: TextStyle(
                      fontSize: 14,
                      height: 1.55,
                      color: colors.onSurface,
                    ),
                    blockSpacing: 10,
                    code: TextStyle(
                      fontFamily: Theme.of(
                        context,
                      ).textTheme.bodyMedium?.fontFamily,
                      fontSize: 13,
                      color: colors.primary,
                      backgroundColor: colors.surface,
                    ),
                  ),
            ),
            if (file != null)
              Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton.icon(
                  onPressed: m['id'] is int
                      ? () => openLink(
                          Uri.parse(
                            widget.api.absolute(
                              "/admin/tickets/attachments/${m['id']}",
                            ),
                          ),
                        )
                      : null,
                  icon: const Icon(Icons.attach_file, size: 17),
                  label: Text(file['name'], overflow: TextOverflow.ellipsis),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
