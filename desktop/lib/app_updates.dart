import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';

typedef BuildState = ({int active, int? pending});
typedef UpdateState = ({
  BuildState build,
  bool automatic,
  bool checking,
  bool failed,
  String lastCheck,
});

class PilotUpdater {
  const PilotUpdater();
  bool get stable => false;
  String version(int value) => 'Build $value';
  static const service = 'openpak-community-update.service';
  static const timer = 'openpak-community-update.timer';
  String get home => Platform.environment['HOME']!;
  String get launcher => '$home/.local/bin/openpak-community-update';
  File get state =>
      File('$home/.local/opt/openpak-community-builds/state.json');

  static BuildState parse(String source) {
    final data = jsonDecode(source) as Map<String, dynamic>;
    final active = data['active'] as int;
    final pending = data['pending'] as int?;
    if (active < 0 || (pending != null && pending <= active)) {
      throw const FormatException('Inconsistent build numbers');
    }
    return (active: active, pending: pending);
  }

  bool installed(BuildState value) {
    final folder = value.active == 0
        ? 'openpak-community'
        : 'openpak-community-builds/${value.active}';
    return Platform.resolvedExecutable ==
        '$home/.local/opt/$folder/openpak-community';
  }

  Future<BuildState> builds() async => parse(await state.readAsString());

  Future<String> _systemctl(List<String> args) async {
    final result = await Process.run(
      '/usr/bin/systemctl',
      ['--user', ...args],
      environment: {'LC_ALL': 'C'},
    ).timeout(const Duration(seconds: 10));
    if (result.exitCode != 0) throw StateError('Service unavailable');
    return result.stdout as String;
  }

  Future<UpdateState> inspect() async {
    final status = const LineSplitter().convert(
      await _systemctl([
        'show',
        service,
        '-p',
        'ActiveState',
        '-p',
        'Result',
        '-p',
        'ExecMainExitTimestamp',
      ]),
    );
    final enabled = const LineSplitter().convert(
      await _systemctl([
        'show',
        timer,
        '-p',
        'ActiveState',
        '-p',
        'UnitFileState',
      ]),
    );
    return (
      build: await builds(),
      checking: status.any(
        (s) => s == 'ActiveState=activating' || s == 'ActiveState=active',
      ),
      failed: !status.contains('Result=success'),
      automatic:
          enabled.contains('ActiveState=active') &&
          enabled.contains('UnitFileState=enabled'),
      lastCheck: status
          .firstWhere(
            (s) => s.startsWith('ExecMainExitTimestamp='),
            orElse: () => '',
          )
          .split('=')
          .last,
    );
  }

  Future<void> check() async {
    await _systemctl(['start', '--no-block', service]);
  }

  Future<void> schedule(bool on) async {
    await _systemctl([on ? 'enable' : 'disable', '--now', timer]);
  }

  // The launcher activates staged files only once the old process has exited.
  // Never substitute a filename into shell source. Stop waiting after 30s.
  static Future<void> relaunchAfter(int process, String path) async {
    await Process.start('/bin/sh', [
      '-c',
      r'/usr/bin/timeout 30 /usr/bin/tail --pid="$1" -f /dev/null && exec "$2" launch',
      'community-restart',
      process.toString(),
      path,
    ], mode: ProcessStartMode.detached);
  }

  Future<void> restart() async {
    if ((await builds()).pending == null || !await File(launcher).exists()) {
      throw StateError('No update staged');
    }
    await relaunchAfter(pid, launcher);
  }
}

class UpdatePanel extends StatefulWidget {
  const UpdatePanel({
    super.key,
    required this.updater,
    required this.inCall,
    required this.quit,
    required this.onBuild,
  });
  final PilotUpdater updater;
  final bool Function() inCall;
  final Future<void> Function() quit;
  final ValueChanged<BuildState> onBuild;
  @override
  State<UpdatePanel> createState() => _UpdatePanelState();
}

class _UpdatePanelState extends State<UpdatePanel> {
  UpdateState? state;
  Timer? timer;
  bool busy = false;
  String? error;

  @override
  void initState() {
    super.initState();
    run();
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> run([Future<void> Function()? task]) async {
    if (busy) return;
    timer?.cancel();
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await task?.call();
      final next = await widget.updater.inspect();
      if (!mounted) return;
      state = next;
      widget.onBuild(next.build);
      timer = Timer(Duration(seconds: next.checking ? 2 : 30), () => run());
    } catch (_) {
      error = widget.updater.stable
          ? 'Could not reach the release launcher. Reopen Community from the original application.'
          : 'Could not reach the Linux updater. Check your user services and retry.';
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
        });
      }
    }
  }

  Future<void> restart() async {
    if (widget.inCall() || busy) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Restart Community?'),
        content: const Text(
          'Save any unsent work first. Community will close and reopen with the downloaded update.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Later'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Restart now'),
          ),
        ],
      ),
    );
    if (!mounted || ok != true || widget.inCall() || busy) return;
    timer?.cancel();
    setState(() {
      busy = true;
    });
    try {
      await widget.updater.restart();
      if (!mounted || widget.inCall()) return;
      await widget.quit();
    } catch (_) {
      error =
          'Could not restart. Quit Community and open it again from the desktop.';
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = state;
    final pending = s?.build.pending;
    final inCall = widget.inCall();
    final checking = s?.checking == true;
    final color = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        if (s != null) ...[
          Card(
            margin: EdgeInsets.zero,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        pending != null
                            ? Icons.system_update_alt
                            : Icons.desktop_windows_outlined,
                        color: color.primary,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          pending != null
                              ? '${widget.updater.version(pending)} ready'
                              : checking
                              ? 'Checking for updates…'
                              : s.failed
                              ? 'Update check failed'
                              : s.lastCheck.isEmpty
                              ? 'OpenPak Community'
                              : 'No newer build found',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    widget.updater.stable
                        ? 'GitHub Releases · ${widget.updater.version(s.build.active)}'
                        : 'Linux pilot · ${s.build.active == 0 ? "Original installation" : "Installed build ${s.build.active}"}',
                  ),
                  if (s.lastCheck.isNotEmpty)
                    Text(
                      'Last check · ${s.lastCheck}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  if (checking || busy)
                    const Padding(
                      padding: EdgeInsets.only(top: 12),
                      child: LinearProgressIndicator(),
                    ),
                  if (pending != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(
                        inCall
                            ? 'Leave the call before restarting.'
                            : 'Restart when convenient. Closing to the tray keeps this version running.',
                      ),
                    ),
                  if (s.failed && !checking)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(
                        widget.updater.stable
                            ? 'The update could not be verified or started. Your installed release is still available.'
                            : 'Check your connection and GitHub CLI sign-in. Your installed build is unchanged.',
                      ),
                    ),
                  const SizedBox(height: 14),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      if (pending != null)
                        FilledButton.icon(
                          onPressed: busy || inCall || checking
                              ? null
                              : restart,
                          icon: const Icon(Icons.restart_alt),
                          label: const Text('Restart to update'),
                        ),
                      OutlinedButton.icon(
                        onPressed: busy || checking
                            ? null
                            : () => run(widget.updater.check),
                        icon: const Icon(Icons.refresh),
                        label: const Text('Check now'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Automatic updates'),
            subtitle: Text(
              widget.updater.stable
                  ? 'Check for stable releases on launch and hourly while running. Verified downloads apply when you reopen Community.'
                  : 'Check GitHub hourly and download new pilot builds. Turning this off keeps any downloaded update.',
            ),
            value: s.automatic,
            onChanged: busy
                ? null
                : (v) => run(() => widget.updater.schedule(v)),
          ),
        ] else if (busy)
          const LinearProgressIndicator(),
        if (error != null) ...[
          Text(error!, style: TextStyle(color: color.error)),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              onPressed: busy ? null : () => run(),
              child: const Text('Retry'),
            ),
          ),
        ],
      ],
    );
  }
}
