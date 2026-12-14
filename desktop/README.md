# OpenPak Community desktop preview

Build from this directory with CMake 3.22+, a C++17 compiler and Qt 6.6+
including Widgets, SVG and WebEngineWidgets. Install matching Qt runtime
libraries, WebEngine resources, platform plugins and the WebEngine helper.

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
ctest --test-dir build -C Release --output-on-failure
cmake --install build --config Release --prefix "$HOME/.local"
```

Launch openpak-community. It opens the signed-in OpenPak Community page.
A server running the matching pilot is required for channels. The standard
web sign-in handles authenticator and recovery codes. External HTTPS links
open in the default browser. The desktop preview never reads session secrets
into its native controls.

When a tray host exists, closing keeps the window available through the
OpenPak icon. Show OpenPak restores it, while Quit ends background activity.
The badge counts unread, unmuted channels. Do not disturb silences native
alerts. On Linux without a tray host, closing exits. The Linux build and
offscreen controls have local test coverage. Windows, macOS, real tray
hosts, installer packaging and update delivery still need verification.

To create a relocatable test archive run `cpack --config build/CPackConfig.cmake`
from this directory. The archive requires compatible system Qt libraries.
Run `openpak-community --test-tray` in a desktop session to register the tray
icon for a few seconds without visiting a website.
