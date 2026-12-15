import 'dart:async';
import 'dart:ffi';
import 'dart:io';
import 'package:dbus/dbus.dart';
import 'package:flutter/foundation.dart';
import 'shared/voice_host.dart';

TalkShortcut desktopShortcut() =>
    Platform.isLinux ? PortalShortcut() : FunctionKeyShortcut();

// Poll only the explicitly selected function key. No keyboard hook or text events.
class FunctionKeyShortcut implements TalkShortcut {
  FunctionKeyShortcut({this.testReader});
  final bool Function()? testReader;
  Timer? _timer;
  bool Function() _reader(String key) {
    final index = VoiceController.talkKeys.indexOf(key);
    if (index < 0) throw ArgumentError.value(key);
    if (Platform.isWindows) {
      final read = DynamicLibrary.open('user32.dll')
          .lookupFunction<Int16 Function(Int32), int Function(int)>(
            'GetAsyncKeyState',
          );
      return () => read(0x75 + index) < 0;
    }
    if (Platform.isMacOS) {
      final cg = DynamicLibrary.open(
        '/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics',
      );
      final allowed = cg.lookupFunction<Bool Function(), bool Function()>(
        'CGPreflightListenEventAccess',
      );
      if (!allowed()) throw StateError('Input Monitoring unavailable');
      final read = cg
          .lookupFunction<
            Bool Function(Int32, Uint16),
            bool Function(int, int)
          >('CGEventSourceKeyState');
      final code = const [97, 98, 100, 101][index];
      return () => read(0, code);
    }
    throw UnsupportedError('No shortcut provider');
  }

  @override
  Future<String> bind(
    String key,
    ValueChanged<bool> edge,
    VoidCallback lost,
  ) async {
    final read = testReader ?? _reader(key);
    // A key already held when permission is granted cannot start transmission.
    var down = read();
    _timer = Timer.periodic(const Duration(milliseconds: 20), (_) {
      try {
        final next = read();
        if (next != down) {
          down = next;
          edge(next);
        }
      } catch (_) {
        _timer?.cancel();
        lost();
      }
    });
    return key;
  }

  @override
  Future<void> close() async => _timer?.cancel();
}

class PortalShortcut implements TalkShortcut {
  PortalShortcut({DBusClient? client}) : bus = client ?? DBusClient.session();
  final DBusClient bus;
  static const service = 'org.freedesktop.portal.Desktop';
  static const shortcuts = 'org.freedesktop.portal.GlobalShortcuts';
  static const id = 'openpak-push-to-talk';
  static final root = DBusObjectPath('/org/freedesktop/portal/desktop');
  final _listeners = <StreamSubscription<dynamic>>[];
  DBusObjectPath? _session;
  bool _closed = false;
  final token = 'op${DateTime.now().microsecondsSinceEpoch}';

  Future<Map<String, DBusValue>> _request(
    String name,
    List<DBusValue> args, [
    Map<String, DBusValue> options = const {},
  ]) async {
    final handle = '${token}_$name';
    final sender = bus.uniqueName.substring(1).replaceAll('.', '_');
    final path = DBusObjectPath('${root.value}/request/$sender/$handle');
    final reply = Completer<DBusSignal>();
    final sub =
        DBusSignalStream(
          bus,
          sender: service,
          path: path,
          interface: 'org.freedesktop.portal.Request',
          name: 'Response',
        ).listen((s) {
          if (!reply.isCompleted) reply.complete(s);
        });
    _listeners.add(sub);
    final result = await bus.callMethod(
      destination: service,
      path: root,
      interface: shortcuts,
      name: name,
      values: [
        ...args,
        DBusDict.stringVariant({
          ...options,
          'handle_token': DBusString(handle),
        }),
      ],
    );
    if (result.returnValues.single != path) {
      throw StateError('Request handle mismatch');
    }
    final signal = await reply.future.timeout(const Duration(seconds: 110));
    if (_closed || signal.values.first.asUint32() != 0) {
      throw StateError('Shortcut declined');
    }
    return signal.values[1].asStringVariantDict();
  }

  @override
  Future<String> bind(
    String key,
    ValueChanged<bool> edge,
    VoidCallback lost,
  ) async {
    await bus.listNames();
    if (_closed) throw StateError('Closed');
    _listeners.add(
      bus.nameOwnerChanged.listen((event) {
        if (!_closed && event.name == service && event.oldOwner != null) lost();
      }),
    );
    final result = await _request('CreateSession', [], {
      'session_handle_token': DBusString(token),
    });
    var ready = false;
    final session = _session = DBusObjectPath(
      result['session_handle']!.asString(),
    );
    _listeners.add(
      DBusSignalStream(
        bus,
        sender: service,
        path: session,
        interface: 'org.freedesktop.portal.Session',
        name: 'Closed',
      ).listen((_) => lost()),
    );
    _listeners.add(
      DBusSignalStream(
        bus,
        sender: service,
        path: root,
        interface: shortcuts,
      ).listen((signal) {
        if (_closed ||
            !ready ||
            signal.values.isEmpty ||
            signal.values.first != session) {
          return;
        }
        if (signal.name == 'ShortcutsChanged') {
          lost();
          return;
        }
        if (signal.values.length < 2 ||
            signal.values[1] != const DBusString(id)) {
          return;
        }
        if (signal.name == 'Activated') edge(true);
        if (signal.name == 'Deactivated') edge(false);
      }),
    );
    final bound = await _request('BindShortcuts', [
      session,
      DBusArray(DBusSignature('(sa{sv})'), [
        DBusStruct([
          const DBusString(id),
          DBusDict.stringVariant({
            'description': const DBusString('OpenPak push to talk'),
            'preferred_trigger': DBusString(key),
          }),
        ]),
      ]),
      const DBusString(''),
    ]);
    final item = bound['shortcuts']!
        .asArray()
        .map((v) => v.asStruct())
        .singleWhere((s) => s.first == const DBusString(id));
    ready = true;
    final trigger = item[1]
        .asStringVariantDict()['trigger_description']
        ?.asString();
    return trigger == null || trigger.isEmpty ? 'system shortcut' : trigger;
  }

  @override
  Future<void> close() async {
    if (_closed) return;
    _closed = true;
    for (final sub in _listeners) {
      await sub.cancel();
    }
    final session = _session;
    try {
      if (session != null) {
        await bus
            .callMethod(
              destination: service,
              path: session,
              interface: 'org.freedesktop.portal.Session',
              name: 'Close',
            )
            .timeout(const Duration(seconds: 2));
      }
    } finally {
      await bus.close();
    }
  }
}
