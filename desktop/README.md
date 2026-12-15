# OpenPak Community for desktop

This is a Flutter application for Linux, macOS and Windows. It talks to the
OpenPak API directly. The sign-in form supports authenticator and recovery
codes. The session token uses the platform credential store. If it cannot be
saved the current session stays in memory. Use Sign out to revoke the token.
Game site links open the system browser.

Use Collapse navigation in the header to switch the left sidebar to a slim icon rail. Use Expand navigation to restore it. Channels opens the full list from the rail. Below 560 logical pixels the rail appears automatically. In Friends, select All friends or Online and search within that list. A teal underline marks the active tab. Use the history icon in the channel header for Earlier messages. Select Back to OpenVerse to return to current posts.

Open Troubleshooting in the sidebar for the public English (#help), Spanish (#ayuda) and Portuguese (#ajuda) discussions. Use Help & tickets for private account support.

## Fluxer alpha

Open **Open sites → OpenPak Community → Open Fluxer** on mobile, or choose
**Fluxer** in the desktop sidebar. This opens [OpenPak Community](https://community.openpak.org)
externally. Choose **Sign in with OpenPak**. The official Fluxer apps accept
the same address under **Add another instance**. Existing Flutter chat, game
voice, lobbies, support and OpenVerse remain available. Friend lists are still
separate during the alpha.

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

### Desktop quick switcher

Press **Ctrl+K** (**⌘K** on Mac) or click the OpenPak logo in the expanded sidebar.
Type a page, channel, game, friend or joined group name. Include a console to narrow game results.
Type **@** to show only friends and available groups, then keep typing to filter. Selecting a friend opens a DM even if you have never messaged them. The switcher searches names and titles only.
Use **↑** and **↓** to select a result, **Enter** to open it and **Esc** to cancel.
Opening a game this way leaves your pinned games unchanged.

Navigation stays available while you browse. Friends, DMs, conversations, voice rooms, game reports and tickets open in the right pane. Select any channel to return directly to chat.
Narrow windows show the channel picker under Channels. The tray menu can restore the
window, open Updates, DMs or Help, mark all read, silence the badge or
quit. Linux needs gdbus and a StatusNotifier watcher for background operation.
When a tray is available, closing hides the window. Without a tray, closing
exits. Linux notifications use notify-send and contain no message text.

The window can narrow to 380 × 420 logical pixels. Below 560 pixels wide,
use the menu icon on the left to switch channels. Reopening the Linux launcher
brings the existing window forward.

Choose Friends or DMs → New message to search for a friend and start a chat.
Voice channels opens public, game and invite-code rooms. The public list refreshes every 20 seconds. Use + to start a listed room. Joining starts audio. Leave
before hiding the app to end the call. Linux builds require libpulse-dev.
The paperclip adds one PNG, JPEG, TXT or LOG up to 1 MiB to a regular channel
message. Channel settings under the three dots include staff controls.

Calendar fills the pane with local dates and event counts. Select a day,
then an event for its artwork, schedule and actions. Game reports filters
by console and test device. Original hardware uses the game’s own console.
Select a cover or title to open its OpenVerse feed when available. Back
restores the report filters. Voting is limited to live and beta games. Games contains only the OpenVerse titles you select with +, with cover art where available.
OpenVerse posts and replies use a native public composer. Use the month grid to choose a day and then an event to see the details and matching cover.
Staff rooms expose review counts, the ticket queue link and admin audit
history where authorised. The original staff channel appears as staff-chat.

Avatar cards show handles and friendship actions. Recent games require both
friends to be eligible for Community. Calendar includes scheduled special
events from Pakka. Challenges are listed by session. Header actions share
a 14 logical pixel trailing inset.

Use the profile strip at the bottom of the sidebar to edit your display name
and image, mute the microphone, open voice rooms or access user settings.
Updates displays published Pakka announcements. Use the channel search bar
to navigate results with the arrows or Enter and Shift+Enter. Escape closes it.
Rules is a snapshot of the Discord post. Status reads the public network-wide
dashboard without sending account credentials.

Select your avatar for the presence dropdown. Online switches to Away after five idle minutes in the app. The gear opens searchable preferences. The arrow beside OpenPak toggles the shortcuts, including Rules and Status, and remembers your choice. Channel descriptions stay in the header.
Share sends a post link with an optional note. Lobbies shows public matchmaking from supported game servers. Search by game, check the occupancy bar and expand a public room to see visible friends. Restricted rooms show counts without an expandable roster. Community groups have a separate tab. Private sessions stay hidden in public discovery. The single-account pilot can show anonymous private occupancy on supported servers.
Staff tools include incident and report queues, audit logs, and a ticket desk restricted to authorized site administrators. Pakka drafts require review. Opening a T3 Code thread requires confirmation.

Use the plus buttons beside Games and Platforms to manage local shortcuts per account. The Games picker searches the OpenVerse catalogue. Removing a shortcut preserves the community and its posts. Staff Logs is one filterable timeline. The server decides which events are visible. Ticket attachments open through the site's administrator route in the system browser.

### React to a private message

Open **Message actions** on a DM and choose **React**. In private groups the quick choices appear directly in the menu. Use **More emoji** to search. You can also tap the plus beside existing reactions to open the picker. On the website, choose a quick reaction or paste a single emoji and choose **Add reaction**.

Each message can have up to 20 distinct emoji. At that limit you can still join an existing reaction. The count shows how many people chose it. Select your highlighted reaction again to remove just that one. On the website use **Remove** beside your emoji. Older DM clients may show only one reaction per person and replace all your choices if you react from them.

### Insert emoji

Select the smiley beside a new DM, group message, channel message or OpenVerse draft. Browse categories, search by English name or paste an emoji into search. For skin tone variants, try `thumbs up medium`. Select a result to replace the current selection or insert it at the cursor. You can review your message before sending.

On a keyboard, Ctrl+Shift+E (Command+Shift+E on Mac) opens the picker. You can also type `:joy` or `:gamepad` at the start of a message or after a space. Use ↑ and ↓ to choose a suggestion, Enter or Tab to insert it and Escape to dismiss suggestions.

The native picker searches offline. **Recent** keeps up to 24 choices in memory for the current session. Newer emoji may need updated system fonts. Some emoji use several characters, so a choice that exceeds the message limit leaves your draft unchanged. DM and private group reactions use this catalog too.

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

The people icon toggles the member list independently of navigation. The app remembers both sidebar choices per account. Windows at least 920 logical pixels wide remember the docked list per account. Smaller windows open an overlay. Select an avatar for a player card. Preferences → Privacy controls live game sharing independently of the list. Friends only is the default.

### Calls and conversations

Use the call strip to return to a voice room, mute or leave while browsing another channel. Closing the window to the tray mutes your microphone and keeps you connected. The tray menu can return to voice, change mute or leave. Quit or sign out to end the call. Minimizing is different from closing to tray and keeps the current microphone setting.

In DMs use the search icon to filter loaded messages. The menu beside a timestamp copies text or quotes an excerpt in the composer. If a send is unconfirmed, use Retry in that conversation. Edits create a new send. Typing hints expire automatically and are suppressed for Invisible senders.

Unread DMs appear beside DMs in the sidebar and contribute to the tray total. Mark all as read clears channels and the displayed DM counts through the latest known message in each conversation. Closing to tray keeps incoming messages unread. The Unread filter in DMs shows only conversations with new messages. Use the menu by a timestamp to edit your own text, confirm deletion for both people or react to either person's message.

Group invitations appear in DMs. Accepted groups contribute to the sidebar and tray counts unless muted. Group actions → Mute keeps those messages in the inbox. Mark all as read also clears unmuted group counts through the last known message.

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

### Windows ARM64

After running `dart tool/prepare.dart` in desktop, run `dart tool/windows_arm64.dart`. Change to `build/windows_arm64`, run `flutter pub get --enforce-lockfile`, then `flutter build windows --release` on an ARM64 Windows host. The generated package uses video_player_win with Media Foundation because the default media kit bundle contains x64 native libraries. Codec availability depends on the Windows installation. The workflow verifies the machine type of the runner, Flutter, tray, WebRTC and video plugins before packaging.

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

### Linux audio loopback check

From the prepared desktop checkout with Flutter dependencies installed, set TMPDIR to a short, writable scratch path and run `bash tool/voice_loopback/run.sh`. This optional test needs Wayland, a software GL driver, unprivileged user and network namespaces, bubblewrap, iproute2, D-Bus, PipeWire with PulseAudio compatibility, WirePlumber, pactl, paplay, parec, FFmpeg and Python 3.

The wrapper builds a separate release executable and starts two WebRTC peers with local signaling in a private network. The sandbox hides physical sound devices. It routes a generated tone through a virtual microphone and measures the virtual output. The check covers both directions, microphone mute, individual mute, volume reduction, deafen, restoration and hang-up. It uses no player credentials. Test physical devices and relay connections separately.

### Private calls

Use the phone in a DM or joined group to start or join a conversation call. Invitations use the authenticated live socket while the app is connected. Answer within 30 seconds or reopen the conversation to join a running call. Answering or declining clears the banner across connected devices. A direct decline ends an unanswered DM and shows **Call declined** to the caller. Declining a group invitation only stops alerts for your account. Unanswered calls time out after 45 seconds. There is no background push. The caller and recipient need a server with the conversation call endpoint. Normal code rooms work independently.

Open **DMs → Call history** to see up to 50 recent calls from the last 30 days. Choose **Missed** to filter them. Select **Call back** and confirm before the microphone starts. Calls appear when the room closes and only while you have access to the conversation. **Clear history** removes your records across devices. Other people keep their own history.


### Expand a camera or shared screen

Select **Expand camera** or **Expand screen** on a video tile to fill the call area. Pinch or scroll to zoom, then drag to pan. **Reset zoom** or Ctrl+0 (Command+0 on Mac) fits the picture again. **Switch video** lists your own broadcasts and the streams you are already watching. Switching keeps those streams connected.

Use **Return to voice room**, Escape or the system Back action to leave the expanded view. **Stop watching** closes only that stream. If the selected stream ends, the room reappears automatically.

### Screen sharing in calls

Desktop users can select **Share screen**, choose a source and check the private preview. Only **Start sharing** advertises the stream. Any room member can select **Watch screen**, including mobile users and later arrivals. Screen and camera have separate peer links and stop controls. System audio is excluded. Stop from the call strip, minimize or leave the room to end capture.

The desktop loopback script accepts `screen` to exercise private preview and publication with a synthetic video source. This checks transport and rendering independently of OS capture permissions.

### Camera sharing in calls

Joining starts voice only. Confirm **Share camera** to let any current or future member choose **Watch camera**. Stop from the preview or the red camera button on the persistent call strip. Muting the microphone leaves video active. Backgrounding or minimizing stops both publishing and watching. Extra WebRTC links are created on viewer request. Older voice peers can stay connected without video. Each viewer adds upload traffic.

For a separate synthetic video check use the Linux loopback prerequisites above and set VIDEO_PYTHON to the absolute path of a Python interpreter with aiortc installed (tested with Python 3.12 and aiortc 1.17.2). Run `bash tool/voice_loopback/run.sh video`. A generated 640×480 source passes through a native publishing peer to a second native renderer. The check requires explicit watch and verifies teardown. It does not open a webcam.

### Camera selection and Linux pilot updates

Select a desktop camera to see a private preview. Check the picture before choosing **Share camera**. To change webcams, stop video and pick another. Phones offer **Switch camera** on the live tile and expanded view.

For an existing Linux pilot installation at `~/.local/opt/openpak-community` with the per-user desktop entry, run `desktop/tool/linux_update/install.sh NUMBER` from the repository root. Supply the Community push workflow run number of the installed build. Requires systemd user services, Python 3.12+, ldd and gh signed into github.com with Actions read access. Only install if you trust pilot branch pushes. The updater checks hourly for a successful Linux x64 or ARM64 job, verifies the GitHub artifact digest and runtime dependencies, then stages the bundle for the next full quit and desktop launch. The check uses GitHub metadata and the artifact from the same source. It does not independently sign builds.

On narrow desktop windows, the Preferences header doubles as the section selector. Managed Linux installations show **Preferences → App updates** with the installed build, last check, hourly toggle and manual check. A settings badge indicates a staged download. Save unsent work and choose **Restart to update** or quit and reopen normally. The restart button requires confirmation and is unavailable in voice calls. To exercise the installed service locally from the desktop directory, run `OPENPAK_CHECK_PILOT=1 flutter test test/app_updates_test.dart`. This can download an update and leaves the running version unchanged.

Use `~/.local/bin/openpak-community-update check` or `status` to inspect updates. Quit and use `rollback` to restore the prior build. Disable checks with `systemctl --user disable --now openpak-community-update.timer`. To return to the original launcher, copy `~/.local/opt/openpak-community-builds/original.desktop` over `~/.local/share/applications/org.openpak.community.desktop`. Run `python3 -B -m unittest discover -s desktop/tool/linux_update` from the repository root to test.

### Windows and macOS pilot updates

The [optional per-user installer](tool/linux_update/PILOT.md) in the OpenPak-pilot-updater artifact switches the Pilot shortcut after verifying a successful matching build. It uses GitHub CLI, Python 3.12+ and Windows Task Scheduler or macOS launchd. It leaves the running copy alone. Linux uses its existing timer and Preferences controls. Run `python3 -B -m unittest discover -s desktop/tool/linux_update` from the repository root on Linux. Windows and macOS build jobs test their packaged files and create temporary shortcuts without registering background tasks.

### Remove an OpenVerse post

The trash icon on your own posts and replies in writable communities opens a confirmation. Removing a reply refreshes the discussion. Removing the original returns you to the feed and makes that discussion unavailable in Community. If the server does not confirm the requested ID, check the refreshed feed before retrying.

## Private OpenVerse reports

Run `dart tool/prepare.dart` to sync the shared report dialog. The flag on eligible posts and replies opens a private report form even in read-only feeds. Run `flutter test test/verse_report_test.dart` for narrow and desktop layouts.

## Desktop file drops

Run `dart tool/prepare.dart` and `flutter pub get` before rebuilding the desktop runner with desktop_drop. Test with `flutter test test/file_drop_test.dart`.

Drag one local file over a writable conversation and release it when **Drop to attach** appears. Review the attachment and select **Send** when ready. Remove the current attachment before dropping a replacement.

- DMs, private groups and chat channels with a paperclip accept a PNG, JPEG, TXT or LOG file up to 1 MiB. Use a short filename starting with a letter or number.
- For public OpenVerse posts and replies, open the editor first. Drop a GIF, PNG or JPEG up to 8 MiB or an MP4 up to 16 MiB. Add a caption and check the destination before publishing.

If the drag source only provides a link or your system restricts access, use the attachment button to select the original file.

When changing plugin dependencies, also run `dart tool/windows_arm64.dart` from `desktop/`. Run `flutter pub get` inside `build/windows_arm64`, review the generated lockfile and copy it to `tool/windows_arm64.lock`. Run the preparation script again and verify `flutter pub get --enforce-lockfile` in both desktop packages.

## Picture viewer

Select the thumbnail of a PNG or JPEG to review it in a draft or open a received image. Use pinch or the zoom controls, drag to pan and choose **Fit image** to reset. Select the filename to save a copy. Chat attachments use the existing authenticated download action for previews, opening and saving. OpenVerse images and drawings also support zoom after spoiler reveal.

## Paste a screenshot

Focus the desktop message field and press Ctrl+V (Command+V on macOS) or choose **Paste image**. The Linux, Windows and macOS runners return an in-memory PNG for review before sending. OpenVerse posts and replies can retain that PNG in a session draft. Use the original file for animation or transparency, since Windows reads an opaque bitmap. Text-only clipboard content still pastes with the keyboard shortcut.

Run `flutter test test/paste_image_test.dart` from the desktop package. Rebuild the native runner after clipboard changes.

### Navigation and lobby discovery

The desktop sidebar scrolls as one column from the OpenPak logo through the account controls, independently of the conversation. The Lobbies badge counts occupied game server rooms. Opening Game servers shows feed coverage and local check time. An empty result can show the last occupied time for this session. Polls share a pending request, time out after 12 seconds and retry on the next refresh. Community groups have a separate empty state.

While Updates is open, the app refreshes the published Pakka archive about once a minute.

### Desktop release launcher and support identity

Stable release ZIPs include a launcher for Linux and Windows on x64 and ARM64, and a universal macOS launcher. Extract the complete package. Use the top-level launcher to check GitHub Releases automatically on startup and hourly, or use Preferences → App updates. Automatic downloads can be disabled. Staged updates activate at next launch or confirmed restart. The previous version is retried if the new client fails to acknowledge startup. Pilot downloads require a one-time switch to a release package. Android retains its signed APK update prompt. Desktop ZIPs use GitHub's same-origin SHA-256 metadata, without independent publisher signing or notarization.

Public-facing ticket replies show Pakka. Internal notes remain staff-only. Staff see the verified handle and avatar on linked ticket details. Unlinked tickets retain the generic Player label.

The release workflow calls the desktop matrix and requires all five archives before publishing. Release versions come from the mobile pubspec. After building and preparing the Flutter bundle as in community.yml, run python3 tool/release/package.py linux x64 for a local Linux package. Run go test ./... in tool/release for the launcher tests. The client communicates with its parent over a per-launch authenticated loopback connection. The launcher's per-user state lives under OpenPak/Community/releases in the OS user configuration directory. The old hourly pilot service is independent. Disable its timer or scheduled job when retiring a pilot shortcut.
