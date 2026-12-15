import 'dart:convert';
import 'dart:io';
import 'app_updates.dart';

/// The packaged launcher owns version selection and the download. The app
/// only talks to its parent on loopback with a new secret for each launch.
class ReleaseUpdater extends PilotUpdater {
  const ReleaseUpdater(this.port, this.token);
  final int port;
  final String token;

  static ReleaseUpdater? fromEnvironment() {
    final port = int.tryParse(
      Platform.environment['OPENPAK_UPDATE_PORT'] ?? '',
    );
    final key = Platform.environment['OPENPAK_UPDATE_TOKEN'] ?? '';
    if (port == null ||
        port < 1 ||
        port > 65535 ||
        !RegExp(r'^[a-f0-9]{64}$').hasMatch(key)) {
      return null;
    }
    return ReleaseUpdater(port, key);
  }

  Future<UpdateState> request(String action) async {
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 3)
      ..findProxy = (_) => 'DIRECT';
    try {
      final req = await client.post('127.0.0.1', port, '/$action');
      req.followRedirects = false;
      req.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      final res = await req.close().timeout(const Duration(seconds: 4));
      if (res.statusCode != 200) {
        throw StateError('Release launcher unavailable');
      }
      final body = await res
          .transform(utf8.decoder)
          .join()
          .timeout(const Duration(seconds: 4));
      final data = jsonDecode(body) as Map<String, dynamic>;
      final pending = data['pending'] as int;
      return (
        build: (
          active: data['active'] as int,
          pending: pending == 0 ? null : pending,
        ),
        automatic: data['automatic'] as bool,
        checking: data['checking'] as bool,
        failed: data['failed'] as bool,
        lastCheck: data['lastCheck'] as String,
      );
    } finally {
      client.close(force: true);
    }
  }

  @override
  bool get stable => true;
  @override
  String version(int value) =>
      'v${value ~/ 100000000}.${value ~/ 10000 % 10000}.${value % 10000}';
  @override
  Future<BuildState> builds() async => (await inspect()).build;
  @override
  Future<UpdateState> inspect() => request('status');
  @override
  Future<void> check() async {
    await request('check');
  }

  @override
  Future<void> schedule(bool on) async {
    await request(on ? 'enable' : 'disable');
  }

  @override
  Future<void> restart() async {
    await request('restart');
  }
}
