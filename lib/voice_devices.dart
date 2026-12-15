import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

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
  });
  final VoiceDevices devices;
  final bool Function() live;
  @override
  State<VoiceDevicePicker> createState() => _VoiceDevicePickerState();
}

class _VoiceDevicePickerState extends State<VoiceDevicePicker> {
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
            onTap: changing == null ? () => pick(choice) : null,
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: changing == null,
    child: AlertDialog(
      insetPadding: const EdgeInsets.all(14),
      scrollable: true,
      title: const Text('Voice devices'),
      content: SizedBox(
        width: 390,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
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
        TextButton.icon(
          icon: const Icon(Icons.refresh),
          label: const Text('Refresh'),
          onPressed: changing != null
              ? null
              : () => setState(() {
                  error = null;
                  items = widget.devices.list();
                }),
        ),
        FilledButton(
          onPressed: changing == null ? () => Navigator.pop(context) : null,
          child: const Text('Done'),
        ),
      ],
    ),
  );
}
