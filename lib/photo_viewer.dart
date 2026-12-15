import 'package:flutter/material.dart';

// Keep the viewer on the same navigator as the conversation.
class PhotoViewer extends StatefulWidget {
  const PhotoViewer({super.key, required this.picture, required this.title});
  final Widget picture;
  final String title;
  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<PhotoViewer> {
  final transform = TransformationController();
  final canvas = GlobalKey();

  @override
  void dispose() {
    transform.dispose();
    super.dispose();
  }

  void zoom(double factor) {
    final center = canvas.currentContext!.size!.center(Offset.zero);
    final old = transform.value.getMaxScaleOnAxis();
    final next = (old * factor).clamp(1.0, 8.0);
    final point = transform.toScene(center);
    transform.value = next == 1
        ? Matrix4.identity()
        : (Matrix4.identity()
            ..translateByDouble(
              center.dx - point.dx * next,
              center.dy - point.dy * next,
              0,
              1,
            )
            ..scaleByDouble(next, next, 1, 1));
  }

  @override
  Widget build(BuildContext context) => Dialog.fullscreen(
    backgroundColor: const Color(0xff080e14),
    child: SafeArea(
      child: Column(
        children: [
          Row(
            children: [
              const SizedBox(width: 16),
              Expanded(
                child: Text(
                  widget.title,
                  overflow: TextOverflow.ellipsis,
                  maxLines: 1,
                  style: const TextStyle(color: Colors.white),
                ),
              ),
              IconButton(
                color: Colors.white,
                tooltip: 'Zoom out',
                icon: const Icon(Icons.remove),
                onPressed: () => zoom(0.5),
              ),
              IconButton(
                color: Colors.white,
                tooltip: 'Fit image',
                icon: const Icon(Icons.fit_screen_outlined),
                onPressed: () => transform.value = Matrix4.identity(),
              ),
              IconButton(
                color: Colors.white,
                tooltip: 'Zoom in',
                icon: const Icon(Icons.add),
                onPressed: () => zoom(2),
              ),
              IconButton(
                color: Colors.white,
                tooltip: 'Close image',
                icon: const Icon(Icons.close),
                onPressed: () => Navigator.pop(context),
              ),
              const SizedBox(width: 8),
            ],
          ),
          Expanded(
            child: GestureDetector(
              onDoubleTap: () =>
                  zoom(transform.value.getMaxScaleOnAxis() > 1 ? 0.125 : 2),
              child: InteractiveViewer(
                key: canvas,
                transformationController: transform,
                maxScale: 8,
                child: SizedBox.expand(child: widget.picture),
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
