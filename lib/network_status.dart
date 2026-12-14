import 'dart:async';
import 'package:flutter/material.dart';
import 'api.dart';

class NetworkDashboard extends StatefulWidget {
  const NetworkDashboard({
    super.key,
    required this.api,
    this.alertsOnly = false,
  });
  final OpenPakApi api;
  final bool alertsOnly;
  @override
  State<NetworkDashboard> createState() => _NetworkDashboardState();
}

class _NetworkDashboardState extends State<NetworkDashboard> {
  late final Timer timer;
  Map<String, dynamic>? data;
  bool busy = false, failed = false;
  @override
  void initState() {
    super.initState();
    reload();
    timer = Timer.periodic(const Duration(minutes: 1), (_) {
      if (ModalRoute.of(context)?.isCurrent == true &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
        reload();
      }
    });
  }

  @override
  void dispose() {
    timer.cancel();
    super.dispose();
  }

  Future<void> reload() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final next = await widget.api.networkHealth();
      if (next['Networks'] is! List || (next['Networks'] as List).isEmpty) {
        throw const FormatException();
      }
      if (mounted) {
        setState(() {
          data = next;
          failed = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => failed = true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final view = data;
    const good = Color(0xff70e5d3), bad = Color(0xffffb279);
    if (widget.alertsOnly) {
      final issues = <Widget>[];
      for (final n in view?['Networks'] ?? []) {
        for (final cat in n['Cats'] ?? []) {
          for (final row in cat['Rows'] ?? []) {
            if (row['Up'] == true) continue;
            issues.add(
              Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(Icons.error_outline, color: bad, size: 21),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              row['Name'],
                              style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              "${n['Title']} · ${cat['Title']}",
                              style: const TextStyle(fontSize: 13),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              "Checked ${row['Checked']} · ${row['Latency']}",
                              style: const TextStyle(fontSize: 12),
                            ),
                          ],
                        ),
                      ),
                      const Text(
                        'Down',
                        style: TextStyle(
                          color: bad,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          }
        }
      }
      final count = view?['Down'] ?? issues.length;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  failed
                      ? 'Status unavailable'
                      : view == null
                      ? 'Checking services…'
                      : count == 0
                      ? 'All checks passing'
                      : count == 1
                      ? '1 failing check'
                      : '$count failing checks',
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Refresh network status',
                onPressed: busy ? null : reload,
                icon: const Icon(Icons.refresh),
              ),
            ],
          ),
          if (busy) const LinearProgressIndicator(),
          if (view != null)
            Text(
              "${failed ? 'Last known status · ' : ''}${view['Total']} checks · ${view['Generated']}",
              style: const TextStyle(fontSize: 13),
            ),
          const SizedBox(height: 12),
          ...issues,
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                failed
                    ? 'Status unavailable'
                    : view?['Headline'] ?? 'Checking services…',
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 19,
                ),
              ),
            ),
            IconButton(
              tooltip: 'Refresh network status',
              onPressed: busy ? null : reload,
              icon: const Icon(Icons.refresh, size: 20),
            ),
          ],
        ),
        if (busy) const LinearProgressIndicator(),
        if (view != null) ...[
          Text(
            "${failed ? 'Last known status · ' : ''}${view['Generated']}   ·   ${view['Total']} checks   ·   ${view['Down']} down",
          ),
          const SizedBox(height: 14),
          for (final n in view['Networks'])
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ExpansionTile(
                key: PageStorageKey(n['ID']),
                initiallyExpanded: n['State'] != 'ok',
                leading: Icon(
                  n['State'] == 'ok'
                      ? Icons.check_circle_outline
                      : Icons.warning_amber_rounded,
                  color: n['State'] == 'ok' ? good : bad,
                  size: 21,
                ),
                title: Text(
                  n['Title'],
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 15,
                  ),
                ),
                subtitle: Text(
                  "${n['Label']}   ·   ${n['Up']} / ${n['Total']} checks passing",
                  style: const TextStyle(fontSize: 13),
                ),
                children: [
                  for (final cat in n['Cats'] ?? []) ...[
                    Padding(
                      padding: const EdgeInsets.fromLTRB(18, 10, 18, 6),
                      child: Align(
                        alignment: Alignment.centerLeft,
                        child: Text(
                          cat['Title'],
                          style: const TextStyle(
                            color: good,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                    for (final row in cat['Rows'] ?? [])
                      ListTile(
                        dense: true,
                        leading: Icon(
                          row['Up'] == true ? Icons.check : Icons.error_outline,
                          size: 17,
                          color: row['Up'] == true ? good : bad,
                        ),
                        title: Text(row['Name']),
                        subtitle: Text(
                          "${row['Up'] == true ? 'Up' : 'Down'} · ${row['Checked']} · ${row['Latency']}",
                        ),
                      ),
                  ],
                ],
              ),
            ),
        ],
      ],
    );
  }
}
