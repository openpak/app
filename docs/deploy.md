# Deploy: app

## Toolchain

OpenPak Community ships desktop (Electron), web (Vite SPA), Android (Capacitor),
and iOS (Capacitor) from [`electron/`](../electron/README.md).

- **Node.js:** 22 (`npm ci`, `npm run check`, `npm test`)
- **Android:** JDK 21 (Temurin 21), Android SDK platform **36** (Android 16),
  `build-tools;36.0.0`, Gradle 8.11.1, AGP 8.9.1
- **iOS:** Xcode on macOS (`ios.yml` produces an unsigned arm64 `.ipa`)
- **Legacy Flutter client (`lib/`):** Flutter 3.47.2 stable (`check.yml` still
  verifies Flutter analysis/tests)

Set `ANDROID_HOME` to your Android SDK directory and `JAVA_HOME` to JDK 21.

## Android flavors: `direct` vs `play`

`electron/android/app/build.gradle` splits Android into two flavors under
`flavorDimensions "distribution"` while keeping the same package ID
(`org.openpak.openpak`):

| Flavor | Output | Purpose | Self-updater & `REQUEST_INSTALL_PACKAGES` |
| --- | --- | --- | --- |
| `direct` | `app-direct-release.apk` | GitHub Releases sideload distribution | Included (`src/direct/AndroidManifest.xml` + `AppUpdaterPlugin.java`) |
| `play` | `app-play-release.aab` | Google Play Console upload | **Excluded** (no `REQUEST_INSTALL_PACKAGES`, no `AppUpdaterPlugin`; UI shows Play Store link) |

### Local Android builds

```sh
cd electron
npm ci

# Direct APK (GitHub Releases flavor)
npm run android:direct
# Output: android/app/build/outputs/apk/direct/release/app-direct-release.apk

# Google Play AAB (Play Store flavor)
npm run android:play
# Output: android/app/build/outputs/bundle/playRelease/app-play-release.aab
```

### Signing

- **Direct release signing:** place `android/key.properties` (`storeFile`,
  `storePassword`, `keyAlias`, `keyPassword`) referencing your release keystore
  in `android/app/`.
- **Optional separate Play upload key:** place `android/play-key.properties` (or
  set `ANDROID_PLAY_KEYSTORE_*` secrets in GitHub Actions) to sign the `play`
  flavor with a dedicated Google Play App Signing upload key. If omitted, the
  `play` flavor falls back to `android/key.properties`.
- Without keystore files locally, Gradle falls back to debug signing so you can
  verify compilation and merged manifests offline. CI refuses unsigned/debug
  builds on real `vX.Y.Z` tag releases (`DRY_RUN != 'true'`).

## Release workflow (`.github/workflows/release.yml`)

Tagging `vX.Y.Z` builds and verifies every target:

- **Desktop:** Linux/Windows/macOS x64 + ARM64 installers & archives
- **Web:** `openpak-community-<version>-web.tar.gz`
- **Android (`direct`):** signed `openpak-community-<version>-android.apk` +
  ABI upgrade aliases (`app-arm64-v8a-release.apk`, `app-armeabi-v7a-release.apk`,
  `app-x86_64-release.apk`), verified with `apksigner` and `aapt2` (`targetSdkVersion:'36'`)
- **Android (`play`):** signed `openpak-community-<version>-android-play.aab` +
  `.sha256`, verified with `jarsigner` and merged-manifest checks confirming
  `org.openpak.openpak`, `targetSdkVersion` 36, and **no**
  `REQUEST_INSTALL_PACKAGES`
- **iOS:** unsigned arm64 `openpak-community-<version>-ios-unsigned.ipa`

**Artifact placement:** The 21 end-user downloadable files (desktop packages,
web bundle, direct Android APKs, unsigned iOS `.ipa`, and `SHA256SUMS.txt`) are
published on the GitHub Release. The signed Google Play bundle
(`openpak-community-<version>-android-play.aab`) is uploaded as the
`release-play-aab` GitHub Actions workflow artifact for Play Console upload so
end users browsing GitHub Releases do not accidentally download an `.aab` they
cannot sideload.

For full Google Play submission instructions, Data Safety answers, permission
justifications, and Play App Signing setup, see [play-store.md](play-store.md).

## The logo comes from the website

`assets/icon.svg` is a byte-for-byte copy of `website/web/static/icon.svg`, and
the Android launcher icons are rasterised from that same file. A Flutter test
(`flutter test test/logo_test.dart`) compares the two whenever the website repo
is checked out next door.

## iOS and TestFlight

The `ios.yml` workflow compiles an unsigned Capacitor iOS archive on macOS. For
TestFlight / App Store distribution, open `electron/ios/App/App.xcworkspace` in
Xcode, select your Apple Developer team, configure signing, and archive.
