import 'package:flutter/material.dart';
import 'dart:async';
import 'api.dart';
import 'voice.dart';
import 'voice_devices.dart';
import 'l10n.dart';

/// An OS-approved shortcut for the lifetime of one call.
abstract interface class TalkShortcut {
  Future<String> bind(String key, ValueChanged<bool> edge, VoidCallback lost);
  Future<void> close();
}

/// The call belongs to the signed-in client, independently of navigation.
class VoiceController extends ChangeNotifier with WidgetsBindingObserver {
  VoiceController({
    this.sessionFactory = VoiceSession.new,
    this.muted,
    String? talkKey,
    this.saveTalkKey,
    this.shortcutFactory,
  }) : _talkKey = talkKeys.contains(talkKey) ? talkKey : null {
    muted?.addListener(_syncMic);
  }
  final TalkShortcut Function()? shortcutFactory;
  TalkShortcut? _shortcut;
  String? _trigger;
  bool get globalTalk => _trigger != null;
  bool get binding => _shortcut != null && !globalTalk;
  String get trigger => _trigger ?? _talkKey ?? 'Open mic';
  bool shortcutFailed = false;
  Timer? _guard;

  void _detachShortcut() {
    final old = _shortcut;
    _shortcut = null;
    _trigger = null;
    _guard?.cancel();
    if (old != null) {
      session?.holdToTalk(false);
      unawaited(old.close().catchError((Object _) {}));
    }
  }

  Future<void> toggleGlobalTalk() async {
    shortcutFailed = false;
    if (_shortcut != null) {
      _detachShortcut();
      notifyListeners();
      return;
    }
    final key = talkKey;
    final call = session;
    if (key == null ||
        call == null ||
        !call.connected ||
        call.failure != null ||
        shortcutFactory == null) {
      return;
    }
    call.holdToTalk(false);
    final TalkShortcut shortcut;
    try {
      shortcut = shortcutFactory!();
    } catch (_) {
      shortcutFailed = true;
      notifyListeners();
      return;
    }
    _shortcut = shortcut;
    notifyListeners();
    void lost() {
      if (_shortcut != shortcut) return;
      _detachShortcut();
      shortcutFailed = true;
      notifyListeners();
    }

    bool pressed = false;
    try {
      final label = await shortcut
          .bind(key, (down) {
            if (_shortcut != shortcut || !globalTalk || pressed == down) return;
            pressed = down;
            _guard?.cancel();
            // Fail closed if a compositor disappears without sending release.
            if (down) {
              _guard = Timer(
                const Duration(seconds: 60),
                () => call.holdToTalk(false),
              );
            }
            call.holdToTalk(down);
          }, lost)
          .timeout(const Duration(minutes: 2));
      if (_shortcut != shortcut) return;
      call.holdToTalk(false);
      _trigger = label;
      notifyListeners();
    } catch (_) {
      lost();
    }
  }

  static const talkKeys = ['F6', 'F7', 'F8', 'F9'];
  final ValueChanged<String?>? saveTalkKey;
  String? _talkKey;
  String? get talkKey => _talkKey;
  void selectTalkKey(String? key) {
    if (key == _talkKey || (key != null && !talkKeys.contains(key))) return;
    session?.holdToTalk(false);
    _detachShortcut();
    shortcutFailed = false;
    _talkKey = key;
    session?.setPushToTalk(key != null);
    saveTalkKey?.call(key);
    notifyListeners();
  }

  final VoiceSession Function(OpenPakApi, String) sessionFactory;
  Timer? _unanswered;
  bool _answered = false;
  Future<void> joinConversation(
    OpenPakApi api,
    VoiceRoom room, {
    bool answer = false,
  }) async {
    if (session != null || room.kind != 'conversation' || room.code.isEmpty) {
      return;
    }
    await join(sessionFactory(api, room.code)..answeringInvitation = answer);
  }

  final ValueNotifier<bool>? muted;
  final devices = VoiceDevices();
  VoiceSession? session;
  void _syncMic() {
    final s = session;
    if (s != null && muted != null && s.microphoneMuted != muted!.value) {
      s.toggleMute();
    }
  }

  void _update() {
    final call = session;
    if (call?.failure != null || call?.connected != true) _detachShortcut();
    if (call != null &&
        (call.failure == 'call_declined' ||
            (call.answeringInvitation &&
                call.failure == 'voice_room_unknown'))) {
      _unanswered?.cancel();
      _unanswered = Timer(const Duration(seconds: 3), () {
        if (session == call) leave();
      });
    }
    if (call != null &&
        call.connected &&
        call.roster.room?.kind == 'conversation') {
      if (call.roster.peers.isNotEmpty) {
        _answered = true;
        _unanswered?.cancel();
      } else if (_answered && call.roster.room?.title == 'dm') {
        scheduleMicrotask(() {
          if (session == call && call.roster.peers.isEmpty) leave();
        });
      } else if (!_answered) {
        _unanswered ??= Timer(const Duration(seconds: 45), () {
          if (session == call && !_answered) leave();
        });
      }
    }
    if (muted != null && session != null) {
      muted!.value = session!.microphoneMuted;
    }
    notifyListeners();
  }

  Future<void> join(VoiceSession next) async {
    if (session != null) {
      next.dispose();
      return;
    }
    WidgetsBinding.instance.addObserver(this);
    next.devices = devices;
    next.setPushToTalk(_talkKey != null);
    session = next;
    next.addListener(_update);
    _syncMic();
    notifyListeners();
    await devices.stopTest();
    if (session == next) await next.start();
  }

  Future<void> leave() async {
    final old = session;
    if (old == null) return;
    WidgetsBinding.instance.removeObserver(this);
    _unanswered?.cancel();
    _unanswered = null;
    _answered = false;
    old.removeListener(_update);
    _detachShortcut();
    shortcutFailed = false;
    old.holdToTalk(false);
    session = null;
    notifyListeners();
    try {
      await old.leave();
    } finally {
      old.dispose();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) session?.holdToTalk(false);
    if (state == AppLifecycleState.hidden ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      session?.suspendVideo();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _unanswered?.cancel();
    muted?.removeListener(_syncMic);
    session?.removeListener(_update);
    _detachShortcut();
    unawaited(devices.stopTest());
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
    this.incoming,
    required this.open,
    required this.child,
  });
  final VoiceController controller;
  final Widget? incoming;
  final VoidCallback open;
  final Widget child;
  @override
  Widget build(BuildContext context) => VoiceHost(
    controller: controller,
    child: Column(
      children: [
        Expanded(child: child),
        if (incoming != null) incoming!,
        ListenableBuilder(
          listenable: controller,
          builder: (context, _) {
            final s = controller.session;
            if (s == null) return const SizedBox.shrink();
            final l = context.l10n;
            final failed = s.failure != null;
            final speakers = s.audibleSpeakers;
            final talking = speakers.isNotEmpty;
            final detail = talking
                ? speakers.length > 2
                      ? '${speakers.take(2).join(', ')} +${speakers.length - 2}'
                      : speakers.join(', ')
                : '${s.roster.peers.length + 1} in voice';
            final label = s.failure == 'call_declined'
                ? 'Call declined'
                : s.answeringInvitation && s.failure == 'voice_room_unknown'
                ? 'Invitation ended'
                : failed
                ? l.voiceFailedDisconnected
                : !s.connected
                ? 'Connecting to voice…'
                : s.deafened
                ? 'Voice connected · Deafened'
                : controller.talkKey != null && !s.microphoneMuted
                ? s.muted
                      ? 'Hold ${controller.trigger} to talk'
                      : 'Transmitting · ${controller.trigger}'
                : s.microphoneMuted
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
                              : talking
                              ? Icons.graphic_eq
                              : Icons.headset_mic_outlined,
                          size: 17,
                        ),
                        label: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              label,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            if (s.connected && !failed)
                              Text(
                                detail,
                                semanticsLabel: talking
                                    ? '${l.voiceSpeaking} · ${speakers.join(', ')}'
                                    : detail,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.labelSmall
                                    ?.copyWith(
                                      color: talking
                                          ? Theme.of(
                                              context,
                                            ).colorScheme.primary
                                          : Theme.of(
                                              context,
                                            ).colorScheme.onSurfaceVariant,
                                    ),
                              ),
                          ],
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
                          s.microphoneMuted ? Icons.mic_off : Icons.mic,
                          semanticLabel: s.deafened
                              ? 'Unmute and undeafen'
                              : s.microphoneMuted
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
