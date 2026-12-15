import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'call_video.dart';
import 'voice.dart';

/// Names and source IDs stay on this device. Only the video link is advertised.
class ScreenSource {
  const ScreenSource(this.title, this.icon, this.open);
  final String title;
  final IconData icon;
  final Future<MediaStream> Function() open;

  static Map<String, dynamic> constraints(String id) => {
    'audio': false,
    'video': {
      'deviceId': {'exact': id},
      'mandatory': {'frameRate': 15.0},
    },
  };

  static Future<List<ScreenSource>> list() async {
    if (Platform.isLinux &&
        (Platform.environment['WAYLAND_DISPLAY'] ?? '').isNotEmpty) {
      // WebRTC hands selection to the system ScreenCast portal on Wayland.
      return [
        ScreenSource(
          'Choose with system picker',
          Icons.screen_share_outlined,
          () => navigator.mediaDevices.getDisplayMedia(constraints('0')),
        ),
      ];
    }
    const types = [SourceType.Window, SourceType.Screen];
    final sources = await desktopCapturer.getSources(types: types);
    return [
      for (final source in sources)
        if (source.id.isNotEmpty)
          ScreenSource(
            source.name.isEmpty
                ? (source.type == SourceType.Window ? 'Window' : 'Display')
                : source.name,
            source.type == SourceType.Window
                ? Icons.web_asset
                : Icons.desktop_windows_outlined,
            () async {
              final current = await desktopCapturer.getSources(types: types);
              if (!current.any(
                (s) =>
                    s.id == source.id &&
                    s.type == source.type &&
                    s.name == source.name,
              )) {
                throw StateError('Source no longer available');
              }
              return navigator.mediaDevices.getDisplayMedia(
                constraints(source.id),
              );
            },
          ),
    ];
  }
}

Future<List<ScreenSource>> cameraSources() async {
  final devices = await Helper.cameras;
  final seen = <String>{};
  final results = <ScreenSource>[];
  for (final d in devices) {
    final id = d.deviceId;
    if (id.isEmpty || !seen.add(id)) continue;
    results.add(
      ScreenSource(
        d.label.trim().isEmpty ? 'Camera ${results.length + 1}' : d.label,
        Icons.videocam_outlined,
        () async {
          if (!(await Helper.cameras).any(
            (c) => c.deviceId == id && c.label == d.label,
          )) {
            throw StateError('Camera disconnected');
          }
          return CallVideo.openCamera(id);
        },
      ),
    );
  }
  if (results.isEmpty) {
    results.add(
      ScreenSource(
        'Default camera',
        Icons.videocam_outlined,
        () => CallVideo.openCamera(null),
      ),
    );
  }
  return results;
}

Future<void> previewCamera(
  BuildContext context,
  VoiceSession session, {
  Future<List<ScreenSource>> Function() sources = cameraSources,
}) async {
  try {
    await showDialog<void>(
      context: context,
      builder: (_) =>
          _ShareDialog(session: session, sources: sources, camera: true),
    );
  } finally {
    if (!session.video.publishing && session.video.active) session.video.stop();
  }
}

class ScreenShareButton extends StatelessWidget {
  const ScreenShareButton({
    super.key,
    required this.session,
    this.sources = ScreenSource.list,
  });
  final VoiceSession session;
  final Future<List<ScreenSource>> Function() sources;
  @override
  Widget build(BuildContext context) {
    final sharing = session.screen.active;
    return IconButton(
      tooltip: sharing ? 'Stop screen sharing' : 'Share screen',
      icon: Icon(
        sharing
            ? Icons.stop_screen_share_outlined
            : Icons.screen_share_outlined,
        color: sharing ? Theme.of(context).colorScheme.error : null,
      ),
      onPressed: sharing
          ? session.screen.stop
          : () async {
              try {
                await showDialog<void>(
                  context: context,
                  builder: (_) =>
                      _ShareDialog(session: session, sources: sources),
                );
              } finally {
                if (!session.screen.publishing && session.screen.active) {
                  session.screen.stop();
                }
              }
            },
    );
  }
}

class _ShareDialog extends StatefulWidget {
  const _ShareDialog({
    required this.session,
    required this.sources,
    this.camera = false,
  });
  final bool camera;
  final VoiceSession session;
  final Future<List<ScreenSource>> Function() sources;
  @override
  State<_ShareDialog> createState() => _ShareDialogState();
}

class _ShareDialogState extends State<_ShareDialog> {
  late Future<List<ScreenSource>> sources;
  CallVideo get share =>
      widget.camera ? widget.session.video : widget.session.screen;
  bool busy = false;
  String? error;
  RTCVideoRenderer? renderer;
  MediaStream? preview;
  Timer? timeout;

  @override
  void initState() {
    super.initState();
    sources = widget.sources();
    widget.session.addListener(_check);
  }

  void _check() {
    if (!mounted) return;
    if (!widget.session.connected ||
        ((busy || preview != null) && !share.active)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted &&
            (!widget.session.connected ||
                ((busy || preview != null) && !share.active)) &&
            ModalRoute.of(context)?.isCurrent == true) {
          Navigator.pop(context);
        }
      });
      WidgetsBinding.instance.scheduleFrame();
    }
  }

  Future<void> select(ScreenSource source) async {
    if (busy || !widget.session.connected) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final opened = await share.preview(source.open);
      if (!mounted || ModalRoute.of(context)?.isCurrent != true) return;
      if (!opened || share.local == null) throw StateError('No display stream');
      final stream = share.local!;
      final next = RTCVideoRenderer();
      await next.initialize();
      if (!mounted || !identical(share.local, stream)) {
        await next.dispose();
        return;
      }
      renderer = next;
      timeout = Timer(const Duration(seconds: 15), () {
        if (mounted && busy) unavailable();
      });
      next.onFirstFrameRendered = () {
        if (!mounted || renderer != next || !identical(share.local, stream)) {
          return;
        }
        timeout?.cancel();
        setState(() {
          busy = false;
          preview = stream;
        });
      };
      await showCameraStream(next, stream);
    } catch (_) {
      if (mounted) unavailable();
    }
  }

  void unavailable() {
    timeout?.cancel();
    renderer?.dispose();
    renderer = null;
    setState(() {
      busy = false;
      preview = null;
      error = widget.camera
          ? 'No preview available. Check camera permission or choose another camera.'
          : 'No preview available. Check screen recording permission or choose another source.';
    });
    if (share.active) share.stop();
  }

  @override
  void dispose() {
    widget.session.removeListener(_check);
    timeout?.cancel();
    renderer?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final stream = preview;
    return AlertDialog(
      scrollable: true,
      insetPadding: const EdgeInsets.all(14),
      title: Text(
        stream == null
            ? (widget.camera ? 'Choose camera' : 'Share screen')
            : 'Private preview',
      ),
      content: SizedBox(
        width: 510,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              stream == null
                  ? widget.camera
                        ? 'Select a camera for a private preview. Check the picture before sharing.'
                        : 'Choose a window or display to preview. System audio stays off.'
                  : 'Anyone in this room, including later arrivals, can watch. Check for private details before sharing.',
            ),
            const SizedBox(height: 12),
            if (error != null)
              Text(
                error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            if (stream != null)
              AspectRatio(
                aspectRatio: 16 / 9,
                child: ColoredBox(
                  color: Colors.black,
                  child: RTCVideoView(renderer!, mirror: widget.camera),
                ),
              )
            else if (busy)
              const LinearProgressIndicator()
            else
              FutureBuilder<List<ScreenSource>>(
                future: sources,
                builder: (context, snapshot) {
                  if (snapshot.connectionState == ConnectionState.waiting) {
                    return const LinearProgressIndicator();
                  }
                  final list = snapshot.data ?? [];
                  if (list.isEmpty) {
                    return Text(
                      widget.camera
                          ? 'Could not list cameras. Check camera permission and refresh.'
                          : 'No windows or displays available. Check your screen recording permission.',
                    );
                  }
                  return Column(
                    children: [
                      for (final source in list)
                        ListTile(
                          leading: Icon(source.icon),
                          title: Text(
                            source.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () => select(source),
                        ),
                    ],
                  );
                },
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        if (stream != null && widget.camera)
          TextButton(
            onPressed: () {
              renderer?.dispose();
              renderer = null;
              setState(() {
                preview = null;
                sources = widget.sources();
              });
              share.stop();
            },
            child: const Text('Choose another'),
          ),
        if (stream != null)
          FilledButton.icon(
            icon: Icon(
              widget.camera
                  ? Icons.videocam_outlined
                  : Icons.screen_share_outlined,
            ),
            label: Text(widget.camera ? 'Share camera' : 'Start sharing'),
            onPressed: () {
              if (widget.session.connected && share.publishPreview(stream)) {
                Navigator.pop(context);
              }
            },
          )
        else if (!busy)
          TextButton.icon(
            icon: const Icon(Icons.refresh),
            label: const Text('Refresh'),
            onPressed: () => setState(() {
              error = null;
              sources = widget.sources();
            }),
          ),
      ],
    );
  }
}
