import 'dart:async';
import 'package:flutter/material.dart';
import 'api.dart';
import 'live.dart';
import 'player_avatar.dart';
import 'private_calls.dart';
import 'widgets.dart';

class CallHistoryPage extends StatefulWidget {
  const CallHistoryPage({super.key, required this.api});
  final OpenPakApi api;
  @override
  State<CallHistoryPage> createState() => _CallHistoryPageState();
}

class _CallHistoryPageState extends State<CallHistoryPage>
    with WidgetsBindingObserver {
  late Future<List<Map<String, dynamic>>> _items;
  late final StreamSubscription<String> events;
  late final String? accountSession;
  bool missed = false, clearing = false;

  @override
  void initState() {
    super.initState();
    accountSession = widget.api.token;
    _items = widget.api.recentCalls();
    WidgetsBinding.instance.addObserver(this);
    events = LiveChanges.of(widget.api).events.listen((event) {
      if (event == 'calls' ||
          event == 'ready' ||
          event == 'groups' ||
          event == 'dm') {
        reload();
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) reload();
  }

  void reload() {
    if (!mounted || accountSession != widget.api.token) return;
    setState(() {
      _items = widget.api.recentCalls();
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    events.cancel();
    super.dispose();
  }

  Future<void> clear() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Clear call history?'),
        content: const Text(
          'This deletes all completed calls from your history across your devices. Other people keep their own history.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Clear history'),
          ),
        ],
      ),
    );
    if (!mounted || ok != true || accountSession != widget.api.token) return;
    setState(() => clearing = true);
    try {
      await widget.api.clearCalls();
      reload();
    } catch (_) {
      if (mounted) {
        showToast(context, 'Could not clear call history. Try again.');
      }
    } finally {
      if (mounted) setState(() => clearing = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Call history'),
      actions: [
        IconButton(
          tooltip: 'Refresh',
          onPressed: reload,
          icon: const Icon(Icons.refresh),
        ),
        IconButton(
          tooltip: 'Clear history',
          onPressed: clearing ? null : clear,
          icon: const Icon(Icons.delete_outline),
        ),
        const SizedBox(width: 12),
      ],
    ),
    body: FutureBuilder<List<Map<String, dynamic>>>(
      future: _items,
      builder: (context, snap) {
        if (accountSession != widget.api.token) return const SizedBox.shrink();
        if (snap.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snap.hasError) {
          return Center(
            child: TextButton.icon(
              onPressed: reload,
              icon: const Icon(Icons.refresh),
              label: const Text('Could not load calls. Retry'),
            ),
          );
        }
        final all = snap.data!;
        final unanswered = all
            .where((item) => item['outcome'] == 'missed')
            .toList();
        final calls = missed ? unanswered : all;
        final local = MaterialLocalizations.of(context);
        String date(Map item) =>
            local.formatShortDate(DateTime.parse(item['started']).toLocal());
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
              child: Wrap(
                spacing: 8,
                children: [
                  ChoiceChip(
                    label: Text('All (${all.length})'),
                    selected: !missed,
                    onSelected: (_) => setState(() => missed = false),
                  ),
                  ChoiceChip(
                    label: Text('Missed (${unanswered.length})'),
                    selected: missed,
                    onSelected: (_) => setState(() => missed = true),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 4),
              child: Text(
                'Up to 50 recent calls · Last 30 days',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
            Expanded(
              child: calls.isEmpty
                  ? Center(
                      child: Text(
                        missed ? 'No missed calls' : 'No recent calls',
                      ),
                    )
                  : ListView.builder(
                      itemCount: calls.length,
                      itemBuilder: (context, i) {
                        final c = calls[i];
                        final start = DateTime.parse(c['started']).toLocal();
                        final name = c['name'] as String;
                        final group = c['group'] == true;
                        final target = c['target'] as String;
                        final seconds = c['seconds'] as int;
                        final (icon, status) = switch (c['outcome']) {
                          'missed' => (Icons.call_missed, 'Missed'),
                          'declined' => (Icons.call_end, 'Declined'),
                          'incoming' => (Icons.call_received, 'Incoming'),
                          'unanswered' => (
                            Icons.call_missed_outgoing,
                            'No answer',
                          ),
                          _ => (Icons.call_made, 'Outgoing'),
                        };
                        final color = c['outcome'] == 'missed'
                            ? Theme.of(context).colorScheme.error
                            : null;
                        final duration = seconds > 0
                            ? ' · ${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}'
                            : '';
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (i == 0 || date(calls[i - 1]) != date(c))
                              Padding(
                                padding: const EdgeInsets.fromLTRB(
                                  18,
                                  16,
                                  16,
                                  4,
                                ),
                                child: Text(
                                  date(c),
                                  style: Theme.of(
                                    context,
                                  ).textTheme.labelMedium,
                                ),
                              ),
                            ListTile(
                              leading: group
                                  ? const CircleAvatar(
                                      child: Icon(Icons.groups_outlined),
                                    )
                                  : PlayerAvatar(
                                      api: widget.api,
                                      name: name,
                                      peer: target,
                                    ),
                              title: Text(
                                name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                              subtitle: Row(
                                children: [
                                  Icon(icon, size: 15, color: color),
                                  const SizedBox(width: 5),
                                  Expanded(
                                    child: Text(
                                      '$status · ${local.formatTimeOfDay(TimeOfDay.fromDateTime(start))}$duration',
                                      style: TextStyle(color: color),
                                    ),
                                  ),
                                ],
                              ),
                              trailing: ConversationCall(
                                key: ValueKey((target, c['started'])),
                                api: widget.api,
                                target: target,
                                name: name,
                                group: group,
                                callback: true,
                              ),
                            ),
                          ],
                        );
                      },
                    ),
            ),
          ],
        );
      },
    ),
  );
}
