import 'package:flutter/material.dart';
import 'theme.dart';
import 'package:intl/intl.dart';
import 'api.dart';
import 'network_status.dart';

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
  String status = 'open', room = 'staff', error = '';
  Map? data;
  int? id;
  bool busy = false, note = false;
  @override
  void initState() {
    super.initState();
    if (widget.tool == 'logs' || widget.tool == 'tickets') {
      load();
    }
  }

  @override
  void dispose() {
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
          ? await widget.api.community({'action': 'audit', 'channel': room})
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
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
                  'logs': 'Channel audit log',
                  'tickets': id == null ? 'Support tickets' : 'Ticket #$id',
                }[tool]!,
                style: Theme.of(context).textTheme.titleMedium,
              ),
            ),
            if (logs || desk)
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
        if (!logs && !desk) ...[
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
        if (logs && !widget.admin) const Text('Administrator access required.'),
        if (logs && widget.admin) ...[
          DropdownButton<String>(
            isExpanded: true,
            value: widget.channels.any((c) => c['name'] == room) ? room : null,
            hint: const Text('Select channel'),
            items: [
              for (final c in widget.channels)
                DropdownMenuItem(
                  value: c['name'] as String,
                  child: Text("#${c['name']}"),
                ),
            ],
            onChanged: busy
                ? null
                : (v) {
                    room = v!;
                    data = null;
                    load();
                  },
          ),
          if (data != null && (data?['audit'] ?? []).isEmpty)
            const Text('No recorded changes.'),
          for (final a in data?['audit'] ?? [])
            ListTile(
              leading: const Icon(Icons.history),
              title: Text("${a['action']}  ${a['subject'] ?? ''}"),
              subtitle: Text("${time(a['at'])} · ${a['actor']}"),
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
        if (ticket != null) ...[
          Text(
            ticket['subject'],
            style: Theme.of(context).textTheme.titleLarge,
          ),
          Text("${ticket['category']} · ${ticket['status']}"),
          Wrap(
            children: [
              TextButton.icon(
                onPressed: busy ? null : escalate,
                icon: const Icon(Icons.open_in_new),
                label: const Text('Open T3 Code thread'),
              ),
              TextButton(
                onPressed: busy || draft.text.isNotEmpty
                    ? null
                    : () => load(closed ? 'reopen' : 'close'),
                child: Text(closed ? 'Reopen' : 'Close ticket'),
              ),
            ],
          ),
          for (final m in data!['messages'])
            Card(
              color: m['internal'] == true ? const Color(0xff493821) : null,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      "${m['internal'] == true ? 'Staff note' : m['from']} · ${time(m['created_at'])}",
                      style: Theme.of(context).textTheme.labelSmall,
                    ),
                    SelectableText(m['body']),
                    if (m['attachment'] != null) Text(m['attachment']['name']),
                  ],
                ),
              ),
            ),
          if (!closed) ...[
            TextField(
              controller: draft,
              enabled: !busy,
              minLines: 2,
              maxLines: 8,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                labelText: note ? 'Internal staff note' : 'Reply to player',
              ),
            ),
            Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              children: [
                FilterChip(
                  label: const Text('Internal note'),
                  selected: note,
                  onSelected: busy || draft.text.isNotEmpty
                      ? null
                      : (v) => setState(() => note = v),
                ),
                if (!note)
                  TextButton.icon(
                    onPressed: busy || draft.text.isNotEmpty
                        ? null
                        : () => load('draft'),
                    icon: const Icon(Icons.auto_awesome_outlined),
                    label: const Text('Draft with Pakka'),
                  ),
                FilledButton(
                  onPressed: busy || draft.text.trim().isEmpty
                      ? null
                      : () => load(note ? 'note' : 'reply'),
                  child: Text(note ? 'Save note' : 'Send reply'),
                ),
              ],
            ),
          ],
        ],
      ],
    );
  }
}
