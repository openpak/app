# OpenPak Community for desktop

This is a Flutter application for Linux, macOS and Windows. It talks to the
OpenPak API directly. The sign-in form supports authenticator and recovery
codes. The session token uses the platform credential store. If it cannot be
saved the current session stays in memory. Use Sign out to revoke the token.
Game site links open the system browser.

## Build

Use Flutter 3.47.7 from this directory. The preparation step copies the
allowlisted Dart sources, translations, fonts and Pakka image from the mobile
project. Run it again after changing the shared source. Generated copies are
ignored. The desktop dependency list is independent of the mobile plugins.

```sh
dart tool/prepare.dart
flutter pub get --enforce-lockfile
flutter analyze
flutter test
flutter build linux --release
```

For Windows or macOS replace linux with windows or macos on the respective
host. Keep the executable, data and libraries together. Linux needs GTK 3,
libsecret and Ayatana AppIndicator plus the standard Flutter desktop toolchain
and development headers. Add the bundle directory to PATH or set Exec in
org.openpak.community.desktop to the absolute path of openpak-community.
Install the launcher in ~/.local/share/applications and the parent project's
assets/icon.svg as ~/.local/share/icons/hicolor/scalable/apps/org.openpak.community.svg.

## Controls

Use the sidebar for channels, messages, game reports, tickets and sign-out.
Narrow windows show the channel picker under #. The tray menu can restore the
window, open Updates, Messages or Help, mark all read, silence the badge or
quit. Linux needs gdbus and a StatusNotifier watcher for background operation.
When a tray is available, closing hides the window. Without a tray, closing
exits. Linux notifications use notify-send and contain no message text.

The window can narrow to 380 × 420 logical pixels. Below 760 pixels wide,
use the # icon on the left to switch channels. Reopening the Linux launcher
brings the existing window forward.
