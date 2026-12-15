import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'call_video.dart';
import 'voice.dart';
import 'widgets.dart';

class CameraButton extends StatelessWidget {
  const CameraButton({super.key, required this.session});
  final VoiceSession session;
  Future<void> start(BuildContext context) async {
    final accepted = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Share your camera?'),
        content: Text(
          'Anyone in this ${session.roster.room?.kind == 'public' ? 'public ' : ''}room, including people who join later, can watch. Video stays on while you browse OpenPak. Use the red camera button to stop.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton.icon(
            onPressed: () => Navigator.pop(ctx, true),
            icon: const Icon(Icons.videocam_outlined),
            label: const Text('Share camera'),
          ),
        ],
      ),
    );
    if (accepted != true ||
        !context.mounted ||
        !session.connected ||
        session.video.active) {
      return;
    }
    final ok = await session.video.start();
    if (!ok &&
        context.mounted &&
        session.connected &&
        !session.video.active &&
        WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
      showToast(
        context,
        'Camera unavailable. Check your camera permission and device.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final video = session.video;
    return IconButton(
      tooltip: video.active ? 'Stop camera' : 'Turn on camera',
      icon: Icon(
        video.active ? Icons.videocam : Icons.videocam_outlined,
        color: video.active ? Theme.of(context).colorScheme.error : null,
      ),
      onPressed: video.active ? video.stop : () => start(context),
    );
  }
}

class CameraTile extends StatelessWidget {
  const CameraTile({
    super.key,
    required this.session,
    this.peer,
    this.screen = false,
  });
  final bool screen;
  final VoiceSession session;
  final VoicePeer? peer;
  @override
  Widget build(BuildContext context) {
    final video = screen ? session.screen : session.video;
    final id = peer?.id;
    final self = id == null;
    if (self && !(screen ? video.publishing : video.active) ||
        !self && !video.available(id)) {
      return const SizedBox.shrink();
    }
    if (!self && !video.watching(id)) {
      return Align(
        alignment: Alignment.centerLeft,
        child: Padding(
          padding: const EdgeInsets.only(left: 16),
          child: TextButton.icon(
            onPressed: () => video.watch(id),
            icon: Icon(
              screen ? Icons.screen_share_outlined : Icons.videocam_outlined,
              size: 18,
            ),
            label: Text(
              video.failed.contains(id)
                  ? 'Video interrupted · Retry'
                  : screen
                  ? 'Watch screen'
                  : 'Watch camera',
            ),
          ),
        ),
      );
    }
    final stream = self ? video.local : video.remote(id);
    final viewers = video.viewers;
    final title = self
        ? '${screen ? 'Your screen' : 'You'} · $viewers watching'
        : '${peer!.name}${screen ? ' · Screen' : ''}';
    return Center(
      child: Container(
        constraints: const BoxConstraints(maxWidth: 620),
        margin: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: Colors.black,
          borderRadius: BorderRadius.circular(14),
        ),
        child: AspectRatio(
          aspectRatio: 16 / 9,
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (stream == null)
                Center(
                  child: Text(
                    self ? 'Opening camera…' : 'Connecting video…',
                    style: const TextStyle(color: Colors.white),
                  ),
                )
              else
                _Picture(
                  key: ObjectKey(stream),
                  stream: stream,
                  mirror: self && !screen,
                ),
              Align(
                alignment: Alignment.bottomCenter,
                child: ColoredBox(
                  color: Colors.black54,
                  child: Row(
                    children: [
                      const SizedBox(width: 12),
                      const Icon(
                        Icons.circle,
                        color: Colors.redAccent,
                        size: 9,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      IconButton(
                        tooltip: self
                            ? (screen ? 'Stop sharing' : 'End video')
                            : 'Stop watching',
                        onPressed: self ? video.stop : () => video.unwatch(id),
                        icon: Icon(
                          self
                              ? (screen
                                    ? Icons.stop_screen_share_outlined
                                    : Icons.videocam_off_outlined)
                              : Icons.close,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Picture extends StatefulWidget {
  const _Picture({super.key, required this.stream, required this.mirror});
  final MediaStream stream;
  final bool mirror;
  @override
  State<_Picture> createState() => _PictureState();
}

class _PictureState extends State<_Picture> {
  final renderer = RTCVideoRenderer();
  bool ready = false, failed = false;
  late final Future<void> loading;
  @override
  void initState() {
    super.initState();
    loading = load();
  }

  Future<void> load() async {
    try {
      await renderer.initialize();
      if (!mounted) return;
      await showCameraStream(renderer, widget.stream);
      if (mounted) setState(() => ready = true);
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
  }

  @override
  void dispose() {
    loading.whenComplete(renderer.dispose);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ready
      ? RTCVideoView(renderer, mirror: widget.mirror)
      : Center(
          child: Text(
            failed ? 'Video unavailable' : 'Loading video…',
            style: const TextStyle(color: Colors.white),
          ),
        );
}
