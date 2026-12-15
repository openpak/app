import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'call_video.dart';
import 'voice.dart';
import 'screen_share.dart';
import 'voice_host.dart';
import 'widgets.dart';

bool get _mobile => [
  TargetPlatform.android,
  TargetPlatform.iOS,
].contains(defaultTargetPlatform);

class _FlipCamera extends StatelessWidget {
  const _FlipCamera(this.video);
  final CallVideo video;
  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: 'Switch camera',
    icon: const Icon(Icons.flip_camera_ios_outlined),
    onPressed: video.flipping
        ? null
        : () async {
            if (!await video.flip() && context.mounted && !video.active) {
              showToast(
                context,
                'Unable to switch cameras. Camera sharing stopped.',
              );
            }
          },
  );
}

class CameraButton extends StatelessWidget {
  const CameraButton({super.key, required this.session});
  final VoiceSession session;
  Future<void> start(BuildContext context) async {
    if (!_mobile) return previewCamera(context, session);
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
    required this.expand,
  });
  final bool screen;
  final VoidCallback expand;
  final VoiceSession session;
  final VoicePeer? peer;
  @override
  Widget build(BuildContext context) {
    final video = screen ? session.screen : session.video;
    final id = peer?.id;
    final self = id == null;
    if (self && !video.publishing || !self && !video.available(id)) {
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
                  mirror: self && !screen && video.frontFacing,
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
                      if (self && !screen && _mobile) _FlipCamera(video),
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
                        tooltip: screen ? 'Expand screen' : 'Expand camera',
                        onPressed: self && !video.publishing ? null : expand,
                        icon: const Icon(Icons.fullscreen, color: Colors.white),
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

typedef WatchTarget = ({String? peer, bool screen});

extension WatchSource on WatchTarget {
  CallVideo channel(VoiceSession session) =>
      screen ? session.screen : session.video;
  bool available(VoiceSession? session) {
    if (session == null || !session.connected || session.failure != null) {
      return false;
    }
    final id = peer;
    final video = channel(session);
    return id == null
        ? video.publishing
        : session.roster.peers.containsKey(id) && video.watching(id);
  }

  String title(VoiceSession session) {
    final id = peer;
    final who = id == null
        ? 'You'
        : session.roster.peers[id]?.name ?? 'Participant';
    return '$who · ${screen ? "Screen" : "Camera"}';
  }
}

class ExpandedVideo extends StatefulWidget {
  const ExpandedVideo({
    super.key,
    required this.session,
    required this.target,
    required this.select,
    required this.leave,
  });
  final VoiceSession session;
  final WatchTarget target;
  final ValueChanged<WatchTarget?> select;
  final VoidCallback leave;

  @override
  State<ExpandedVideo> createState() => _ExpandedVideoState();
}

class _ExpandedVideoState extends State<ExpandedVideo> {
  final transform = TransformationController();
  @override
  void dispose() {
    transform.dispose();
    super.dispose();
  }

  void reset() => transform.value = Matrix4.identity();
  void close() => widget.select(null);

  @override
  Widget build(BuildContext context) {
    final s = widget.session;
    final target = widget.target;
    final video = target.channel(s);
    final id = target.peer;
    final stream = id == null ? video.local : video.remote(id);
    final choices = <WatchTarget>[
      for (final peer in <String?>[null, ...s.roster.peers.keys])
        for (final screen in [true, false])
          if ((peer: peer, screen: screen).available(s))
            (peer: peer, screen: screen),
    ];
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) close();
      },
      child: CallbackShortcuts(
        bindings: {
          const SingleActivator(LogicalKeyboardKey.escape): close,
          const SingleActivator(LogicalKeyboardKey.digit0, control: true):
              reset,
          const SingleActivator(LogicalKeyboardKey.digit0, meta: true): reset,
        },
        child: Focus(
          autofocus: true,
          child: Scaffold(
            backgroundColor: Colors.black,
            body: SafeArea(
              child: Column(
                children: [
                  Material(
                    child: Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Row(
                        children: [
                          IconButton(
                            tooltip: 'Return to voice room',
                            onPressed: close,
                            icon: const Icon(Icons.fullscreen_exit),
                          ),
                          Expanded(
                            child: Text(
                              target.title(s),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          if (id == null && !target.screen && _mobile)
                            _FlipCamera(video),
                          if (choices.length > 1)
                            PopupMenuButton<WatchTarget>(
                              tooltip: 'Switch video',
                              initialValue: target,
                              icon: const Icon(Icons.video_collection_outlined),
                              onSelected: (choice) {
                                if (choice.available(s)) widget.select(choice);
                              },
                              itemBuilder: (_) => [
                                for (final choice in choices)
                                  PopupMenuItem(
                                    value: choice,
                                    child: Text(
                                      choice.title(s),
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                              ],
                            ),
                          IconButton(
                            tooltip: id == null
                                ? (target.screen ? 'Stop sharing' : 'End video')
                                : 'Stop watching',
                            onPressed: () {
                              close();
                              if (id == null) {
                                video.stop();
                              } else {
                                video.unwatch(id);
                              }
                            },
                            icon: Icon(
                              id != null
                                  ? Icons.visibility_off_outlined
                                  : target.screen
                                  ? Icons.stop_screen_share_outlined
                                  : Icons.videocam_off_outlined,
                            ),
                          ),
                          IconButton(
                            tooltip: 'Reset zoom',
                            onPressed: reset,
                            icon: const Icon(Icons.fit_screen),
                          ),
                        ],
                      ),
                    ),
                  ),
                  Expanded(
                    child: SizedBox.expand(
                      child: stream == null
                          ? const Center(
                              child: Text(
                                'Connecting video…',
                                style: TextStyle(color: Colors.white),
                              ),
                            )
                          : InteractiveViewer(
                              transformationController: transform,
                              maxScale: 6,
                              child: _Picture(
                                key: ObjectKey(stream),
                                stream: stream,
                                mirror:
                                    id == null &&
                                    !target.screen &&
                                    video.frontFacing,
                              ),
                            ),
                    ),
                  ),
                  if (context.findAncestorWidgetOfExactType<VoiceStrip>() ==
                      null)
                    Material(
                      child: SizedBox(
                        width: double.infinity,
                        child: Wrap(
                          alignment: WrapAlignment.center,
                          children: [
                            IconButton(
                              tooltip: s.deafened
                                  ? 'Unmute and undeafen'
                                  : s.microphoneMuted
                                  ? 'Unmute microphone'
                                  : 'Mute microphone',
                              onPressed: s.toggleMute,
                              icon: Icon(
                                s.microphoneMuted ? Icons.mic_off : Icons.mic,
                              ),
                            ),
                            IconButton(
                              tooltip: s.deafened ? 'Undeafen' : 'Deafen',
                              onPressed: s.toggleDeafen,
                              icon: Icon(
                                s.deafened
                                    ? Icons.headset_off_outlined
                                    : Icons.headphones,
                              ),
                            ),
                            IconButton(
                              tooltip: 'Leave call',
                              onPressed: widget.leave,
                              icon: const Icon(
                                Icons.call_end,
                                color: Colors.redAccent,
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
        ),
      ),
    );
  }
}
