import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'api.dart';
import 'live.dart';
import 'voice_host.dart';
import 'widgets.dart';

/// No invitation text or join secret is inserted into a chat.
class ConversationCall extends StatefulWidget {
  const ConversationCall({
    super.key,
    required this.api,
    required this.target,
    required this.name,
    this.group = false,
    this.callback = false,
  });
  final OpenPakApi api;
  final String target, name;
  final bool group, callback;
  @override
  State<ConversationCall> createState() => _ConversationCallState();
}

class _ConversationCallState extends State<ConversationCall> {
  bool busy = false;
  Future<void> start(VoiceController calls) async {
    if (busy) return;
    if (calls.session != null) {
      showToast(context, 'Leave your current call before joining another.');
      return;
    }
    final token = widget.api.token;
    final target = widget.target;
    bool current() =>
        mounted &&
        widget.api.token == token &&
        target == widget.target &&
        calls.session == null;
    setState(() => busy = true);
    try {
      final active = await widget.api.conversationCall(
        target,
        group: widget.group,
      );
      if (!mounted || !current()) return;
      final joining = active != null;
      final accepted = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(joining ? 'Join call?' : 'Start call?'),
          content: Text(
            '${widget.name}\n\n${joining
                ? "${active.members.length} in the call."
                : widget.group
                ? "Group members can join this call."
                : "Your friend will be invited."} Joining uses your microphone. Camera and screen sharing start off.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel'),
            ),
            FilledButton.icon(
              icon: const Icon(Icons.call),
              label: Text(joining ? 'Join call' : 'Start call'),
              onPressed: () => Navigator.pop(ctx, true),
            ),
          ],
        ),
      );
      if (accepted != true || !current()) return;
      final room = await widget.api.conversationCall(
        target,
        group: widget.group,
        start: !joining,
      );
      if (!mounted || !current()) return;
      if (room == null || (joining && room.code != active.code)) {
        showToast(context, 'That call has ended.');
        return;
      }
      await calls.joinConversation(widget.api, room);
    } catch (_) {
      if (mounted && current()) {
        showToast(
          context,
          'Call unavailable. Check your connection and conversation access.',
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final calls = VoiceHost.of(context);
    if (calls == null) return const SizedBox.shrink();
    return IconButton(
      tooltip: widget.callback
          ? 'Call back'
          : widget.group
          ? 'Call group'
          : 'Call friend',
      onPressed: busy ? null : () => start(calls),
      icon: Icon(busy ? Icons.hourglass_top : Icons.call_outlined, size: 20),
    );
  }
}

class IncomingCall extends StatefulWidget {
  const IncomingCall({
    super.key,
    required this.api,
    required this.calls,
    this.quiet = false,
    this.events,
  });
  final OpenPakApi api;
  final VoiceController calls;
  final bool quiet;
  final Stream<String>? events;
  @override
  State<IncomingCall> createState() => _IncomingCallState();
}

class _IncomingCallState extends State<IncomingCall> {
  late final StreamSubscription<String> subscription;
  VoiceRoom? room;
  Timer? expiry, check;
  int epoch = 0;
  String? pendingId;
  bool answering = false;
  bool declining = false;
  bool declineFailed = false;
  late final String? token = widget.api.token;
  @override
  void initState() {
    super.initState();
    widget.calls.addListener(onCall);
    subscription = (widget.events ?? LiveChanges.of(widget.api).events).listen((
      e,
    ) {
      if (e.startsWith('call-stop:')) {
        if (pendingId == e.substring('call-stop:'.length)) dismiss();
        return;
      }
      if (!e.startsWith('call:') ||
          widget.quiet ||
          room != null ||
          widget.calls.session != null) {
        return;
      }
      final id = e.substring(5);
      if (id.isEmpty) return;
      pendingId = id;
      inspect(id, ++epoch, ring: true);
    });
  }

  void onCall() {
    if (widget.calls.session != null) {
      if (room != null) {
        dismiss();
      } else {
        epoch++;
      }
    }
  }

  @override
  void didUpdateWidget(IncomingCall old) {
    super.didUpdateWidget(old);
    if (widget.quiet && !old.quiet) clear();
  }

  void clear() {
    epoch++;
    room = null;
    pendingId = null;
    declining = false;
    declineFailed = false;
    answering = false;
    expiry?.cancel();
    check?.cancel();
  }

  void dismiss() => setState(clear);
  Future<void> decline(String id) async {
    if (token != widget.api.token || pendingId != id) return;
    final attempt = ++epoch;
    check?.cancel();
    setState(() {
      declining = true;
      declineFailed = false;
    });
    try {
      await widget.api.declineCall(id);
      if (mounted && epoch == attempt) dismiss();
    } catch (_) {
      if (!mounted || epoch != attempt) return;
      setState(() {
        declining = false;
        declineFailed = true;
      });
      check = Timer(const Duration(seconds: 4), () => inspect(id, attempt));
    }
  }

  Future<void> inspect(
    String id,
    int attempt, {
    bool ring = false,
    bool answer = false,
  }) async {
    bool valid() =>
        mounted &&
        epoch == attempt &&
        widget.api.token == token &&
        !widget.quiet &&
        widget.calls.session == null;
    try {
      final info = await widget.api.pendingCall(id);
      if (!valid()) return;
      if (info == null ||
          info.code != id ||
          info.kind != 'conversation' ||
          info.members.isEmpty) {
        dismiss();
        return;
      }
      if (answer) {
        dismiss();
        await widget.calls.joinConversation(widget.api, info, answer: true);
        return;
      }
      if (ring) {
        setState(() => room = info);
        expiry = Timer(const Duration(seconds: 30), dismiss);
        unawaited(
          SystemSound.play(SystemSoundType.alert).catchError((Object _) {}),
        );
      }
      check = Timer(const Duration(seconds: 4), () => inspect(id, attempt));
    } catch (_) {
      if (valid()) dismiss();
    }
  }

  @override
  void dispose() {
    widget.calls.removeListener(onCall);
    clear();
    subscription.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final incoming = room;
    if (incoming == null) return const SizedBox.shrink();
    final who = incoming.members.first.displayName;
    return Material(
      color: Theme.of(context).colorScheme.surfaceContainerHigh,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: [
              const Icon(Icons.ring_volume_outlined, size: 20),
              const SizedBox(width: 10),
              Expanded(
                child: Semantics(
                  liveRegion: true,
                  child: Text(
                    declineFailed
                        ? 'Could not decline. Try again.'
                        : '${incoming.title == "group" ? "Group call" : "Incoming call"} · $who',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
              IconButton(
                onPressed: answering || declining
                    ? null
                    : () => decline(incoming.code),
                icon: const Icon(
                  Icons.call_end,
                  color: Colors.redAccent,
                  semanticLabel: 'Decline call',
                ),
              ),
              FilledButton(
                onPressed: answering || declining
                    ? null
                    : () {
                        setState(() => answering = true);
                        check?.cancel();
                        inspect(incoming.code, ++epoch, answer: true);
                      },
                child: const Text('Answer'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
