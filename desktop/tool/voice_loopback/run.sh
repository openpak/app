#!/usr/bin/env bash
# Run after preparing desktop dependencies. Keep the release bundle intact.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${TMPDIR:?Set TMPDIR to a short, writable scratch directory}"
: "${WAYLAND_DISPLAY:?Requires a Wayland display}"
for tool in bwrap unshare dbus-run-session ip pipewire wireplumber pipewire-pulse pactl paplay parec ffmpeg python3; do
  command -v "$tool" >/dev/null
done
VLAB=$(mktemp -d "$TMPDIR/voice.XXXXXXXX")
export VLAB
trap 'rm -rf -- "$VLAB"' EXIT
dart tool/prepare.dart
dir="$VLAB/testapp"
mkdir -p "$dir"/{.dart_tool,linux/flutter}
cp -r .metadata .flutter-plugins-dependencies pubspec.* lib assets l10n.yaml "$dir/"
cp .dart_tool/{package*.json,version} "$dir/.dart_tool"
cp -r linux/{CMakeLists.txt,runner} "$dir/linux"
cp linux/flutter/*{cmake,txt,cc,h} "$dir/linux/flutter"
case "${1:-audio}" in
  audio) cp tool/voice_loopback/{loop,fake_portal}.dart "$dir/lib" ;;
  video|screen)
    if [[ $1 == screen ]]; then export SHARE_PREVIEW=yes; fi
    export VIDEO_PYTHON="${VIDEO_PYTHON:-$(command -v python3)}"
    "$VIDEO_PYTHON" -c 'import aiortc'
    cp tool/voice_loopback/video.dart "$dir/lib/loop.dart"
    cp tool/voice_loopback/feed.py "$VLAB/"
    ;;
  *) exit 2 ;;
esac
cp tool/voice_loopback/{measure.py,audio.sh} "$VLAB/"
(cd "$dir"; flutter build linux --release --no-pub --target=lib/loop.dart)

# The client can only see the lab's synthetic source and null output.
sed -e "s|<listen>.*</listen>|<listen>unix:path=$VLAB/bus</listen>|" \
    -e '/<standard_session_servicedirs/d' /usr/share/dbus-1/session.conf > "$VLAB/dbus.conf"
bwrap --ro-bind / / --dev /dev --proc /proc --unshare-net --unshare-pid --die-with-parent \
  --bind "$VLAB" "$VLAB" --setenv XDG_RUNTIME_DIR "$VLAB" --setenv HOME "$VLAB" \
  --setenv TMPDIR "$VLAB" --setenv XDG_DATA_HOME "$VLAB/data" --setenv XDG_CONFIG_HOME "$VLAB/config" \
  --setenv GIO_USE_VFS local --setenv NO_AT_BRIDGE 1 --setenv VOICE_LOOPBACK isolated \
  --setenv WAYLAND_DISPLAY "${XDG_RUNTIME_DIR}/$WAYLAND_DISPLAY" --setenv GDK_BACKEND wayland \
  --setenv LIBGL_ALWAYS_SOFTWARE 1 --setenv PULSE_SERVER "unix:$VLAB/pulse/native" \
  --setenv PIPEWIRE_RUNTIME_DIR "$VLAB" --unsetenv DBUS_SESSION_BUS_ADDRESS --unsetenv DISPLAY \
  -- unshare --user --map-root-user --net bash -c 'ip link set lo up;exec "$@"' lab \
  dbus-run-session --config-file="$VLAB/dbus.conf" -- bash "$VLAB/audio.sh" || {
    if test -f "$VLAB/app.log"; then tail -30 "$VLAB/app.log"; fi
    exit 1
  }
