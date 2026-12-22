# OpenPak Companion

**Short description** — Keep friends, game invitations, cloud saves and family settings together.

**Listing** — See who’s online, browse supported games and manage your
OpenPak profile. Message friends, check invitations and keep track of your
cloud saves. Manage parental controls and check when your console last synced.

**Review access** — Use a dedicated test account. Check messaging, reporting,
blocking, profile privacy, account deletion, device verification and permission
denial. Review [data disclosures](docs/play-store.md) against the shipping
build, including account data, voice and video, optional media, notifications
and connected storage providers.

## Submission checklist

- Confirm the registered identifier `org.openpak.openpak`, rights to the name and artwork,
  support contact, [privacy policy](https://openpak.org/privacy), account
  deletion, age rating, encryption declaration and data safety answers.
  Capture current phone and tablet screenshots using synthetic data.
- GitHub Actions builds Android with SDK 36. On main it signs the direct APK
  and Play AAB separately. The direct code is twice the commit Unix timestamp
  offset from 1700000000. Play adds one. Check against the latest console code.
  Verify the upload certificate in Play Console before uploading the AAB to
  the internal test track. Test installation over an older build on device.
- Android signing uses ANDROID_KEYSTORE_BASE64 and ANDROID_KEYSTORE_PASSWORD
  plus ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD when needed. The equivalent
  ANDROID_PLAY_ settings select the Play upload key. Keep signing keys backed up.
- In the GitHub environment `apple-distribution`, set APPLE_TEAM_ID as a
  variable and APPLE_DISTRIBUTION_P12_BASE64, APPLE_DISTRIBUTION_PASSWORD
  and APPLE_PROFILE_BASE64 as secrets. Use an App Store distribution profile
  for this identifier. Run **App Store Connect** on main with upload disabled
  to build the signed archive using Xcode 26 or newer. Review the privacy
  manifest, build number, usage descriptions and App Store Connect metadata.
- For TestFlight add ASC_KEY_ID and ASC_ISSUER_ID as variables and
  ASC_PRIVATE_KEY_BASE64 as a secret. Enable upload on a new workflow run.
  Verify processing, complete export compliance and assign testers in
  App Store Connect. Testers can enable automatic updates in TestFlight.
  Store submission and production rollout remain manual.
