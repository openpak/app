import 'package:flutter/material.dart';
import 'voice.dart';
import 'l10n.dart';

/// The call belongs to the signed-in client, independently of navigation.
class VoiceController extends ChangeNotifier with WidgetsBindingObserver {
  VoiceController({this.muted}) {
    muted?.addListener(_syncMic);
  }
  final ValueNotifier<bool>? muted;
  VoiceSession? session;
  void _syncMic() {
    final s = session;
    if (s != null && muted != null && s.muted != muted!.value) s.toggleMute();
  }

  void _update() {
    if (muted != null && session != null) muted!.value = session!.muted;
    notifyListeners();
  }

  Future<void> join(VoiceSession next) async {
    if (session != null) {
      next.dispose();
      return;
    }
    WidgetsBinding.instance.addObserver(this);
    session = next;
    next.addListener(_update);
    _syncMic();
    notifyListeners();
    await next.start();
  }

  Future<void> leave() async {
    final old = session;
    if (old == null) return;
    WidgetsBinding.instance.removeObserver(this);
    session = null;
    old.removeListener(_update);
    notifyListeners();
    try {
      await old.leave();
    } finally {
      old.dispose();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.hidden ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      session?.suspendVideo();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    muted?.removeListener(_syncMic);
    session?.removeListener(_update);
    session?.dispose();
    session = null;
    super.dispose();
  }
}

class VoiceHost extends InheritedWidget {
  const VoiceHost({super.key, required this.controller, required super.child});
  final VoiceController controller;
  static VoiceController? of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<VoiceHost>()?.controller;
  @override
  bool updateShouldNotify(VoiceHost oldWidget) =>
      oldWidget.controller != controller;
}

/// Always visible while a microphone could be live, including during setup.
class VoiceStrip extends StatelessWidget {
  const VoiceStrip({
    super.key,
    required this.controller,
    required this.open,
    required this.child,
  });
  final VoiceController controller;
  final VoidCallback open;
  final Widget child;
  @override
  Widget build(BuildContext context) => VoiceHost(
    controller: controller,
    child: Column(
      children: [
        Expanded(child: child),
        ListenableBuilder(
          listenable: controller,
          builder: (context, _) {
            final s = controller.session;
            if (s == null) return const SizedBox.shrink();
            final l = context.l10n;
            final failed = s.failure != null;
            final label = failed
                ? l.voiceFailedDisconnected
                : !s.connected
                ? 'Connecting to voice…'
                : s.deafened
                ? 'Voice connected · Deafened'
                : s.muted
                ? 'Voice connected · Muted'
                : 'Voice connected · Mic on';
            return Material(
              color: Theme.of(context).colorScheme.surfaceContainer,
              child: SafeArea(
                top: false,
                child: Row(
                  children: [
                    Expanded(
                      child: TextButton.icon(
                        onPressed: open,
                        icon: Icon(
                          failed
                              ? Icons.headset_off_outlined
                              : Icons.headset_mic_outlined,
                          size: 17,
                        ),
                        label: Text(
                          label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ),
                    if (s.screen.active)
                      IconButton(
                        onPressed: s.screen.stop,
                        icon: Icon(
                          Icons.stop_screen_share_outlined,
                          color: Theme.of(context).colorScheme.error,
                          semanticLabel: 'Stop screen sharing',
                        ),
                      ),
                    if (s.video.active)
                      IconButton(
                        onPressed: s.video.stop,
                        icon: Icon(
                          Icons.videocam,
                          color: Theme.of(context).colorScheme.error,
                          semanticLabel: 'Stop camera',
                        ),
                      ),
                    if (!failed)
                      IconButton(
                        onPressed: s.toggleDeafen,
                        icon: Icon(
                          s.deafened
                              ? Icons.headset_off_outlined
                              : Icons.headphones_outlined,
                          semanticLabel: s.deafened ? 'Undeafen' : 'Deafen',
                        ),
                      ),
                    if (!failed)
                      IconButton(
                        onPressed: s.toggleMute,
                        icon: Icon(
                          s.muted ? Icons.mic_off : Icons.mic,
                          semanticLabel: s.deafened
                              ? 'Unmute and undeafen'
                              : s.muted
                              ? l.voiceUnmute
                              : l.voiceMute,
                        ),
                      ),
                    IconButton(
                      onPressed: controller.leave,
                      icon: Icon(
                        Icons.call_end,
                        semanticLabel: l.voiceLeave,
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                    const SizedBox(width: 8),
                  ],
                ),
              ),
            );
          },
        ),
      ],
    ),
  );
}
