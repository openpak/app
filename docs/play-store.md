# Google Play Store Readiness & Submission Guide

Checklist and reference for publishing **OpenPak Companion** (`org.openpak.companion`)
to the Google Play Store without affecting direct GitHub Releases APK upgrades.

Google Play uses a separate package from the direct Android APK and original internal test (org.openpak.openpak). Install it separately and sign in again. The direct APK keeps its existing update path. Provide the multi-client OpenPak Mobile configuration as COMPANION_GOOGLE_SERVICES_BASE64 for Android notifications.

The Play flavor requires Android 7.0 (API 24) for automatic protection. Its version code is one higher than the direct APK for the same commit. The direct APK retains Android 6.0 (API 23) support.

Mobile builds exclude Rewards. Check the Play bundle for an absent RewardsView chunk and test that old shop links return to Home. Review the financial features declaration and listing against the submitted build.

## 1. Local build & verification commands

Requires **Node 22**, **JDK 21**, and Android SDK **API 36** (`platforms;android-36`,
`build-tools;36.0.0`).

```sh
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk
export ANDROID_HOME="$HOME/Android/Sdk"

cd electron
npm ci

# Build Google Play App Bundle (.aab)
npm run android:play
# Output: electron/android/app/build/outputs/bundle/playRelease/app-play-release.aab

# Build GitHub Releases direct APK (.apk)
npm run android:direct
# Output: electron/android/app/build/outputs/apk/direct/release/app-direct-release.apk
```

### Verify Play merged manifest & bundle

```sh
# 1. Confirm package ID is org.openpak.companion, targetSdkVersion is 36, and REQUEST_INSTALL_PACKAGES is ABSENT
PLAY_MANIFEST="$(find electron/android/app/build/intermediates/merged_manifest/playRelease -name AndroidManifest.xml | head -n 1)"
grep -q 'package="org.openpak.companion"' "$PLAY_MANIFEST"
grep -q 'android:minSdkVersion="24"' "$PLAY_MANIFEST"
grep -q 'android:targetSdkVersion="36"' "$PLAY_MANIFEST"
! grep -q 'android.permission.REQUEST_INSTALL_PACKAGES' "$PLAY_MANIFEST"

# 2. Confirm bundle signature
jarsigner -verify electron/android/app/build/outputs/bundle/playRelease/app-play-release.aab | grep -q "jar verified."
```

In CI (`.github/workflows/release.yml`), every `vX.Y.Z` tag builds both flavors,
verifies the direct APK and Play AAB, publishes the mobile packages to GitHub
Releases, and uploads `openpak-community-<version>-android-play.aab` (plus
`.sha256`) as the **`release-play-aab`** workflow artifact for Play Console upload.

## 2. Play App Signing setup

Choose one of two signing strategies in Play Console (**Setup → App signing**):

1. **Keep the existing release key via PEPK (recommended if you want Play and
   direct APK builds to share one app signing certificate):**
   - In Play Console, choose **Export and upload a key from Java keystore** and
     use Google's `pepk.jar` tool against the existing `openpak/android-release`
     keystore (stored in OpenBao `openpak/android-release`).
   - Optionally generate a dedicated **upload key** (`openpak-play-upload.jks`)
     and store it in GitHub Actions secrets `ANDROID_PLAY_KEYSTORE_BASE64`,
     `ANDROID_PLAY_KEYSTORE_PASSWORD`, `ANDROID_PLAY_KEY_ALIAS`, and
     `ANDROID_PLAY_KEY_PASSWORD` (or locally in `electron/android/play-key.properties`).
     If those secrets are not set, Gradle signs `play` with the primary
     `key.properties` keystore.
2. **Let Google generate a new Play App Signing key:**
   - Simpler initial setup, and uses `key.properties` (or `play-key.properties`)
     as the upload key. Note that users switching between Play Store and direct
     GitHub APK builds would need to reinstall because the signing certificates
     differ.

## 3. Data Safety form mapping

Accurate answers for **Policy → App content → Data safety** based on actual app
code:

- **Does your app collect or share any of the required user data types?** **Yes**
  (collected by OpenPak's own servers; **not** shared with third parties, no ad
  SDKs, no analytics SDKs, no trackers).
- **Is all user data collected encrypted in transit?** **Yes** (HTTPS / WSS to
  `openpak.org`, `verse.openpak.org`, `status.openpak.org`, `splat.openpak.org`;
  `allowMixedContent: false`).
- **Do you provide a way for users to request that their data be deleted?** **Yes**:
  - In-app: **Preferences → Account & Profile → Delete account…** (`DELETE /api/v1/me`
    with password + optional 2FA confirmation, 30-day restore window).
  - Web URL: `https://openpak.org/privacy#delete`
- **Data types collected (all for App functionality & Account management only):**
  - **Personal info:** Email address, Display name / handle (User IDs), Country /
    Birthday (age-gate 16+ verification during registration).
  - **Messages:** In-app chat messages, direct messages, group messages, Support Ticket threads (user-initiated, not sold or used
    for advertising).
  - **Photos and videos:** Optional user-uploaded avatars, message/ticket image
    attachments, and optional live camera video in voice rooms (only when the
    user chooses to upload or enable camera).
  - **Audio:** Live voice chat audio in voice rooms / calls (streamed ephemerally
    via WebRTC; not recorded or stored).
  - **Files and docs:** Optional user-uploaded text/log attachments in support
    tickets or cloud-save management metadata.
  - **App activity:** User-generated posts, friend lists and game alerts.
- **Data shared with third parties:** **None.** (GIF search is proxied through
  OpenPak so third-party GIF providers do not receive the user's IP address.)

## 4. Permission justifications (Play flavor)

Check the final merged manifest. The Play variant excludes `REQUEST_INSTALL_PACKAGES`.
Device unlock protects parental settings.

| Permission | Runtime? | Justification for Play Console review |
| --- | --- | --- |
| `USE_BIOMETRIC` | Normal | System identity confirmation before changing parental controls. |
| `INTERNET` | Normal | Connects to OpenPak APIs, real-time chat WebSocket, and media servers. |
| `ACCESS_NETWORK_STATE` | Normal | Detects online/offline transitions and WebRTC voice connection state. |
| `RECORD_AUDIO` | Runtime (on voice join / mic test) | Enables opt-in voice chat rooms, friend voice calls, and the Settings microphone test. |
| `MODIFY_AUDIO_SETTINGS` | Normal | Routes WebRTC voice call audio between speakerphone, earpiece, and headset. |
| `CAMERA` (`required="false"`) | Runtime (on camera toggle) | Enables opt-in video during voice calls; app functions fully without a camera. |
| `POST_NOTIFICATIONS` | Runtime (on first notification) | Displays local notifications for incoming direct messages, calls, and `@mentions`. |
| `VIBRATE` | Normal (merged by `@capacitor/haptics`) | Tactile haptic feedback on mobile touch actions. |
| `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK` | Normal (merged by `@capacitor/local-notifications` / AndroidX) | Preserves scheduled local event reminders across device restarts. |

## 5. UGC compliance & legal links

- **Privacy Policy:** `https://openpak.org/privacy` — linked directly on the
  Sign-in / Create account screen and inside **Preferences → Account & Profile**
  and **Preferences → App updates**.
- **Terms of Use:** `https://openpak.org/terms` — linked alongside Privacy Policy
  on Sign-in / Create account and inside Preferences.
- **In-app Reporting & Blocking (required for User-Generated Content apps):**
  - **Direct messages & groups:** long-press incoming message → **Report message**;
    tap peer header or author → **Block**.
- **Moderation:** Automated screening plus staff moderation queue, warnings,
  and bans enforced server-side.

## 6. Reviewer test account & store-listing reminders

- **App Access (Play Console → App content → App access):** Provide a dedicated
  non-staff adult test account (email + password, without 2FA enabled) in Play
  Console's reviewer instructions so Google Play reviewers can sign in, browse
  titles, test messaging/reporting/blocking, and inspect Account settings.
  Note that reviewers should **not** delete the shared test account unless
  testing with a fresh account they register themselves.
- **Store listing & screenshots (trademark / IP safety):**
  - Use original OpenPak branding, chat, friends, calendar, saves, and settings
    screenshots.
  - **Do not** include third-party console trademarks, logos, or copyrighted game
    box art / screenshots in the Play Store listing title, short/full
    description, feature graphic, or phone/tablet screenshots.
  - Describe OpenPak neutrally as an open community companion app for account
    management, friends, chat, voice rooms, events, and cloud-save backups.
