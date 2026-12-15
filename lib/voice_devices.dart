import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

part 'mic_check.dart';

typedef AudioChoice = ({bool input, String id, String label});

/// The native audio module is shared by the call's peer connections.
/// Keep choices local to the running app. Recheck before each use.
class VoiceDevices {
  VoiceDevices({this.enumerate = _enumerate, this.route = _route});

  final Future<List<MediaDeviceInfo>> Function() enumerate;
  final Future<void> Function(AudioChoice) route;
  final _choices = <bool, AudioChoice>{};
  AudioChoice? selected(bool input) => _choices[input];
  bool _busy = false;
  MicCheck? _check;
  Future<void>? _closing;
  Future<void> stopTest() {
    final check = _check;
    _check = null;
    if (check != null) {
      _closing = check.stop().catchError((Object _) {}).whenComplete(() {
        _closing = null;
      });
    }
    return _closing ?? Future.value();
  }

  static Future<List<MediaDeviceInfo>> _enumerate() =>
      navigator.mediaDevices.enumerateDevices();
  static Future<void> _route(AudioChoice choice) => choice.input
      ? Helper.selectAudioInput(choice.id)
      : Helper.selectAudioOutput(choice.id);

  Future<List<AudioChoice>> list() async {
    final devices = await enumerate();
    final seen = <(bool, String)>{};
    return [
      for (final d in devices)
        if ((d.kind == 'audioinput' || d.kind == 'audiooutput') &&
            d.deviceId.isNotEmpty &&
            seen.add((d.kind == 'audioinput', d.deviceId)))
          (input: d.kind == 'audioinput', id: d.deviceId, label: d.label),
    ];
  }

  Future<void> select(AudioChoice choice, {required bool live}) async {
    if (_busy) throw StateError('Audio switch in progress');
    _busy = true;
    try {
      if (!(await list()).contains(choice)) {
        throw StateError('Device disconnected');
      }
      if (live) await route(choice);
      _choices[choice.input] = choice;
    } finally {
      _busy = false;
    }
  }

  Future<void> prepare() async {
    for (final choice in _choices.values.toList()) {
      await select(choice, live: true);
    }
  }
}

class VoiceDevicePicker extends StatefulWidget {
  const VoiceDevicePicker({
    super.key,
    required this.devices,
    required this.live,
    this.canTest,
    this.testOnly = false,
    this.createCheck = LocalMicCheck.new,
  });
  final VoiceDevices devices;
  final bool Function() live;
  final bool Function()? canTest;
  final bool testOnly;
  final MicCheck Function(VoiceDevices) createCheck;
  @override
  State<VoiceDevicePicker> createState() => _VoiceDevicePickerState();
}

class _VoiceDevicePickerState extends State<VoiceDevicePicker>
    with WidgetsBindingObserver {
  MicCheck? check;
  Timer? deadline;
  double? level;
  double peak = 0;
  bool get allowed => !widget.live() && (widget.canTest?.call() ?? true);
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) end();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    deadline?.cancel();
    if (check != null && check == widget.devices._check) {
      unawaited(widget.devices.stopTest());
    }
    super.dispose();
  }

  void end({String? problem}) {
    if (!mounted || check == null) return;
    deadline?.cancel();
    if (check == widget.devices._check) unawaited(widget.devices.stopTest());
    setState(() {
      check = null;
      error = problem;
      level = null;
    });
  }

  Future<void> begin() async {
    if (!allowed ||
        changing != null ||
        check != null ||
        widget.devices._check != null) {
      return;
    }
    await widget.devices.stopTest();
    if (!mounted ||
        !allowed ||
        changing != null ||
        check != null ||
        widget.devices._check != null) {
      return;
    }
    final mic = widget.createCheck(widget.devices);
    setState(() {
      check = widget.devices._check = mic;
      level = null;
      peak = 0;
      error = null;
    });
    deadline = Timer(const Duration(seconds: 15), () {
      end(
        problem: level == null
            ? 'No level reading. Check microphone access or try another device.'
            : peak < 0.03
            ? 'No input detected. Check your system microphone and try again.'
            : null,
      );
    });
    try {
      await mic.start();
      while (mounted && check == mic) {
        if (!allowed || widget.devices._check != mic) {
          end();
          break;
        }
        final value = await mic.level();
        if (!mounted || check != mic) return;
        if (value != null) {
          setState(() {
            level = value;
            if (value > peak) peak = value;
          });
        }
        await Future<void>.delayed(const Duration(milliseconds: 150));
      }
    } catch (_) {
      if (mounted && check == mic) {
        end(
          problem:
              'Could not test your microphone. Check permission and device access.',
        );
      }
    }
  }

  Widget meter() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextButton.icon(
          onPressed: check != null
              ? end
              : changing == null
              ? begin
              : null,
          icon: Icon(
            check == null ? Icons.mic_none : Icons.stop_circle_outlined,
          ),
          label: Text(check == null ? 'Test microphone' : 'Stop test'),
        ),
        if (check == null)
          const Text(
            'A 15-second local check. No recording or call.',
            style: TextStyle(fontSize: 12),
          )
        else ...[
          LinearProgressIndicator(
            value: ((level ?? 0) * 4).clamp(0, 1),
            semanticsLabel: 'Microphone level',
          ),
          const SizedBox(height: 6),
          Text(
            level == null
                ? 'Waiting for microphone level…'
                : peak >= 0.03
                ? 'Input detected'
                : 'Speak into your microphone',
          ),
        ],
      ],
    );
  }

  late Future<List<AudioChoice>> items = widget.devices.list();
  AudioChoice? changing;
  String? error;
  Future<void> pick(AudioChoice choice) async {
    if (changing != null) return;
    setState(() {
      changing = choice;
      error = null;
    });
    try {
      await widget.devices.select(choice, live: widget.live());
    } catch (_) {
      if (!mounted) return;
      error =
          'Could not select that device. Refresh and check your system audio settings.';
    } finally {
      if (mounted) setState(() => changing = null);
    }
  }

  Widget group(bool mic, List<AudioChoice> choices) {
    final selected = widget.devices.selected(mic);
    final group = choices.where((d) => d.input == mic).toList();
    final name = mic ? 'Microphone' : 'Speakers';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(height: 24),
        Text(name, style: Theme.of(context).textTheme.titleSmall),
        if (selected != null && !group.contains(selected))
          Text(
            'Selected device unavailable. Choose another device.',
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        if (group.isEmpty) Text('No ${name.toLowerCase()} devices found.'),
        for (final (index, choice) in group.indexed)
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: Icon(
              mic ? Icons.mic_none_outlined : Icons.volume_up_outlined,
            ),
            selected: choice == selected,
            title: Text(
              choice.label.isEmpty ? '$name ${index + 1}' : choice.label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            trailing: changing == choice
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : selected == choice
                ? const Icon(Icons.check_circle_outline)
                : null,
            onTap: changing == null && check == null
                ? () => pick(choice)
                : null,
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: changing == null,
    onPopInvokedWithResult: (didPop, _) {
      if (didPop) end();
    },
    child: AlertDialog(
      insetPadding: const EdgeInsets.all(14),
      scrollable: true,
      title: Text(widget.testOnly ? 'Microphone' : 'Voice devices'),
      content: SizedBox(
        width: 390,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!widget.testOnly)
              Text(
                widget.live()
                    ? 'Changes apply to this call immediately.'
                    : 'Choose devices for your next call.',
              ),
            if (error != null)
              Text(
                error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            if (allowed || check != null) meter(),
            if (!widget.testOnly)
              FutureBuilder<List<AudioChoice>>(
                future: items,
                builder: (_, snapshot) {
                  if (snapshot.connectionState != ConnectionState.done) {
                    return const LinearProgressIndicator();
                  }
                  if (snapshot.hasError) {
                    return const Text(
                      'Could not load audio devices. Check permissions and refresh.',
                    );
                  }
                  return Column(
                    children: [
                      group(true, snapshot.data!),
                      group(false, snapshot.data!),
                    ],
                  );
                },
              ),
          ],
        ),
      ),
      actions: [
        if (!widget.testOnly)
          TextButton.icon(
            icon: const Icon(Icons.refresh),
            label: const Text('Refresh'),
            onPressed: changing != null || check != null
                ? null
                : () => setState(() {
                    error = null;
                    items = widget.devices.list();
                  }),
          ),
        FilledButton(
          onPressed: changing == null
              ? () {
                  end();
                  Navigator.pop(context);
                }
              : null,
          child: const Text('Done'),
        ),
      ],
    ),
  );
}
