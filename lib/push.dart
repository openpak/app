import 'dart:async';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'api.dart';
import 'open_sites.dart';
import 'open_url.dart';
import 'l10n.dart';
import 'widgets.dart';

/// Builds without a project never initialize Firebase or request permission.
class Push {
  static const _id = String.fromEnvironment('FCM_APP_ID');
  static const _key = String.fromEnvironment('FCM_API_KEY');
  static const _project = String.fromEnvironment('FCM_PROJECT_ID');
  static const _sender = String.fromEnvironment('FCM_SENDER_ID');
  static const enabled =
      _id != '' && _key != '' && _project != '' && _sender != '';
  static const storage = FlutterSecureStorage();
  static const _pref = 'openpak.notifications';
  static final active = ValueNotifier(false);
  static StreamSubscription<String>? _renew;
  static StreamSubscription<RemoteMessage>? _opened;
  static String? _registered;

  static Future<void> start(OpenPakApi api, void Function(Uri) open) async {
    if (!enabled) return;
    try {
      await Firebase.initializeApp(
        options: const FirebaseOptions(
          apiKey: _key,
          appId: _id,
          messagingSenderId: _sender,
          projectId: _project,
          iosBundleId: 'org.openpak.openpak',
        ),
      );
      void route(RemoteMessage message) {
        unawaited(openNotification(message.data['type'], open));
      }

      _opened ??= FirebaseMessaging.onMessageOpenedApp.listen(route);
      final initial = await FirebaseMessaging.instance.getInitialMessage();
      if (initial != null) route(initial);
      if (api.token != null && await storage.read(key: _pref) == 'yes') {
        await subscribe(api, ask: false);
      }
    } catch (_) {}
  }

  static Future<bool> subscribe(OpenPakApi api, {bool ask = true}) async {
    final session = api.token;
    if (!enabled || session == null) return false;
    final messaging = FirebaseMessaging.instance;
    final settings = ask
        ? await messaging.requestPermission()
        : await messaging.getNotificationSettings();
    if (settings.authorizationStatus != AuthorizationStatus.authorized) {
      return false;
    }
    final first = Completer<String>();
    final initial = messaging.onRegistered.listen((id) {
      if (!first.isCompleted) first.complete(id);
    });
    late final String token;
    try {
      await messaging.register();
      token = await first.future.timeout(const Duration(seconds: 20));
    } finally {
      await initial.cancel();
    }
    if (token.isEmpty || session != api.token) return false;
    await api.registerPush(token);
    if (session != api.token) return false;
    _registered = token;
    await storage.write(key: _pref, value: 'yes');
    active.value = true;
    await _renew?.cancel();
    _renew = messaging.onRegistered.listen((next) async {
      if (!active.value || api.token != session) return;
      try {
        await api.registerPush(next);
        final old = _registered;
        _registered = next;
        if (old != null && old != next) await api.forgetPush(old);
      } catch (_) {}
    });
    return true;
  }

  static Future<void> stop(OpenPakApi api) async {
    if (!enabled) return;
    active.value = false;
    await _renew?.cancel();
    final old = _registered;
    _registered = null;
    try {
      await storage.delete(key: _pref);
    } catch (_) {}
    if (old != null && api.token != null) {
      try {
        await api.forgetPush(old).timeout(const Duration(seconds: 4));
      } catch (_) {}
    }
    try {
      await FirebaseMessaging.instance.unregister();
    } catch (_) {}
  }
}

// Only a tap on a push can take this path. Never follow a supplied URL.
Future<void> openNotification(Object? type, void Function(Uri) open) async {
  if (type == 'community_dm') {
    try {
      await openExternalUrl(communityInbox);
    } catch (_) {
      open(Uri.parse('openpak://friends'));
    }
    return;
  }
  final uri = notificationRoute(type);
  if (uri != null) open(uri);
}

Uri? notificationRoute(Object? type) => switch (type) {
  'friend_request' ||
  'friend_accepted' ||
  'message' => Uri.parse('openpak://friends'),
  'call' => Uri.parse('openpak://calls'),
  'invitation' => Uri.parse('openpak://invitations'),
  _ => null,
};

class PushRow extends StatefulWidget {
  const PushRow({super.key, required this.api});
  final OpenPakApi api;
  @override
  State<PushRow> createState() => _PushRowState();
}

class _PushRowState extends State<PushRow> {
  bool busy = false;
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<bool>(
    valueListenable: Push.active,
    builder: (context, value, _) => SwitchListTile(
      title: Text(context.l10n.pushLabel),
      value: value,
      onChanged: busy
          ? null
          : (on) async {
              setState(() => busy = true);
              try {
                if (on) {
                  if (!await Push.subscribe(widget.api) && context.mounted) {
                    showToast(context, context.l10n.pushFailed);
                  }
                } else {
                  await Push.stop(widget.api);
                }
              } catch (_) {
                if (context.mounted) {
                  showToast(context, context.l10n.pushFailed);
                }
              } finally {
                if (mounted) setState(() => busy = false);
              }
            },
    ),
  );
}
