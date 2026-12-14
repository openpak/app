# Deploy: app

## Toolchain

The check and release workflows use Flutter 3.47.2 stable and pin GitHub
Actions to commit hashes. The check workflow has read-only access and runs
analysis and tests. Release builds use Temurin 21, Android platform 36 and
build-tools 36.0.0. The release workflow has permission to publish APKs
when a version tag is pushed. For a manual build without publication,
select **dry_run**.

Set `ANDROID_HOME` to your SDK directory and point Flutter at JDK 21 with
`flutter config --jdk-dir "$JAVA_HOME"` after setting `JAVA_HOME` to that JDK.

## Running it

```sh
flutter pub get
flutter test
flutter run                     # against https://openpak.org
flutter run --dart-define=OPENPAK_BASE_URL=http://10.0.2.2:20010   # local stack
```

`10.0.2.2` is how the Android emulator reaches the host machine.

To put it on a phone:

```sh
flutter build apk --release --split-per-abi   # ~17 MB for arm64
adb install build/app/outputs/flutter-apk/app-arm64-v8a-release.apk
```

Release builds are signed with a stable keystore, so a new APK installs over
the previous one.

## The logo comes from the website

`assets/icon.svg` is a byte-for-byte copy of `website/web/static/icon.svg`, and
the Android launcher icons are rasterised from that same file. Nothing is
redrawn — a hand-made copy of a logo diverges the moment the real one changes,
and nothing notices. A test compares the two whenever the website repo is
checked out next door, and fails when they differ.

The sign-in header also uses the website’s two horizontal wordmarks.
After the logo changes upstream, refresh the bundled files and run
`flutter test test/logo_test.dart`.

```sh
cp ../../platforms/core/infra/website/web/static/press/openpak-{light,dark}.svg assets/
cp ../../platforms/core/infra/website/web/static/icon.svg assets/icon.svg
for d in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  rsvg-convert -w ${d##*:} -h ${d##*:} assets/icon.svg \
    -o android/app/src/main/res/mipmap-${d%%:*}/ic_launcher.png
done
```
