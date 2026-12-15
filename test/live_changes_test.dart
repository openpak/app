import 'dart:async';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:openpak/api.dart';
import 'package:openpak/live.dart';

void main() {
  test(
    'Shared live socket authenticates, reconnects and stops with its last subscriber',
    () async {
      final http = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      final sockets = <WebSocket>[];
      addTearDown(() async {
        for (final s in sockets) {
          await s.close();
        }
        await http.close(force: true);
      });
      http.listen((request) async {
        expect(request.headers.value('Authorization'), 'Bearer example');
        expect(request.uri.toString(), '/api/v1/me/live');
        final socket = await WebSocketTransformer.upgrade(request);
        sockets.add(socket);
        socket.listen((_) {});
        socket.add('ready');
      });
      final api = OpenPakApi(
        baseUrl: 'http://127.0.0.1:${http.port}',
        token: 'example',
      );
      final live = LiveChanges.of(api);
      final first = <String>[];
      final sub = live.events.listen(first.add);
      final next = StreamIterator(LiveChanges.of(api).events);
      Future<void> check(String want) async {
        expect(
          await next.moveNext().timeout(const Duration(seconds: 6)),
          isTrue,
        );
        expect(next.current, want);
      }

      await check('ready');
      expect(sockets, hasLength(1));
      sockets.first.add('dm');
      await check('dm');
      await sockets.first.close();
      await check('ready');
      expect(sockets, hasLength(2));
      expect(first, ['ready', 'dm', 'ready']);
      await sub.cancel();
      expect(live.connected, isTrue);
      await next.cancel();
      expect(live.connected, isFalse);
    },
  );
}
