import 'package:dbus/dbus.dart';
import 'package:community/talk_shortcut.dart';

class FakePortal extends DBusObject {
  FakePortal() : super(PortalShortcut.root);
  final session = DBusObjectPath(
    '/org/freedesktop/portal/desktop/session/test',
  );
  String? preferred;
  @override
  Future<DBusMethodResponse> handleMethodCall(DBusMethodCall m) async {
    final handle = m.values.last
        .asStringVariantDict()['handle_token']!
        .asString();
    final sender = m.sender!.substring(1).replaceAll('.', '_');
    final path = DBusObjectPath(
      '${PortalShortcut.root.value}/request/$sender/$handle',
    );
    final create = m.name == 'CreateSession';
    if (!create) {
      preferred = m.values[1]
          .asArray()
          .single
          .asStruct()[1]
          .asStringVariantDict()['preferred_trigger']!
          .asString();
    }
    await client!.emitSignal(
      path: path,
      interface: 'org.freedesktop.portal.Request',
      name: 'Response',
      values: [
        const DBusUint32(0),
        DBusDict.stringVariant(
          create
              ? {'session_handle': DBusString(session.value)}
              : {
                  'shortcuts': DBusArray(DBusSignature('(sa{sv})'), [
                    DBusStruct([
                      const DBusString(PortalShortcut.id),
                      DBusDict.stringVariant({
                        'trigger_description': const DBusString('F9'),
                      }),
                    ]),
                  ]),
                },
        ),
      ],
    );
    return DBusMethodSuccessResponse([path]);
  }

  Future<void> edge(String name, {bool unrelated = false}) =>
      emitSignal(PortalShortcut.shortcuts, name, [
        unrelated ? DBusObjectPath('/wrong') : session,
        const DBusString(PortalShortcut.id),
        const DBusUint64(1),
        DBusDict.stringVariant({}),
      ]);
}

class Session extends DBusObject {
  Session(super.path);
  bool closed = false;
  @override
  Future<DBusMethodResponse> handleMethodCall(DBusMethodCall m) async {
    closed = m.name == 'Close';
    return DBusMethodSuccessResponse([]);
  }
}
