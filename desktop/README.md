# OpenPak Community desktop preview

On Linux and macOS, build from this directory with CMake 3.22+, a C++17 compiler and Qt 6.6+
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

The desktop window has no native toolbar. Right-click the tray icon for
Pakka Updates, Messages, Help and notification controls.

When a tray host exists, closing keeps the window available through the
OpenPak icon. Show OpenPak restores it, while Quit ends background activity.
The badge counts unread, unmuted channels. Do not disturb silences native
alerts. On Linux without a tray host, closing exits. The Linux build and
offscreen controls have local test coverage. Linux tray registration was verified. Windows, macOS, other tray
hosts, installer packaging and update delivery still need verification.

To create a relocatable test archive run `cpack --config build/CPackConfig.cmake`
from this directory. The archive requires compatible system Qt libraries.
Run `openpak-community --test-tray` in a desktop session to register the tray
icon for a few seconds without visiting a website.

If a Linux build exits at startup with a Qt copy relocation error, replace
it with a current archive. The Linux client uses position-independent code
so it can load Qt builds that require indirect access to exported data.

## CI packages

Community builds produces separate archives for Linux x64 and ARM64 using
Debian 13 with Qt 6.8, a universal macOS bundle with Qt WebEngine, and native
Windows x64 and ARM64 builds. Extract the entire archive. The Linux packages
depend on system Qt. The macOS package is an unsigned development preview.

Windows uses WinForms and WebView2 with the same account page and tray controls.
Install the Evergreen WebView2 Runtime. For local builds use the .NET 10 SDK
and run the following from the desktop directory, replacing win-arm64 with
win-x64 for Intel or AMD machines.

```sh
dotnet restore windows --locked-mode
dotnet publish windows -c Release -r win-arm64 --self-contained true --no-restore -o package
```

Launch OpenPak.Community.exe from the package directory. Pass --test-state to
check the badge and allowed origin without connecting to the website.
The web profile and notification preferences are stored under the current
user's local application data. Windows packages carry their own .NET runtime.
