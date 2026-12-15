import 'dart:async';
import 'dart:io';
import 'dart:math';
import 'api.dart';

/// Share a single credential-bound connection across the visible native views.
/// The socket only signals a change. HTTP remains authoritative for all data.
class LiveChanges {
  LiveChanges(this.api) {
    _events = StreamController<String>.broadcast(
      onListen: _start,
      onCancel: stop,
    );
  }
  final OpenPakApi api;
  static final _instances = Expando<LiveChanges>();
  static LiveChanges of(OpenPakApi api) => _instances[api] ??= LiveChanges(api);
  late final StreamController<String> _events;
  Stream<String> get events => _events.stream;
  WebSocket? _socket;
  Timer? _retry;
  int _epoch = 0, _attempt = 0;
  bool connected = false;

  void stop() {
    _epoch++;
    connected = false;
    _retry?.cancel();
    _socket?.close();
    _socket = null;
    _attempt = 0;
  }

  void _start() async {
    final token = api.token;
    if (token == null || !api.nativeLive) return;
    final epoch = ++_epoch;
    bool active() =>
        epoch == _epoch && token == api.token && _events.hasListener;
    final url = Uri.parse('${api.baseUrl}/api/v1/me/live');
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 8);
    try {
      final socket = await WebSocket.connect(
        url.replace(scheme: url.scheme == 'https' ? 'wss' : 'ws').toString(),
        headers: {'Authorization': 'Bearer $token'},
        customClient: client,
      ).timeout(const Duration(seconds: 12));
      if (!active()) {
        await socket.close();
        return;
      }
      _socket = socket;
      socket.pingInterval = const Duration(seconds: 25);
      await for (final event in socket) {
        if (!active()) break;
        if (event is! String) continue;
        if (event == 'ready') {
          connected = true;
          _attempt = 0;
        }
        if (connected) _events.add(event);
      }
    } catch (_) {
      // A transport failure never invalidates the account.
    } finally {
      client.close(force: true);
      if (active()) {
        connected = false;
        _socket = null;
        _retry = Timer(
          Duration(
            milliseconds: (1000 << min(_attempt++, 5)) + Random().nextInt(500),
          ),
          _start,
        );
      }
    }
  }
}
