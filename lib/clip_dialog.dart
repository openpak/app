import 'package:flutter/material.dart';
import 'package:media_kit/media_kit.dart' show MediaKit, Player, Media;
import 'package:media_kit_video/media_kit_video.dart';

class ClipDialog extends StatefulWidget {
  const ClipDialog(this.source, {super.key});
  final String source;
  @override
  State<ClipDialog> createState() => _ClipDialogState();
}

class _ClipDialogState extends State<ClipDialog> {
  Player? player;
  VideoController? controller;
  bool failed = false;
  @override
  void initState() {
    super.initState();
    start();
  }

  Future<void> start() async {
    try {
      MediaKit.ensureInitialized();
      final p = player = Player();
      controller = VideoController(p);
      p.stream.error.listen((_) {
        if (mounted) setState(() => failed = true);
      });
      await p.open(Media(widget.source));
    } catch (_) {
      if (mounted) setState(() => failed = true);
    }
  }

  @override
  void dispose() {
    player?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Dialog(
    insetPadding: const EdgeInsets.all(12),
    clipBehavior: Clip.antiAlias,
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 900),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Align(
            alignment: Alignment.centerRight,
            child: IconButton(
              tooltip: 'Close video',
              icon: const Icon(Icons.close),
              onPressed: () => Navigator.pop(context),
            ),
          ),
          Flexible(
            child: AspectRatio(
              aspectRatio: 16 / 9,
              child: failed
                  ? const Center(child: Text('Video unavailable'))
                  : Video(controller: controller!),
            ),
          ),
        ],
      ),
    ),
  );
}
