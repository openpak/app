import 'dart:async';
import 'package:flutter/material.dart';
import 'api.dart';
import 'live.dart';

/// Live events are invalidations. Re-read both directions after reconnecting,
/// returning from the background, or missing a hint on a busy socket.
class FriendUpdates {
  FriendUpdates(OpenPakApi api, this.refresh) {
    subscription = LiveChanges.of(api).events.listen((event) {
      if (event == 'friends' || event == 'ready') refresh();
    });
    timer = Timer.periodic(const Duration(seconds: 30), (_) {
      final state = WidgetsBinding.instance.lifecycleState;
      if (state == null || state == AppLifecycleState.resumed) {
        refresh();
      }
    });
    lifecycle = AppLifecycleListener(onResume: refresh);
  }
  final VoidCallback refresh;
  late final AppLifecycleListener lifecycle;
  late final Timer timer;
  late final StreamSubscription<String> subscription;

  void dispose() {
    lifecycle.dispose();
    timer.cancel();
    subscription.cancel();
  }
}
