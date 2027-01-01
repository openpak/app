# Companion App

OpenPak's companion app follows the website’s light and dark themes. The bottom
bar highlights the active tab with a rounded jade background. The sign-in
header uses the website’s matching light or dark wordmark.

| | |
| --- | --- |
| Package targets | Android, iOS |
| Kind | React + TypeScript frontend packaged with Capacitor (Android/iOS) |
| Download | [Releases](https://github.com/openpak/app/releases) (signed Android APKs, unsigned iOS `.ipa`, `vX.Y.Z` tags) |
| Licence | AGPL-3.0-only, see [LICENSE](LICENSE) |

## Electron & Web Community application

The standalone desktop and shared web Community application lives in [electron/](electron/README.md) (React, TypeScript, Vite, and Electron with Chromium). It connects directly to OpenPak's HTTP and WebSocket APIs with OpenPak sign-in and 2FA, unified frameless desktop chrome, system tray, native notifications, real-time messaging and private groups, native OpenVerse communities, Find players room matching, Calendar, Game reports, Network status, Voice & video calls, Parental Controls, and a link to OpenPak Staff. The Flutter mobile app (`lib/`) and the separate OpenPak Community client have independent release processes.

## Production mobile builds

The Companion mobile workflow on main produces a signed direct APK for `org.openpak.openpak` and
a signed Play AAB for `org.openpak.companion`. The direct build sets
`VITE_MAIN_UPDATES=true`. At launch, on resume after 15 minutes and hourly,
it checks https://staff.openpak.org/api/v1/mobile/app for a higher build.
Automatic downloads are optional. A verified download presents an install
action and can send a local notification. Android requires confirmation.
The Play build delegates updates to Google Play. Older GitHub test builds
may need removal before installing a signed build. Back up drafts first.
Legacy release-only installations need a one-time manual upgrade to opt in.

Use [store preparation](STORE.md) for signing and TestFlight. The GitHub
Actions secret MOBILE_UPLOAD_TOKEN authorizes Companion uploads only.
Rollback by reverting the affected change in a newer main commit.

## Companion navigation

Android and iOS always use Companion. The five tabs are Home, Friends, Titles,
Saves and Account. Home opens live Lobbies alongside Invitations and Events.
Titles and Recently played fit the entire catalogue image in a fixed square beside the game name.
Saves uses the same row layout on mobile, with platform, source, latest backup date, count, size and conflict warnings. Tap a row to open backup history.
Each title opens its own Lobbies and Achievements. Account → Achievements
lists recorded progress from authenticated GET /api/v1/me/achievements.
On mobile, the same view shows PS3 trophy summaries from GET /api/v1/me/trophies.
Matching PS3 games keep their detailed unlock list without adding synced totals again.
The phone Friends filter uses a compact select.
Account → Private details hides email and friend codes until revealed and
conceals them after 30 seconds or on loss of focus. Mobile Companion excludes Rewards, including
points, missions, shop items and equipped themes. Use the website or Switch for Rewards.

Invitations appear on Home and under Friends. Messages
and Mentions stay in the header. Mobile builds set
`VITE_COMPANION_ONLY=true` and also check the native platform at runtime.
A saved Community preference cannot reopen the sidebar. Public channel links
route to updates, rules, support, guides or Home. All localized help links open
guides. Game links open title details.

On desktop and web, accounts without a saved layout open Companion by default.
The Community button restores the regular sidebar. The choice,
friends filter and console filter belong to the signed-in account on this device.
The profile preview shows a limited set of fields. It omits activity, contact
details, friend codes and session information.

Build the desktop or web client with `VITE_COMPANION_DEFAULT=false` to start in Community
for accounts without a saved choice. `VITE_COMPANION_ENABLED=false` disables the
Companion layout, including saved selections. `VITE_COMPANION_DISCORD=false` removes its
external Discord shortcuts independently. Existing Community routes remain
available. These switches preserve public room permissions.

### Staff access

Staff members open https://staff.openpak.org/ from Companion → Account
or Community navigation. Staff requires its own sign-in and two-factor
verification. Links carry only a fixed section name. The shared client
omits the embedded desk and stops polling staff queues by default.
Players still use Support Tickets in the app.

For rollback, set `VITE_LEGACY_STAFF=true` when building the shared client.
This restores the embedded controls described below. Existing installations
retain their original behavior. Server permission checks still apply.

In parental controls, Android and iOS require a configured device lock. Desktop
and web use the account password. Recheck identity before viewing or changing
a PIN. Leaving the tab locks the panel. Web and desktop lock on backgrounding.
Mobile hides the panel and locks it after 60 seconds in the background. Android
protects the window during use and iOS covers the app switcher. Changes to
weekday and daily settings are requests. The last reported sync time does not
confirm enforcement. See [alpha privacy limits](https://docs.openpak.org/players/privacy/).

Run `npm run check`, `npm run test:ui` and `npm run test:browser` in `electron/`.
Before a release, exercise device authentication, cancellation, missing screen
locks, background expiry and console sync on Android and iOS with test accounts.

Set `COMPANION_SCREENSHOT_DIR` to an output directory when running `npm run test:browser` to save the five mobile tabs as PNGs. The screenshots use demo data at 390 × 844. Leave `COMMUNITY_STAGING_URL` unset for an offline run.

## OpenPak Community

Mobile Companion's shared Messages screen uses the authenticated
`/api/v1/me/community/dms` API for eligible one-to-one friends. It reads
and sends in the same Community threads as Switch Chat. Deploy the website
and matching Community service before distributing this build. Older
conversations and groups remain available through **Groups and older chats**.
When a full history page no longer overlaps the previous fetch, the inbox
starts a new window at the latest 30 messages. **Earlier messages** reads
from the oldest visible ID. Late pages from the previous window are ignored.
Live DM events during a request trigger one follow-up refresh. While reading
older messages, choose **New messages** or scroll to the bottom to mark
new replies as read. Background refreshes do not mark messages as read.
In-flight and failed sends stay in memory per friend until delivery, discard
or session change. Returning to the conversation observes the outstanding
request without resending. Retrying unchanged text reuses the nonce for
server deduplication while the server still remembers it. Check history
first. Editing the message starts a new send. Unsent edits are not saved.
A failed send never falls back to the older service. The text composer
supports up to 2,000 UTF-16 code units. Attachments appear as a label.

**Open full Community app** opens the [Community inbox](https://community.openpak.org/channels/@me)
in the installed app or browser. No session data travels in the link.
The mobile live connection requests `?community_alerts=1`. A generic
`community-dm` event refreshes the inbox and may show a dismissible banner.
Tapping the banner or an approved `community_dm` push opens Companion
Messages. A notification cannot choose the account, peer or destination URL.

## Live game activity

Friends and the desktop member list show **Connected** for a visible game
session and **In lobby** when the API confirms public membership for that
player and title. The optional `game_activity` field carries `connected` or
`lobby`. A lobby can be waiting for players. Older servers provide no
membership evidence, so the app never infers it from a title alone.

## What it does

- Home shows the account, online friends, pending invitations, recent play,
  save usage and catalog. Returning to a tab refreshes it. Offline copies on
  Home are read-only and available for up to seven days.
- Open `openpak://profile`, `openpak://invitations` or `openpak://titles/29`
  to visit your account, inbox or a catalog entry. Links never perform actions.
- Scan a QR image containing a Wii or DS linking code under Account. Review
  the code before linking. Manual entry remains available.

- Sign in with an OpenPak account (and its two-factor code, when it has one),
  or create one; the bearer is kept in the platform keystore. A forgotten
  password is reset by mail.
- Friends, with presence: who is online and what they are playing. Offline
  friends stay in the list rather than disappearing. Requests are accepted or
  declined; blocked accounts are listed with Unblock.
- Invitations waiting for you, and decline. Reading the inbox consumes nothing,
  so opening the app never takes an invitation away from your console.
- Titles: the latest news, what has a server, who is online per console
  network, and a request for the next game.
- Saves: usage, each game's Switch/Harbor Save Data Cloud versions to restore,
  download or delete, and your own storage. The server can offer Google Drive,
  OneDrive, Dropbox, pCloud, Nextcloud, S3 and WebDAV. If Nextcloud approval
  is pending, tap Continue to check again without restarting setup.
- Chat with friends: tap one to open the thread (in-app polling, with optional push on configured builds — see [notes](docs/notes.md)).
- Account: details, avatar (a built-in or your own photo), password, email
  (confirmation and change), two-factor, linked consoles (link a Wii or DS,
  unlink any), signed-in devices, and deleting the account.
- Crash reports: an unhandled error is saved on the phone (the last five) and
  offered on the spot or at the next launch; nothing is sent to
  `POST /api/v1/crash-reports` until the person says Send (or chose "Always
  send", changeable on the account page). `appVersion` in
  `lib/crash_reports.dart` must follow pubspec's version; a test checks it.

## Install

1. Download the APK for your phone from
   [Releases](https://github.com/openpak/app/releases): `arm64-v8a` for most
   phones, `armeabi-v7a` for older 32-bit ARM phones, `x86_64` for emulators.
2. Install it on the phone, or with `adb install app-arm64-v8a-release.apk`.
   The APKs are signed with the OpenPak release key, so each version installs
   over the last.

The app checks for a newer release once when it starts and offers to install it
(Android: downloads the APK, verifies its SHA-256 and opens the system installer;
you must allow "install unknown apps" for OpenPak). To try it from a current
build: `flutter run --dart-define=UPDATE_CURRENT_VERSION=0.1.0`.

Unsigned arm64 iOS `.ipa` builds (`openpak-community-<version>-ios-unsigned.ipa`) are attached to [Releases](https://github.com/openpak/app/releases) alongside Android APKs; see [notes](docs/notes.md).

## Build

```sh
cd electron
npm ci
npm run check
npm test
npm run android:direct   # Direct GitHub Releases APK (API 36)
npm run android:play     # Google Play Store App Bundle (.aab, API 36)
```

See [deploy](docs/deploy.md) and the [Google Play Store guide](docs/play-store.md).

## Docs

- [Website feature audit and device checks](docs/parity.md)

- [Protocol](docs/protocol.md)
- [Evidence](docs/evidence.md)
- [Deploy](docs/deploy.md)
- [Notes](docs/notes.md)
- [Docs index](docs/README.md)

## Local testing and contributing

Run the clean-checkout check without owner credentials or production access:

```sh
flutter pub get && flutter analyze && flutter test
```

Point local runs at a local website instance with `--dart-define=OPENPAK_BASE_URL=http://127.0.0.1:20010`.

- **Quickstart & starter tasks:** [Repository quickstarts](https://docs.openpak.org/contributors/quickstarts/) · [Contributor backlog](https://docs.openpak.org/contributors/backlog/) · [Ports](https://docs.openpak.org/contributors/ports/)
- **Owner & triage:** `clients` team · [Issues](https://github.com/openpak/app/issues) · [CONTRIBUTING.md](https://github.com/openpak/.github/blob/main/CONTRIBUTING.md) · [SECURITY.md](https://github.com/openpak/.github/blob/main/SECURITY.md)

## Licence

See [LICENSE](LICENSE). AGPL-3.0-only.

## Rewards cooldown

After a rate-limited claim, the app keeps the current screen and waits for the server’s cooldown before enabling actions again. It never resubmits the claim automatically.

## Community preview

Friends → forum icon opens Updates, support, OpenVerse game communities
and the other game sites. Enrolled test accounts can select channels, start
two-hour rooms, reply, react, report, mute and mark read. Role assignments
control private channels. This preview uses English controls and refreshes
while the page is open. An unavailable pilot does not disable friend chat.

The [desktop preview](desktop/README.md) uses native Flutter widgets and the same API as mobile. It has no embedded browser.

During policy tests, Community shows private notices and a separate appeal
action. In legacy builds, assigned channel staff can open the report queue, review appeals
and remove posts. These controls do not change game or account access.

In pilot builds, Community → Did online play work? searches live and beta
games by name, console or device. Choose the exact setup and record the
online result. Voting again replaces your previous answer for that setup.
The website aggregates the same reports across devices.

## Mobile artifacts

The Companion mobile workflow delivers the signed APK from main to direct
Android installations. The current [Companion APK](https://staff.openpak.org/api/v1/mobile/app/apk)
uses the same application ID and release certificate as the signed distribution.
Install the Play AAB through Play Console only. Sign the unsigned arm64 IPA
before installation. Version tags publish the mobile packages and checksum
list on GitHub Releases. Desktop downloads remain on earlier releases.

Channel tools include follows, history search, pagination and, in legacy builds, staff controls
for slow mode, categories, per-role or member permissions and audit history.

The desktop Calendar shows official cups and rotations on configured servers. Updates carries announcements. Shared Flutter controls use teal headers and underlined tabs across Community, with search below the tabs on narrow screens.
Reminders follow the account while Community is open. Find players opens
the matching channel. Plan a room prepares a draft for the active event.
An unconfirmed send keeps its retry ID until edited or access is lost.

Staff-approved Community announcements appear under Updates with
their publication key and revision. Only the server supplies these cards.

Apple jobs default to an Intel Mac host. For a manual run, select
**Use an Apple Silicon host** to switch both Apple jobs to the other
runner pool. Either host must produce both macOS slices and the ARM64
iPhone binary. The workflow checks the binaries before upload.

DMs → New message searches friends even before the first conversation.
Community messages support one file up to 1 MiB (PNG, JPEG, TXT or LOG).
Pakka moderates in the background. Channel settings hold the role controls.

Game reports shows one tile per game for the selected setup. Choose a console
and the actual device used, including backward-compatible hardware. The
cover and title open the game’s OpenVerse feed when available. Use the
thumb icons to replace your vote without opening the game. Friends shows profile images or initials and
a separate availability indicator.

On desktop, Games shows only the OpenVerse titles you select with +. Choose a title to open its signed-in feed. The public composer
requires an explicit action and observes account restrictions and the
280-character limit. Check the game and console, mark spoilers and preview the message before publishing. Closing a nonempty draft prompts before discarding it. Calendar opens a daily schedule and individual details.

Tap a player avatar to check their card. Eligible players see a handle and can request friendship. Confirmed friends can start a DM. When both qualify for Community, the card includes
up to five recent games and playtime. No real names appear on the card.

Channel search includes archived Updates and Rules. Network status uses
the public status dashboard and refreshes once per minute while active.

### Community conversations

Use Share to send a reference and optional note to another writable channel. Previews require access to the original post. New messages appear at the bottom. Scroll up to load earlier history. Public Community groups and player limits are in Lobbies. The message composer has no room-size menu.

Choose Game servers in Lobbies to search supported public matchmaking rooms. Only games with visible occupied rooms appear. The bar shows occupied slots. Public rooms expand to show players. Restricted rooms show counts only. The game server list refreshes every five seconds while open. Very brief rooms can disappear between checks. Only the viewer and visible friends have identifiable slots. Community groups are listed separately. Host lobby searches all catalogue games by console and title. The server must grant group_write for that platform. Expand a group for the host, player handles when available, local closing time and join or leave controls. OpenVerse shows verified handles and withholds unresolved posts.

On desktop, the sidebar avatar opens the presence dropdown and the gear opens searchable preferences. Online switches to Away after five idle minutes in the app. Manual Away, Do not disturb and Invisible persist. Toggle the shortcut section beside the logo to hide or show Rules, Status and the other shortcuts for this account.

Public channels with a server-provided OpenVerse destination use the native post and reply composer. Earlier messages opens the existing read-only chat archive. Rules and Updates are read-only. The legacy Welcome channel is hidden from navigation. Desktop groups #help, #ayuda and #ajuda under Troubleshooting. Staff, voice and direct messages remain separate. The game directory shows available seats, verified friend handles and, during single-account tests, anonymous private occupancy when enabled by the operator.

Support tickets share the same history and status as the website. Pakka can answer a straightforward question with a video guide or a short explanation and close the request. Select **Reply and reopen** to continue with the support team in the same thread.

In legacy builds, staff tickets render Markdown without loading inline remote images. The reply composer distinguishes player replies from staff notes. Alerts lists failing checks and reports. Logs refreshes a role-filtered activity feed every minute. Desktop game and platform shortcuts are opt-in per account and device.

Use the bell to mute the current channel, its category or Community app alerts for this account. The three settings are independent. These controls affect unread badges and Community reminders. Voice microphone controls and device push permissions stay separate. Voice rooms lists occupied public rooms, your current supported game and private code entry. Choosing + and confirming starts a public room. Existing code rooms are private by default.

### React to a private message

Open **Message actions** on a DM and choose **React**. In private groups the quick choices appear directly in the menu. Use **More emoji** to search. You can also tap the plus beside existing reactions to open the picker. On the website, choose a quick reaction or paste a single emoji and choose **Add reaction**.

Each message can have up to 20 distinct emoji. At that limit you can still join an existing reaction. The count shows how many people chose it. Select your highlighted reaction again to remove just that one. On the website use **Remove** beside your emoji. Older DM clients may show only one reaction per person and replace all your choices if you react from them.

### Insert emoji

Select the smiley beside a new DM, group message, channel message or OpenVerse draft. Browse categories, search by English name or paste an emoji into search. For skin tone variants, try `thumbs up medium`. Select a result to replace the current selection or insert it at the cursor. You can review your message before sending.

On a keyboard, Ctrl+Shift+E (Command+Shift+E on Mac) opens the picker. You can also type `:joy` or `:gamepad` at the start of a message or after a space. Use ↑ and ↓ to choose a suggestion, Enter or Tab to insert it and Escape to dismiss suggestions.

The native picker searches offline. **Recent** keeps up to 24 choices in memory for the current session. Newer emoji may need updated system fonts. Some emoji use several characters, so a choice that exceeds the message limit leaves your draft unchanged. DM and private group reactions use this catalog too.

The catalog is generated from [Unicode Emoji 17.0](https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt) and includes the [Unicode License V3](https://unicode.org/license.txt). Run `python3 tool/generate_emoji.py path/to/emoji-test.txt path/to/license.txt` from the app root with the pinned files. Review any data or license changes before updating the hashes and catalog tests. Desktop preparation copies the generated source.

### Format a Community message

In the native app, select text in a DM, group, channel message or OpenVerse draft and open the selection menu. Look under **More** if space is tight. The formatting marks count towards the message limit.

On a keyboard, select text and hold Ctrl (Command on Mac). Press **B** for bold, **I** for italic, **U** for underline, **E** for code, **Shift+X** for strikethrough or **Shift+S** for a spoiler. You can also type `**bold**`, `*italic*`, `__underline__`, `~~strike~~` or `||spoiler||`. Begin a line with `> ` for a quote, `- ` for a bullet or `# ` for a heading.

Select **[spoiler]** to reveal one passage and **[hide]** to cover it again. Inline spoilers are a display preference. The original text remains available when copying or editing a message, and other clients may show it in full. Use the OpenVerse spoiler switch to cover an entire post and its media.

Select a web link to check its destination before opening it. Inline images from external sites are never loaded by the message renderer. OpenVerse omits automatic link cards for messages containing inline spoiler markers or backticks.

### Community mentions

Type `@` at the start of a message or after a space to see handle suggestions. Keep typing to filter. Tap a handle or use ↑ and ↓, then Enter or Tab to insert it. Escape dismisses the suggestions. Check your message before sending.

In DMs and private groups the picker looks up current participants. In OpenVerse it suggests authors from the posts or replies on the page you opened. If a handle is missing, you can still type it in full.

In a new Community post or reply, type a space followed by `@handle`. Use the player’s OpenPak handle. The first five distinct handles are checked. Mentioning someone gives them no extra access.

Choose **Mentions** in the desktop sidebar or the **@** icon at the top of Community on mobile. Select **Unread** to filter. Open an entry to see the tagged post or reply first in the thread. Spoiler previews stay hidden. The single check marks one item read and the double check marks the displayed page. Read state follows your account.

The inbox covers up to 30 days of new Community posts, replies, DMs and private group messages sent through the website service. Posts made directly on the OpenVerse website and console messages are outside this inbox. Delivery is best effort. If access changes, some pages may have fewer than ten entries. Choose **Older** to continue.

In a private conversation, type a member’s `@handle`. Only current participants can receive a mention. Open it to see the tagged message and earlier context. Choose **Latest messages** to return to the newest messages. Marking a mention read does not mark newer messages read. Editing out the handle, deleting the message or losing access hides the preview on refresh.

### OpenVerse clips

Use Add video in a post or reply, write a caption and preview before posting. Select Play video to watch. The pilot accepts one MP4 up to 16 MiB and 60 seconds with H.264 up to 1080p and optional AAC. Clips are public. Linux builds require libmpv-dev and playback requires the system libmpv shared library.

The same picker accepts animated GIFs, JPEGs and PNGs up to 8 MiB. A preview card for the first eligible HTTP or HTTPS link displays the domain and a label derived from its path. No external page is fetched until you open it.

### Search private messages

In the native app, open **DMs** and select **Search all messages** at the right of **Find a conversation**. Enter part of a message or filename and press Enter or the search icon. Choose **Files** or **Pinned** with or without a search term. The app checks friend DMs and joined groups. It skips deleted messages and masks spoiler text. Select a match to open it in context. Choose **Latest messages** to return to the newest messages.

Search downloads up to 12 history pages per batch. A plus beside the count means more history is available. Choose **Search more messages** to continue. The app checks the text on your device without sending your search term or marking results read. Results clear after two minutes without another batch, when the app is hidden, or when a private conversation update arrives. If a conversation is unavailable, retry the search.

### OpenVerse drafts

Close a new post or reply and choose **Save draft**. Open **OpenVerse drafts** from any native feed to resume or delete a draft. The app checks posting access again and keeps replies attached to their original thread. Saving a revision replaces that draft. Publishing or choosing **Discard** removes it. Shared links, spoiler choices and attachments stay with the draft. Keep the original video available and unchanged until you post.

Drafts stay in memory for the current session on this device. You can keep up to 32 OpenVerse drafts with 32 MiB of attachments in total. Sign-out, session replacement or quitting clears them. If you reach a limit, delete another draft or remove the attachment.

### OpenVerse sharing and search

Choose **Share post** on an OpenVerse post or reply. Use **Copy link** or find a public channel or game. After a posting access check, the composer opens with a link. Add a note above it, review the destination and select **Post to OpenVerse** to publish. The link identifies the original community and discussion. The source text and attachments are not copied. The native app loads a preview using your own access and hides spoiler text. Tap the card to open the original discussion. If access changes or the source disappears, refresh to update the preview.

In OpenVerse, choose **Search posts** or press Ctrl+F (Command+F on Mac) while the feed has focus. Type a handle or part of a post. Searches stay on your device and skip hidden spoiler text. The counter shows matches on the current page. Move between them with the arrows, Enter or Shift+Enter. **Older** and **Newer** check up to five pages at a time and stop at the first page with matches. Open a discussion to search its loaded replies. Press Escape to close search. For archived chat, choose **Earlier messages** before searching.

OpenVerse hearts are shared between the app and website. The app picker and OpenVerse website share up to 20 additional distinct emoji per post or reply. The heart still uses the console Yeah count. Eligible readers can add or remove a heart independently of posting permission. Read-only feeds in the app only offer a discussion link when replies already exist.

Desktop Community has a continuous header and two independent sidebar controls. Collapse navigation to an icon rail and toggle the member list with the people icon. The right sidebar groups active members by role. Choose Friends only, Community members or Nobody under Preferences → Privacy for the current game. Away, idle and Do not disturb suppress game titles. Invisible hides the member.

### Live conversations and voice

Native clients share a bearer-authenticated WebSocket for message and Community refresh hints. They fetch authorized history again after reconnect and retain periodic checks for changes outside the pilot gateway. DMs show friend typing hints, search loaded text, copy and quote excerpts. Retrying an unchanged unconfirmed message reuses its nonce while that conversation stays open. Quotes are text copies, up to 120 characters. They do not update if the original changes.

Voice stays connected across navigation in the signed-in app. Use the call strip to return, mute or leave. Leaving a screen no longer turns off the microphone. Signing out ends the call. Mobile background calling and automatic audio reconnection are outside this pilot.

### Direct message actions

Message actions offers edits and confirmed deletion for your own text, plus multiple emoji reactions for either participant. The native conversation requests revision-ordered pages, merges by ID and keeps chronological order. Deleted text is replaced by a marker. A copied quote remains a separate message.

Use the Unread filter or select an unread count to clear that conversation. The foreground app marks incoming messages through the latest received ID while the newest messages are visible outside search.

Reply links to an existing text in the same conversation. Select a preview or reply count to follow a branch. Pins are shared between the two participants. Replies and pinned-message views leave the general conversation unread. The separate Quote reply option copies text.

### Private groups

Open DMs → New group and invite two to nine friends. Only accepted participants who can message each other may chat. Each new participant starts with an empty history. Select Earlier messages for previous pages. The app clears displayed messages on access failure. A failed send keeps the draft and reuses the same nonce for an unchanged retry. Leaving removes your messages and closing a group as owner removes all of it. Groups support text and a private file.

Owners can open Manage group to rename the conversation, invite friends, revoke pending invitations and remove members. The ten places include pending invitations. Removing someone deletes their messages. Transfer ownership to a joined member after resolving outstanding invitations. You can then leave without closing the group.

Group message actions support linked replies, shared pins, independent emoji reactions and confirmed deletion or editing of your own text. Search and pins request filtered history from the server. They preserve unread counts until you return to the conversation. Drafts retain the reply target and an unchanged retry keeps its nonce.

### Return to an unfinished message

Open **DMs** and select **Drafts** to find unfinished messages, including
a first message to a friend. Only the draft label appears in the list.
**Unread** counts conversations with new messages and pending invitations.
Search matches group titles, friends and the latest direct message.

In the native app, leave a DM or private group and reopen it to resume typing.
The app remembers up to 64 drafts in memory for the current session.
Signing out or quitting clears them. Drafts stay on this device.
If a send was unconfirmed, retrying the same message reuses its original identifier
so the server can recognize duplicates.

### Android test builds

The Community Android test build installs android/ci-mirror.gradle on the disposable runner to resolve settings plugins, Flutter compiler dependencies, buildscript dependencies and Android libraries from the Google-hosted Maven Central mirror. Flutter engine artifacts use the Flutter storage repository exclusively. See desktop/README.md for the dedicated Windows ARM64 build.

### Private files

Use the paperclip in a DM or group to attach a PNG, JPEG, TXT or LOG up to 1 MiB. Select the filename to save. File drafts stay in memory with the conversation until sent, discarded, evicted or signed out. A changed attachment starts a new send attempt. Deleting the message removes the stored file.

### Listening controls

Before joining a room, open **Voice devices** on desktop or the microphone button in the mobile voice header. Select **Test microphone** and speak. The input meter runs for up to 15 seconds. Choose **Stop test** to finish early. Closing the dialog, putting the app in the background or joining a call also stops the check. If the permission prompt interrupts it, allow microphone access and start the check again. If there is no signal, check your system input and mute switch. On desktop you can select a different microphone and retry.

The call bar shows who is speaking while you browse. It skips disconnected participants and people you silenced or turned down to zero. When nobody is speaking or you deafen, the bar shows the participant count.

Expand a participant’s listening controls to check audio quality. **Ping** shows the round-trip delay and **Jitter** shows variation in audio packet arrival times, both in milliseconds. **Loss** estimates the percentage of incoming audio packets lost since that stream started. Available readings refresh about every two seconds while the controls are open. Some platforms omit readings. The app does not upload these measurements.

See the [WebRTC statistics definitions](https://www.w3.org/TR/webrtc-stats/) for the underlying measurements.

Deafen on the voice strip silences incoming tracks and mutes the microphone. Undeafen restores the previous mute state. Closing to tray cancels microphone restoration. Explicitly unmuting while deafened enables both directions. Use the sliders beside a participant for local mute, volume or reset. These adjustments end when the participant leaves. Actual gain depends on the audio backend.

Use **Voice devices** in the desktop Voice rooms header to select a microphone or speakers. The running app remembers explicit choices across calls. Refresh the list after connecting a device. A missing selection at join time stops connection until you choose another device. Live changes apply immediately through WebRTC.

From the desktop Voice rooms header choose **Open mic** or a push-to-talk key (F6–F9). The key setting persists locally and applies before the next join. Hold the selected key with the window focused to send audio. Releasing it, moving focus away, muting, deafening or changing bindings ends transmission. Returning to open mic during a call requires a separate unmute. Leave to release the capture device.

During a connected call, reopen **Voice input mode** and choose **Use during games for this call** to talk while another window has focus. Press the shortcut after switching windows. A single background press stops transmitting after 60 seconds. Release and press again to continue. **Use only in OpenPak**, changing the key, or leaving the call turns off the system shortcut. Mute and deafen still take priority.

Linux uses the Global Shortcuts portal. Approve or assign the shortcut if prompted. The call strip shows the assigned key when available. On Hyprland, run `hyprctl globalshortcuts` while enabled and bind the entry ending in `openpak-push-to-talk` with the compositor’s global dispatcher. OpenPak leaves your compositor settings untouched. On macOS, Input Monitoring permission and standard function keys may be required. On Windows and macOS, avoid choosing a key used by the game. If setup fails, use the key with OpenPak focused.

In a focused desktop window use Ctrl+Shift+M for the microphone or Ctrl+Shift+D for deafen (Command on Mac). The tray also offers both actions during a call.

### Private calls

Use the phone in a DM or joined group to start or join a conversation call. Invitations use the authenticated live socket while the app is connected. Answer within 30 seconds or reopen the conversation to join a running call. Answering or declining clears the banner across connected devices. A direct decline ends an unanswered DM and shows **Call declined** to the caller. Declining a group invitation only stops alerts for your account. Unanswered calls time out after 45 seconds. Reconnecting within 30 seconds can restore an active invitation.

On configured mobile builds, enable **Push notifications** in your account to receive an incoming call alert while the app is closed. Open the alert to see call history. If the invitation is still active, select **Answer** to join. Opening a notification never turns on the microphone. Delivery is best effort. If the switch is missing, the build has no push configuration.

For optional mobile alerts, mount the Firebase service account file read-only on the website and set `FCM_CREDENTIALS_FILE` to its path. Keep that file out of app builds. The Community workflows read public Firebase client settings from repository variables `FCM_PROJECT_ID`, `FCM_SENDER_ID`, `FCM_ANDROID_APP_ID`, `FCM_ANDROID_API_KEY`, `FCM_IOS_APP_ID` and `FCM_IOS_API_KEY`. For iOS configure APNs in Firebase and sign with push entitlements. Unsigned CI bundles cannot receive alerts as built. Test with two consenting accounts and a signed build. Opt in on one phone, close the app, call it, tap the notification and check that joining requires Answer. Repeat with Do Not Disturb or a muted group and verify no alert arrives.

The caller and recipient need a server with the conversation call endpoint. Normal code rooms work independently.

Open **DMs → Call history** to see up to 50 recent calls from the last 30 days. Choose **Missed** to filter them. Select **Call back** and confirm before the microphone starts. Calls appear when the room closes and only while you have access to the conversation. **Clear history** removes your records across devices. Other people keep their own history.


### Expand a camera or shared screen

Select **Expand camera** or **Expand screen** on a video tile to fill the call area. Pinch or scroll to zoom, then drag to pan. **Reset zoom** or Ctrl+0 (Command+0 on Mac) fits the picture again. **Switch video** lists your own broadcasts and the streams you are already watching. Switching keeps those streams connected.

Use **Return to voice room**, Escape or the system Back action to leave the expanded view. **Stop watching** closes only that stream. If the selected stream ends, the room reappears automatically.

### Screen sharing in calls

Desktop users can select **Share screen**, choose a source and check the private preview. Only **Start sharing** advertises the stream. Any room member can select **Watch screen**, including mobile users and later arrivals. Screen and camera have separate peer links and stop controls. System audio is excluded. Stop from the call strip, minimize or leave the room to end capture.

The desktop loopback script accepts `screen` to exercise private preview and publication with a synthetic video source. This checks transport and rendering independently of OS capture permissions.

### Camera sharing in calls

Joining starts voice only. Confirm **Share camera** to let any current or future member choose **Watch camera**. Stop from the preview or the red camera button on the persistent call strip. Muting the microphone leaves video active. Backgrounding or minimizing stops both publishing and watching. Extra WebRTC links are created on viewer request. Older voice peers can stay connected without video. Each viewer adds upload traffic.

### Camera selection and Linux pilot updates

Select a desktop camera to see a private preview. Check the picture before choosing **Share camera**. To change webcams, stop video and pick another. Phones offer **Switch camera** on the live tile and expanded view.

For an existing Linux pilot installation at `~/.local/opt/openpak-community` with the per-user desktop entry, run `desktop/tool/linux_update/install.sh NUMBER` from the repository root. Supply the Community push workflow run number of the installed build. Requires systemd user services, Python 3.12+, ldd and gh signed into github.com with Actions read access. Only install if you trust pilot branch pushes. The updater checks hourly for a successful Linux x64 or ARM64 job, verifies the GitHub artifact digest and runtime dependencies, then stages the bundle for the next full quit and desktop launch. The check uses GitHub metadata and the artifact from the same source. It does not independently sign builds.

On narrow desktop windows, the Preferences header doubles as the section selector. Managed Linux installations show **Preferences → App updates** with the installed build, last check, hourly toggle and manual check. A settings badge indicates a staged download. Save unsent work and choose **Restart to update** or quit and reopen normally. The restart button requires confirmation and is unavailable in voice calls. To exercise the installed service locally from the desktop directory, run `OPENPAK_CHECK_PILOT=1 flutter test test/app_updates_test.dart`. This can download an update and leaves the running version unchanged.

Use `~/.local/bin/openpak-community-update check` or `status` to inspect updates. Quit and use `rollback` to restore the prior build. Disable checks with `systemctl --user disable --now openpak-community-update.timer`. To return to the original launcher, copy `~/.local/opt/openpak-community-builds/original.desktop` over `~/.local/share/applications/org.openpak.community.desktop`. Run `python3 -B -m unittest discover -s desktop/tool/linux_update` from the repository root to test.

### Windows and macOS pilot updates

The [optional per-user installer](desktop/tool/linux_update/PILOT.md) in the OpenPak-pilot-updater artifact switches the Pilot shortcut after verifying a successful matching build. It uses GitHub CLI, Python 3.12+ and Windows Task Scheduler or macOS launchd. It leaves the running copy alone. Linux uses its existing timer and Preferences controls. Run `python3 -B -m unittest discover -s desktop/tool/linux_update` from the repository root on Linux. Windows and macOS build jobs test their packaged files and create temporary shortcuts without registering background tasks.

### Remove an OpenVerse post

The trash icon on your own posts and replies in writable communities opens a confirmation. Removing a reply refreshes the discussion. Removing the original returns you to the feed and makes that discussion unavailable in Community. If the server does not confirm the requested ID, check the refreshed feed before retrying.

## Private OpenVerse reports

Use the flag on another member’s post or reply to submit one of seven reasons and an optional private note of up to 280 characters. The dialog keeps the note on failure. Only a matching target acknowledgement confirms submission.

## Desktop file drops

Drop one file into a desktop DM, private group, writable chat channel or open OpenVerse editor to stage it for review. Mobile keeps the system picker. The desktop preparation step substitutes the native file drop extension for the shared no-op implementation.

## Picture viewer

Select the thumbnail of a PNG or JPEG to review it in a draft or open a received image. Use pinch or the zoom controls, drag to pan and choose **Fit image** to reset. Select the filename to save a copy. Chat attachments use the existing authenticated download action for previews, opening and saving. OpenVerse images and drawings also support zoom after spoiler reveal.

## Paste a screenshot

Focus the desktop message field and press Ctrl+V (Command+V on macOS) or choose **Paste image**. The Linux, Windows and macOS runners return an in-memory PNG for review before sending. OpenVerse posts and replies can retain that PNG in a session draft. Use the original file for animation or transparency, since Windows reads an opaque bitmap. Text-only clipboard content still pastes with the keyboard shortcut.

Run `flutter test test/paste_image_test.dart` from the desktop package. Rebuild the native runner after clipboard changes.

### Navigation and lobby discovery

The desktop sidebar scrolls as one column from the OpenPak logo through the account controls, independently of the conversation. The Lobbies badge counts occupied game server rooms. Opening Game servers shows feed coverage and local check time. An empty result can show the last occupied time for this session. Polls share a pending request, time out after 12 seconds and retry on the next refresh. Community groups have a separate empty state.

While Updates is open, the app refreshes the published Pakka archive about once a minute.

### Private welcome in Updates

The first channel list that creates a new membership enables a private Pakka welcome with setup guides, rules and help. Existing memberships remain unchanged. Choosing **Got it** saves dismissal on the account across web and native clients. Visiting a guide leaves the card available. No greeting is posted to public channels or sent as a DM.

### Desktop release launcher and support identity

Stable release ZIPs include a launcher for Linux and Windows on x64 and ARM64, and a universal macOS launcher. Extract the complete package. Use the top-level launcher to check GitHub Releases automatically on startup and hourly, or use Preferences → App updates. Automatic downloads can be disabled. Staged updates activate at next launch or confirmed restart. The previous version is retried if the new client fails to acknowledge startup. Pilot downloads require a one-time switch to a release package. Android retains its signed APK update prompt. Desktop ZIPs use GitHub's same-origin SHA-256 metadata, without independent publisher signing or notarization.

In legacy builds, in Community channels and ticket replies, admins, developers and moderators with access can choose **Send** for a personal reply or **Send as Pakka**. Use **Draft reply with Pakka** on a channel message for an editable suggestion in its original language. **Draft with Pakka** keeps working while you browse. Return to the ticket to review and send the reply. Unsent ticket drafts are private to the current session and clear on logout. Internal notes remain staff-only. Staff see the verified handle and avatar on linked ticket details. Unlinked tickets retain the generic Player label.

### Network friend requests

Open Friends in Community. The Add friend button shows Received or Sent and a count when requests are pending. Open it to see both directions and add another player. The mobile Friends tab also lists pending requests. Visible lists refresh on a friends event, reconnect, resume and every 30 seconds in the foreground. An incoming request can be accepted or declined. Cancelling an outgoing request uses the pending request endpoint. Fluxer has separate relationships until its server integration is available.

### Support guide previews

The Electron and Flutter support forms send only the subject, category and
description to authenticated `POST /api/v1/me/tickets/suggest` on an explicit
guide check. Submission remains available when suggestions are unavailable.
The player can add failed steps to the draft. Flutter chat can also copy the
last three player messages into a draft with permission. The player reviews
and sends it separately. No chat transcript is sent automatically.

### Optional Discord linking

Preferences → Account opens the website’s Devices section in the browser. Confirm the same OpenPak handle before authorizing Discord. No app session is passed in the URL. The client refreshes on focus, visibility or manual refresh and confirms unlinking. Online play and public help remain available without Discord.

## Companion F-Droid candidate

From a disposable source export, run `bash electron/build-fdroid.sh` with
Node.js 22.23.5, JDK 21 and Android SDK 36. The catalogue recipe checks
the Node archive against its SHA-256 digest. If the F-Droid scanner has
removed the Gradle wrapper, provide Gradle 8.11.1 on PATH. The script rewrites build inputs
inside the export. It shares the store package and updater restrictions,
excludes the Firebase plugin, verifies the runtime dependencies and outputs
an unsigned APK. Opt in to alerts in Companion. The F-Droid build includes the
OpenPak distributor and preserves a saved UnifiedPush provider. Delivery requires a configured OpenPak Web
Push sender. The candidate recipe in `fdroid/org.openpak.companion.yml`
uses source tag `fdroid-companion-v0.49.3`. This tag does not publish a
direct-install update. The candidate still needs catalogue review. A differently signed installation of the same package
cannot be updated in place.

Companion handles distributor withdrawals even
when Android replays them at startup. A matching withdrawal clears the
saved registration and requests server removal on a best-effort basis.
A new endpoint or key pair is retained. If delivery fails, set up the
distributor again and turn alerts back on in Companion. Run
`npm run test:ui -- src/test/unified_withdrawal.test.ts` in `electron`
to check rotation, delayed events and account changes.

## Catalogue updates

Use a source-only tag such as `fdroid-companion-v0.49.3` after verifying the
Android version name and code against the finished APK. Keep the listing,
screenshots and versioned release notes under `fastlane/metadata/android/en-US`.
Submit only `metadata/org.openpak.companion.yml` to fdroiddata.
Run `fdroid checkupdates --auto org.openpak.companion` in a clean catalogue
checkout and inspect the resulting recipe before requesting inclusion.

### Companion translations

The Android app uses the interface in `electron/src`. Select a language
in Preferences or follow the device language. Shared controls use
`useInterfaceText` with the same language tables as the application.
Add new entries to all eleven tables under `electron/src/i18n/locales`
and preserve interpolation keys. Run `npm run test:ui -- src/test/i18n.test.tsx`
from `electron` to check language switching and interpolation.

For each release include the translated descriptions and version-code
changelog under `fastlane/metadata/android/<locale>`. Check the generated
F-Droid index for all eleven languages before submission.

Companion keeps a small recovery page in `electron/public/startup-error.html`.
Capacitor loads it when the embedded browser is unsupported or the main page
fails to load. Keep its script compatible with older browsers and independent
of the main module bundle. Check its eleven messages alongside the sign-in
headings whenever adding a language.

### Built-in Android notification delivery

The embedded distributor connects to push.openpak.org over HTTPS while
registered. Android shows an ongoing connection notification. Registration
topics are random, stored outside device backups and removed on unregister.
The app's UnifiedPush connector handles decryption. A new endpoint needs a
matching sender route. Changing the provider must use a fresh registration,
never a rewritten endpoint. Test with an empty selection, a saved external
provider and alerts off. Confirm the last unregister stops the service.
