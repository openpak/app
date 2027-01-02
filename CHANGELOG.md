# Changelog — app

> **Current Switch client (2026-10-13): Harbor**, at
> `emulators/harbor`. Harbor is an independent
> OpenPak project based on Eden. Citron, Ryujinx (desktop and Android), and
> the former OpenPak Eden checkouts have been removed. References to those
> forks below record historical evidence only: do not run their commands,
> reinstall them, or select them for current work. Use Harbor's README and
> current handoff for builds and testing; old results do not establish Harbor parity.

Generated from git history on 2026-09-15. `git log` stays the source
of truth; this file is the readable summary.

## v0.50.0 — 2027-01-02

**OpenPak Companion v0.50.0** ships the mobile Companion experience on Android and iOS and fixes message text wrapping on touch devices.

- **Fix message wrapping on phones and tablets:** Kept message action buttons floating outside the message row so long and short messages always use the full width instead of wrapping one character per line.
- **Dedicated mobile Companion layout:** Android and iOS open directly in Companion with five bottom tabs (`Home`, `Friends`, `Titles`, `Saves`, `Account`), invitations under Friends and on Home, and header shortcuts for messages and mentions.
- **Shared Community messages and notifications:** Send and receive direct messages seamlessly with OpenPak Community and opt in to notifications across supported Android and iOS builds.
- **Localized in 11 languages:** Companion interface and store metadata now support all 11 OpenPak languages.
- **Switch parental controls & Discord linking:** Added device-lock verification for mobile parental controls with weekday schedules, rating systems and last sync time, plus optional Discord account linking from Account preferences.
- **Mobile-only packaging:** Releases package signed Android builds and unsigned iOS builds; prior desktop downloads remain available on earlier releases. Staff tools live on the separate OpenPak Staff site with two-step verification.

## v0.49.0 — 2026-12-21

**OpenPak Community v0.49.0** brings clearer support conversations and prepares the first Google Play build.

- Browse other channels while a ticket reply is being drafted. Return to the ticket to review, edit and send it.
- Staff can reply under their own name or as Pakka. Channel replies can be drafted in the language of the original message.
- Help requests waiting for your reply close after 48 hours. Reply anytime to reopen the conversation.
- See suggested guides before submitting a request and keep your message if you still need help.
- Fix a blank screen on older iPhones.

## v0.48.0 — 2026-12-20

**OpenPak Community v0.48.0** ships across desktop, web, **Android**, and **iOS** with full 11-language UI translation, server-driven channels/platforms/mentions (including Russian `#русский` and `#помощь`), copy-message and full-thread copy across tickets and chat, Help forum deep links and inline guide links, and the full 250-country localized selector.

- **All 11 Community UI languages (`electron/src/i18n/`, `openpak/prds#650`):** Expanded interface translations with full **Русский**, **日本語**, **한국어**, **Polski**, and **Nederlands** locales alongside expanded English, Deutsch, Español, Français, Italiano, and Português tables (plus System default auto-detection), wired across navigation, mobile bottom tabs & You screen, pickers, members, preferences, update banners, Help forum, Friends, Rewards, and Mentions.
- **Copy messages & full ticket threads (`openpak/prds#652`):** Added inline Copy buttons (with checkmark feedback), full-thread Copy buttons, right-click copy menus (`Copy message`, `Copy full thread`, `Copy ticket #ID`), and selectable message text on both user Support Tickets and Staff Tickets, plus inline & right-click copy on Help forum / Suggestions topics & replies, inline copy on OpenVerse posts & replies, and unified `platformBridge.copyText` fallback in channels and DMs/groups.
- **Server-driven channels, platforms & mentions (`openpak/prds#647`):** Loaded community channels, Help forum languages (including Russian `#помощь`), platform channels, rail pins, subscriber rosters, and `@channel`/`@platform` mentions dynamically from the server so newly added server channels, games, or platforms appear automatically without requiring an app release.
- **Help forum deep links, inline guide links & Pakka badges (`openpak/prds#651`):** Added deep-linking directly to Help forum posts, clickable inline `openpak://guides` links, and Pakka badges in Help forum discussions.
- **Full localized country list (`openpak/prds#645`):** Expanded profile and registration country selectors to all 250 ISO 3166-1 alpha-2 countries and territories (plus Kosovo `XK`), localized and alphabetically sorted, with a searchable sheet on Flutter and `<select>` dropdowns across desktop/web/mobile.
- **All-platform packages:** Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), shared web bundle, signed Android APK (`versionCode` `14800`), and unsigned arm64 iOS `.ipa`.

[App guide](https://docs.openpak.org/players/app/) · [Desktop updates](https://docs.openpak.org/players/friends/#desktop-release-updates)

## v0.47.0 — 2026-12-20

**OpenPak Community v0.47.0** ships across desktop, web, **Android**, and **iOS** with cleaner rail and sidebar navigation, opt-in community language channels alongside an always-on **#global** channel, and a single unified **Help forum**.

- **No duplicate DMs:** Removed the extra DMs item from the `MAIN` sidebar list — DMs now live cleanly in the left rail (with live unread badge) and the mobile bottom **Messages** tab.
- **Pin-to-rail with zero duplication:** The left rail now shows only games and consoles you explicitly **pin**, and pinned entries are removed from the `GAMES` / `PLATFORMS` sidebar lists so nothing appears twice. Pin or unpin from sidebar buttons (visible on hover and touch), right-click menus, or the rail `+` picker.
- **Opt-in Community channels + `#global`:** `COMMUNITY` keeps one always-on global channel (`#global`, falling back to `#general`/`#english` when unavailable) plus a `+` **Community channels** browser so you only add the extra language channels you want.
- **Unified Help forum:** Replaced the 10 individual localized help channels in `TROUBLESHOOTING` with a single **Help forum** featuring troubleshooting tags (`Setup`, `Switch`, `Wii U / 3DS`, `Emulator`, `Account`, `Other`), a combined unread counter, and a rounded language switcher.
- **All-platform packages:** Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), shared web bundle, signed Android APK (`versionCode` `14700`), and unsigned arm64 iOS `.ipa`.

[App guide](https://docs.openpak.org/players/app/) · [Desktop updates](https://docs.openpak.org/players/friends/#desktop-release-updates)

## v0.46.0 — 2026-12-20

**OpenPak Community v0.46.0** ships across desktop, web, **Android**, and **iOS** with cross-platform update detection and SHA-256 verified auto-updates, fully server-driven Rewards Shop banners, and fixed rounded dropdowns.

- **Cross-platform update detection & auto-update:**
  - **Desktop (Linux, macOS & Windows):** Automatic startup and hourly checks push live state and download progress to the app (`openpak:updater:state`), with SHA-256 verification and automatic in-place self-replacement + restart for Linux AppImages, user-writable Linux `.tar.gz` installs, and writable macOS `.app` bundles (via `.zip`), plus verified installer launch on Windows (`.exe`), system Linux `.deb`, and read-only macOS `.dmg`.
  - **Android:** Added the native Capacitor `AppUpdater` plugin (`REQUEST_INSTALL_PACKAGES`) that picks the matching ABI APK (`Build.SUPPORTED_ABIS`), downloads and SHA-256 verifies it with progress, and opens the Android package installer via `FileProvider` for in-place upgrades.
  - **iOS & Web:** iOS detects newer releases and hands off the `.ipa` download for AltStore/SideStore/Sideloadly; Web detects freshly deployed `./index.html` module bundles (and newer GitHub Releases) with a one-click cache-clearing **Reload to update**.
  - **In-app UI:** Added a dismissible top update banner (pausing restarts during active voice calls) and live progress, release notes, and platform-specific actions in **Preferences → App updates**.
- **Server-driven Rewards Shop banners:** Removed the hardcoded subcategory banner slug list from `rewardsShop.ts` so missions, shop items, packs, and `subcat_art` banners all update dynamically from the server without requiring an app release.
- **Dropdown fix & styling:** Fixed the `IonFilterSelect` crash on click (`interfaceOptions={undefined}` in `@ionic/core` 9) and rounded both the dropdown triggers and popovers to match the rest of the toolbar controls.
- **All-platform packages:** Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), shared web bundle, signed Android APK (`versionCode` `14600`, plus `app-<abi>-release.apk` aliases for in-place upgrades), and unsigned arm64 iOS `.ipa`.

[App guide](https://docs.openpak.org/players/app/) · [Desktop updates](https://docs.openpak.org/players/friends/#desktop-release-updates)

## v0.45.0 — 2026-12-20

**OpenPak Community v0.45.0** ships across desktop, web, **Android**, and **iOS** with custom illustrated subcategory banners in the Rewards Shop, right-click context menus throughout the app, and richer staff activity log diagnostics.

- **Custom Rewards Shop subcategory banners:** Subcategory cards inside Profile Icons, Themes, Badges, and supported game categories now display bespoke 4:3 artwork fetched from OpenPak (automatically synced via `subcat_art`), with missing slot labels aligned (`Headgear`, `Clothing`, `Shoes`, `Furniture`, `Cabin Decor`, `Outfits`) and a 2×2 real item-preview mosaic fallback instead of repeating the game cover.
- **Right-click context menus:** Added a unified `ContextMenu` across the channel sidebar, members sidebar, channels, DMs, Friends, and OpenVerse feeds, with desktop Electron IPC helpers and auto-resizing message composers.
- **Staff activity log diagnostics & moderation indicators:** Added a dedicated **Rewards** activity log filter, nested detail search, clickable diagnostic detail dialogs with copyable fields, and appeal/moderation indicators across both the desktop/web and Flutter staff panels.
- **All-platform packages:** Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), shared web bundle, signed Android APK (`versionCode` `14500`, plus `app-<abi>-release.apk` aliases for in-place upgrades), and unsigned arm64 iOS `.ipa`.

## v0.44.0 — 2026-12-20

**OpenPak Community v0.44.0** ships across desktop, web, **Android**, and **iOS** with a unified Discord-style desktop layout matching mobile, redesigned link preview cards with in-app navigation, and a pinned Rewards Shop filter bar that never scrolls away. Theming works exactly as before.

- **Unified Discord-style desktop shell:** A slim full-width top titlebar now sits above the server rail, channel sidebar, view header, and members list with the OpenPak brand, centered **Jump to…** (`Ctrl+K` / `⌘K`) quick switcher, **Mentions** inbox (`@`), and native Electron window controls (`- □ ×`). On Electron narrowed to phone width, the titlebar collapses to a slim brand + window-controls strip above the mobile header.
- **Shared server rail & clean sidebar collapse:** Desktop now shares the same far-left server rail as mobile Home (OpenPak, DMs/Friends with unread count, subscribed games, consoles, and `+`), with dynamic active/selected pill indicators and rounded-square hover morphing. The channel sidebar gets a 44 px server header and rounded inset corner; collapsing it hides the panel cleanly, drops your avatar into the rail footer, and places the expand button in the main header. Narrow members slide-over activates under 980 px for roomy half-screen tiled windows, and the Friends toolbar fits on one row at 1440 px.
- **Rich link preview cards:** Replaced cramped raw-URL link boxes under messages and announcements with Discord-style preview cards featuring a flush 3 px left accent strip, icons or game cover art, provider eyebrow, readable titles, and direct in-app routing for OpenPak links (Rewards, supported games and matched titles, Cloud Saves, Friends, Events, Calendar, Network Status, Splatfest, and OpenVerse channels/games).
- **Pinned Rewards Shop filters:** Moved the Shop breadcrumb (`← All categories`), Ionic searchbar, **Affordable only** toggle, and a compact horizontally-scrollable item-type / rarity / slot filter strip into a pinned dock outside the scroll container so filters stay visible while scrolling, searching, or toggling Affordable only. Also kept the top Rewards toolbar on a single row without wrapping the refresh button.
- **All-platform packages:** Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), shared web bundle, signed Android APK (`versionCode` `14400`, plus `app-<abi>-release.apk` aliases for in-place upgrades), and unsigned arm64 iOS `.ipa`.

[App guide](https://docs.openpak.org/players/app/) · [Phone layout](https://docs.openpak.org/players/app/#using-the-app-on-a-phone-or-tablet)

## v0.43.0 — 2026-12-19

**OpenPak Community v0.43.0** ships across desktop, web, **Android**, and **iOS** with a Discord-style phone layout, Ionic UI components across every screen, a new **Events** hub with live Splatfest pages, and a compact Rewards toolbar. Theming is unchanged: Ionic's `--ion-*` variables are bridged onto the existing design tokens.

- **Discord-style phone layout:** A server rail plus a bottom **Home / Messages / Notifications / You** tab bar, a persistent top bar with a compact menu button (sidebar) and members button, a **You** screen for profile, status and preferences, a long-press message action sheet (reply, react, copy, edit, delete), edge swipes, and Android back handling. Message text never collapses into a one-word column, fields use 16 px text so iOS does not zoom, and dialogs become bottom sheets.
- **Ionic components everywhere:** Section tabs (`IonSegment` on desktop and composer pages; a bottom `IonTabBar` on phones for pages without a message composer, such as Friends, Lobbies, Rewards, Splatfest and tickets), `IonSearchbar` searches and `IonSelect` filters (popover on desktop, action sheet on phones) now look and behave the same on Friends, Lobbies, Games, Rewards, Suggestions, Bugs, Support, Staff tickets, Moderation, Activity logs, DMs, Notifications, Saves, Calendar, Guides and Game feeds. Refresh actions are consistent icon buttons and toolbar inputs share one 34 px height on phones.
- **Events & live Splatfest:** New **Events** sidebar entry (`openpak://events`, `openpak://events/<id>`) with a hub and a page per calendar event, plus a live **Splatfest** page (`openpak://splatfest`) covering Splatoon, Splatoon 2 and Splatoon 3 from the public `splat.openpak.org` API (CSP allowlisted; dev proxied through `/opensplat`). Calendar entries gain an **Event page** button.
- **Compact Rewards toolbar:** The large points card is gone; today's points (with a mini progress bar), play time and total points sit in the Rewards toolbar.
- **Saves & Guides:** Saves keep their source filter as a top segment with search and sort; Guides get a sticky toolbar with tabs, search and language.
- **Dev login fix:** Dev builds send API requests through the Vite `/api` proxy, so sign-in no longer fails with a CORS "Failed to fetch".
- **All-platform packages:** Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), shared web bundle, signed Android APK (`versionCode` `14300`, plus `app-<abi>-release.apk` aliases for in-place upgrades), and unsigned arm64 iOS `.ipa`.

[App guide](https://docs.openpak.org/players/app/) · [Phone layout](https://docs.openpak.org/players/app/#using-the-app-on-a-phone-or-tablet)

## v0.42.0 — 2026-12-18

**OpenPak Community v0.42.0** ships across desktop, web, **Android**, and **iOS** with full multi-image Updates, a rebuilt Trophies & Play Activity layout, Media Picker stickers & GIFs, inline OpenVerse threads, staff ticket attachments with T3 Code handoff, live staff/channel badges, shop theme dropdowns, `PakkaOfficial` bot fixes, and Phase 1 reliability and security hardening.

- **Full Updates feed:** Unified **Latest Updates** timeline sorted newest-first with full untruncated announcements, Markdown-formatted headlines (stripping leading `@everyone` / `@here`), multi-image galleries with click-to-zoom lightbox, and deduplication of truncated OpenVerse stubs.
- **Trophies & Play Activity overhaul:** Restored summary stat grids, added the PlayStation 3 metallic grade breakdown (`Platinum`, `Gold`, `Silver`, `Bronze`), formatted game cards with human dates and trophy counts, added zero-trophy and unlinked empty states, and wired a **Link PS3 in Preferences** button.
- **Media Picker, inline OpenVerse threads & chat channels:** Integrated built-in Pakka stickers, Rewards stickers, and proxied KLIPY GIFs (fixing tab switching so selecting **GIFs** or **Stickers** keeps the popover open), inline OpenVerse threaded replies, and chat-only community defaults.
- **Live badges, theme dropdowns & Pakka identity:** Exact unseen counts across Alerts, Activity logs, Tickets, and channels; sidebar and Preferences theme dropdowns with purchased Rewards Shop collections (including Game Palettes and Mood & Atmosphere); `PakkaOfficial` restored under `Bot` above `Admin` in the Members sidebar, shown simply as **Pakka** in the Friends list with official protections and `@PakkaOfficial` profile details.
- **Staff inspection, ticket attachments & T3 Code bridge:** Staff profile inspection and moderation actions, inline ticket attachment previews and authenticated downloads, and native T3 Code thread creation with attachment forwarding.
- **Phase 1 reliability, security & mobile UX fixes:** Duplicate `LiveSocket` handler guard, offline-safe sign-out and cache clearing, paused polling while live socket is connected, preserved history on background refresh, DM reload spinner fix, voice mic/WebSocket teardown, updater downgrade rejection and exact GitHub host allowlist, packaged dev-override guards, HTTPS-only external links with dedicated `open-t3-thread` IPC, dev-only `localhost` CSP and tree-shaken demo mode, spoofed link host disclosure, sanitized shop theme colors and allowlisted media previews, pref byte limits, touch-visible message actions, responsive mobile Preferences, `openpak://` deep links, and per-channel drafts.
- **All-platform packages:** Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), shared web bundle, signed Android APK (`versionCode` `14200`, plus `app-<abi>-release.apk` aliases for in-place upgrades), and unsigned arm64 iOS `.ipa`.

[App guide](https://docs.openpak.org/players/app/) · [Desktop updates](https://docs.openpak.org/players/friends/#desktop-release-updates)

## v0.41.0 — 2026-12-18

**OpenPak Community v0.41.0** ships across desktop, web, **Android**, and **iOS** with built-in Video guides and OpenCrossing integration.

- **Video guides (15 guides in 10 languages):** Added the built-in **Troubleshooting → Video guides** view (`openpak://guides`) featuring 15 short voiced walkthroughs with burned-in captions covering Switch Patcher setup, safe firmware updates, common error codes (`2123-0011`, `2321-4992`, `2618-0201`, `2810-1224`, `2124-3001`), OpenPak Rewards, and bug reporting, searchable by topic or error code across all 10 Community languages (`en`, `es`, `pt`, `de`, `fr`, `it`, `ja`, `ko`, `pl`, `nl`).
- **OpenCrossing integration:** Registered OpenCrossing across all seven locales, linked Animal Crossing: New Horizons, and added an in-app OpenCrossing designs browser for Custom Designs, Dream Islands, and Happy Home Network listings.
- **All-platform packages:** Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), shared web bundle, signed Android APK (`versionCode` `14100`, plus `app-<abi>-release.apk` aliases for in-place upgrades), and unsigned arm64 iOS `.ipa`.

[App guide](https://docs.openpak.org/players/app/) · [Desktop updates](https://docs.openpak.org/players/friends/#desktop-release-updates)

## v0.40.0 — 2026-12-17

**OpenPak Community v0.40.0** ships across desktop, web, **Android**, and **iOS** with categorized Rewards Shop browsing, cross-device channel sync, unread message count badges, and streamlined game presence.

- **Categorized Rewards shop & per-game shelves:** Top-level **Profile & App** (`Badges`, `Profile Icons`, `Themes`) and **Games** categories (with each game such as `Don't Starve Together`, `Fall Guys`, and `Stumble Guys` as its own top-level category), subcategory drill-downs (icon packs, theme collections, game item slots, and 16 DST thematic collections), rarity chips, 24-per-page pagination, breadcrumb navigation, and live search/affordable filters.
- **Cross-device channel sync & subscriber rosters:** Added game and platform channels sync via `PUT /me/community/channels` across desktop, mobile, and web, and game/platform channels filter their member list to channel subscribers plus staff.
- **Unread count badges & white active highlight:** Channels, DMs, Updates, OpenVerse communities, and Staff show exact numeric unread message count badges (`1`–`99+`) and highlight in crisp white (with high-contrast light-theme support).
- **Streamlined Members sidebar & rich game presence:** Online rows show icon-free `Game (Console/Emulator)` labels (including `LemoNX`) linking directly to each game's OpenVerse channel, rich-presence visibility includes an opt-out under **Preferences → Privacy & Presence**, and the redundant top `Activity` card list is removed.
- **All-platform packages:** Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), shared web bundle, signed Android APK (`versionCode` `14000`), and unsigned arm64 iOS `.ipa`.

[App guide](https://docs.openpak.org/players/app/) · [Desktop updates](https://docs.openpak.org/players/friends/#desktop-release-updates)

## v0.39.0 — 2026-12-16

**OpenPak Community** now unifies desktop, web, **Android**, and **iOS** on one React and TypeScript frontend via Electron and Capacitor, replacing the Flutter Android release while preserving in-place upgrades.

- **Unified mobile app (Android & iOS):** Capacitor wraps the shared React/TypeScript frontend with native dark status bars, safe-area insets, a 5-tab mobile bottom bar (`Friends`, `DMs`, `Lobbies`, `Saves`, `Menu`), horizontally scrollable filter tabs, tactile haptics, `openpak://` deep links, Android hardware back navigation, native HTTP bridging, and WebRTC mic/camera voice permissions.
- **Seamless Android upgrade:** Signed with the existing OpenPak release key under `org.openpak.openpak` with `versionCode` `13900`, so installed Flutter Android builds update cleanly in place.
- **Sideloadable iOS build:** Unsigned arm64 `.ipa` (`openpak-community-0.39.0-ios-unsigned.ipa`) is now included in releases alongside the PWA manifest (`manifest.webmanifest`) for Safari Home Screen install.
- **Desktop & Web:** Continues shipping Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe`, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), and the shared web bundle.
- **Members sidebar & live console/emulator presence:** Role-grouped online and offline members (`Admin`, `Developer`, `Moderator`, `Online`, `Offline`), an `Activity` section for live players on OpenPak, Discord-style profile popovers, a topbar toggle for the members list, and live console/emulator presence across Switch, Harbor, Wii U/Quay, 3DS/Azahar, Wii/Marina, DS, PS3/Pier, PS4, PS5, Xbox, and Xbox 360.
- **Lobbies & game theming:** Pure-CSS game-themed lobby cards with seat-occupancy bars, clean emulator tags (`Harbor · linux`) without conflicting hardware badges, console-menu presence, and staff full-room inspection (preserving regular-member privacy).
- **Detailed Games & sidebar controls:** Feature-progress cards with completion rings and checklists in `Games` and OpenVerse communities, non-multiplayer titles hidden from voting, collapsible sidebar sections beyond `Main`, non-duplicate game/platform add pickers, and one-click removal from the sidebar or open channel.
- **Rewards, badges, avatars & shop themes:** Multi-column visual Rewards shop layout, immediate equipped-badge synchronization, live app integration for purchasable shop themes, and a unified avatar picker combining refreshed standard avatars with purchased shop profile icons.
- **Cloud Saves & Support:** Redesigned Saves screen with provider buttons including pCloud and Nextcloud, hiding the connect button once Google Drive is linked, masking Google account email behind `Google Drive connected`, Support Tickets naming, and expanded multilingual OpenVerse/help channels.

[App guide](https://docs.openpak.org/players/app/) · [Desktop updates](https://docs.openpak.org/players/friends/#desktop-release-updates)

## v0.38.0 — 2026-12-16

**OpenPak Community** desktop now ships as an independent Electron application with a shared web frontend, replacing the earlier Flutter desktop packages while keeping the signed Android companion APKs.

- **Messaging and social**: Real-time channels, DMs, private groups, replies, threads, reactions, mentions, attachments, search overlay, and Friends (`All`, `Online`, `Pending`, `Invitations`, `Blocked`) with interactive profile popovers and rich game presence.
- **Native OpenVerse**: Browse and subscribe to OpenVerse game communities inside the app with inline screenshots, drawings, videos, spoiler toggles, reactions, lightbox viewing, and media uploads.
- **Lobbies, Games, Calendar and Updates**: Live console player counts and server-reported lobbies, compatibility directory with voting, full monthly Calendar with day/event details and reminders, official Pakka Updates feed, and live service Status.
- **Account and companion parity**: Cloud saves with storage provider connections, Rewards, missions, shop, play activity, PS3 trophies, parental controls editor, console links, two-factor authentication, and six interface languages (English, Deutsch, Español, Français, Italiano, Português).
- **Voice, Support and Staff**: WebRTC voice rooms with mute, deafen, device selection, push-to-talk, video and screen sharing; private support tickets, `#suggestions` forum, `#bugs` ticket reports, and role-gated Staff tools.
- **Desktop packages**: Linux x64/ARM64 (`.AppImage`, `.deb`, `.tar.gz`), Windows x64/ARM64 (`.exe` installer, `.zip`), macOS Intel/Apple Silicon (`.dmg`, `.zip`), and the shared web bundle (`.tar.gz`), with SHA-256 verified automatic updates in **Preferences → App updates**.
- **Android**: Signed split-ABI APKs (`arm64-v8a`, `armeabi-v7a`, `x86_64`) continue to update over earlier signed Android releases.

[App guide](https://docs.openpak.org/players/app/) · [Desktop updates](https://docs.openpak.org/players/friends/#desktop-release-updates)

## v0.37.1 — 2026-12-15

**OpenPak Community Alpha** · Lobbies

- Choose **Community groups → Host lobby** to search the full game catalogue or browse by console. Pick a game, optionally add a mode and set your group size.
- Group cards show cover art when available, the console, occupied slots and host. Players appear by handle when allowed. Account ID fragments are no longer displayed.
- In **Game servers**, restricted rooms show anonymous occupancy only. Their identities, codes and join controls stay hidden. Community groups are for coordinating play and do not start a match.

[Hosting and updates](https://docs.openpak.org/players/friends/)

## v0.37.0 — 2026-12-15

**OpenPak Community Alpha** is open for testing. Sign in with your OpenPak account. Community chat requires an active, unsupervised adult account.

- Meet friends in DMs, groups and voice rooms. Share screenshots, follow OpenVerse communities and check public game lobbies.
- Find events in Calendar, report online play results and read Pakka announcements in Updates.
- Get help through private tickets. Public support replies appear as Pakka.
- Windows and Linux users can choose x64 or ARM64. The macOS package is universal. Extract the complete ZIP and open the top-level application. It automatically checks GitHub Releases and applies verified updates when you restart. Earlier pilot installations need a one-time switch to the new package.
- Android users can update with the signed APK for their device. Most phones use arm64-v8a. A test APK signed with a temporary key cannot be upgraded in place with a release key.
- Desktop builds are unsigned by a publisher and macOS is not notarized. This alpha has no installable iOS build. Some games report activity without reporting rooms.

[Setup and update guide](https://docs.openpak.org/players/friends/#desktop-release-updates)

## v0.36.2 — 2026-12-14

- Reward claims respect the server cooldown. The app keeps the current balance visible and waits for you to retry.

## v0.36.1 — 2026-12-14

- The Android release stopped before publication because its release notes were missing.

## v0.36.0 — 2026-12-14

- Check online friends, invitations, recent play and storage on Home. Revisit a tab to refresh it.
- Read a limited offline copy of profile, friend and game names and recent play.
- Scan Wii and DS linking codes from QR images and open account, game and invitation shortcuts.
- Improve small-screen navigation, localize permission prompts and update the Pakka mascot.
- Add optional notification support for configured builds. Public push delivery and TestFlight remain unavailable.

## v0.35.3 — 2026-12-14

- Match the website’s sign-in header, selected tab, navigation surfaces and focused fields in light and dark mode.
- Explain which letters and digits work in handles and translate storage guidance on Account and signup.
- Retry pending Nextcloud approval without restarting login, and show setup prompts in your language.

## v0.35.2 — 2026-12-14

- Check pending Nextcloud approval again without starting a new login.
- Localize Nextcloud setup, handle requirements and account error messages.
- Show a cloud storage hint that works with any enabled provider.

## v0.35.1 — 2026-12-13

- OpenPak has a new launcher icon and light and dark themes in jade and navy.
- Account and Support now open without checking for Pakka. You can still submit help requests from Support.
- Cloud saves support Dropbox, pCloud and Nextcloud on servers that offer them. The app keeps one drive active during transfers.

## v0.34.1 — 2026-12-11
- Clean post-purge release rebuilding Android release APKs from the rewritten repository history.

## v0.34.0 — 2026-12-03
- New OpenPak Signal Pak logo (Cobalt & Aqua) and dedicated mobile app launcher icons (Android adaptive v26 + legacy mipmaps, opaque iOS AppIcon set, and light/dark Android launch splash screens).
- Updated Pakka assistant mark to the new Cobalt & Aqua squircle icon.
- Refreshed light and dark themes (`lib/theme.dart`) in lockstep with openpak.org: cool titanium-slate light surfaces, deep midnight-slate dark surfaces with crisp card hairlines, Cobalt accents, Aqua selection cursor, and themed snackbars, switches, and progress indicators.

## v0.33.1 — 2026-11-29
- Public Alpha contract alignment (`ALPHA-24`):
  - Fixed Android version/build-number mismatch (`pubspec.yaml` `0.33.1+53`, `crash_reports.dart` `0.33.1`) and added a release workflow guard verifying `pubspec.yaml` matches the git tag.
  - Fixed BYOS storage dialog (`onChanged` on input fields, HTTP `422 storage_test_failed` detail display, `harbor` → `Switch` mapping) and updated `savesNone` copy across all 7 locales.
  - Mapped `wfc_code_unknown`, `wfc_link_failed`, `wfc_choose_console`, `too_large`, and HTTP `410`/`413` errors across all 7 locales; labeled chat polling / iOS availability in `README.md`.

## v0.33.0 — 2026-11-06
- Rewards: game items are one shelf per game with the game's icon and name; the Shop filter has a chip per game.

## v0.32.0 — 2026-11-05

- Wii/DS link-first (prds#139): "Link a Wii or DS" takes the code the console shows when it is refused online (the 5-digit error code 24000-29999, or Mario Kart Wii's 8-character code) plus an optional in-game name, needed with a 5-digit code when the phone is not on the console's network. Friend codes are no longer accepted.
- Several Wii and DS consoles can be linked; each is its own row ("Wii", "Nintendo DS") with its own unlink, and "Link a Wii or DS" stays offered.

## v0.31.0 — 2026-11-05

- Rewards: game cosmetics ("Game items", card #141) show the game's own title art and the game and console instead of an Equip button (the game equips them). The website serves the art; nothing is listed until an item is deliverable.

## v0.30.0 — 2026-11-04
- Fix: the v0.28.0 and v0.29.0 Android builds failed (file_picker 11 skips the Kotlin plugin under AGP 9 with `android.builtInKotlin=false`, so its plugin class was missing); `file_picker` is pinned to ^10.3.10. Neither was released, so this carries its Help-ticket attachments: any file up to 10 MB (card prds#94).
- Link a Wii or DS: the field now reads "Friend code or the code your Wii shows" (all locales) with the hint `XXXX-XXXX`; the help text names the 8-character code Mario Kart Wii shows in its Wi-Fi menu message. The code goes in the same `friend_code` field of `POST /me/links/wfc`, which the server (website v0.91.0) tells apart from a friend code (card prds#98).

## v0.29.0 — 2026-11-04

- Console marks: refreshed from the website's set (`assets/consoles`). Near-neutral wordmarks in the dark files are lifted to 7:1 and coloured fills to 4.5:1 against the dark tile, and the light files darken the Wii U blue, Wii greys and Xbox 360 greens, so no mark is dim now that none sits on a white chip. The marks were already drawn on the theme tile and picked by `Theme.of(context).brightness`.
- PS4 and PS5 marks added (`consoleAsset`).

## v0.28.0 — 2026-11-04
- Help tickets (new request and replies) take any file up to 10 MB, like the website, through the system file picker (`file_picker`) instead of the gallery picker. Pictures keep a thumbnail preview; other files show an icon, name and size. A file over 10 MB is refused on the device with "That file is larger than 10 MB. Choose a smaller one." before any upload. The upload goes to the same ticket endpoints (the server keeps any type). The button now reads "Attach a file" in all six languages. Card prds#94.

## v0.27.0 — 2026-11-04
- Rankings: the hub lists every game that has rankings, by console, with scored games first. A game nobody has scored in says "No scores yet — be the first" and names its boards; its Rankings tab shows the same empty state. Reads `has_scores`, `board_names` (`/rankings`) and `no_scores` (`/companion/titles/{slug}/rankings`); an older server still works.

## v0.26.0 — 2026-11-03

- Account → Linked platforms has a Wii U / 3DS sign-in row: it names the Network ID to type on the console and says the
  OpenPak password is the console password (signing in to the app or website keeps it in step). Only when the OpenPak
  password cannot be typed on a Wii U does it offer a separate console password (asks for the OpenPak password, and a
  code with two-factor authentication). Uses `GET`/`POST /api/v1/me/wiiu/console-password`.

## v0.25.4 — 2026-11-03

- Re-release of 0.25.3, whose build stopped because the app's own version string was not bumped.

## v0.25.3 — 2026-11-03

- The "Downloading the update…" title stays on one line on narrow phones (it wrapped on the ROG 3); dialog
  titles across the app use a smaller 18 sp heading instead of Material's 24 sp.

## v0.25.2 — 2026-11-03

- **Profile pictures everywhere.** Friends, requests, blocked, invitation senders, chat conversations and voice-room members show the account's picture (the website API now sends `avatar_url` on all of them).
- **Game pictures.** Titles are a grid of tiles with the game's art (Switch icon or cover tile, from the website's own rule), the game page shows it in its header, and a game without art shows its console's mark on a quiet tile, never a broken image.
- **Rewards are easy to find.** A Rewards card sits directly under the profile on Account (balance, how many rewards are ready, or the mission being worked on, with its art) and opens Rewards; the Account tab shows a count badge when rewards are ready to claim.
- Needs website v0.80.2.

## v0.25.1 — 2026-11-03

- Linked platforms: Wii U and 3DS console accounts are listed (not unlinkable, as on the website); the unlink action is a short "Unlink" / "Trennen" on every row, so nothing wraps or clips in any language.
- Signed-in devices mark "This device"; the error-report setting no longer breaks mid-word in German.
- Game pages: "OpenVerse community" button, by the website's rule (live and beta titles).
- Rewards: the tab strip is one row that scrolls sideways.
- Region node form: labels sit above their fields and wrap, never cut off.
- Profile card: long names take at most two lines; the email has its own line.
- Needs website v0.80.1.

## v0.25.0 — 2026-11-03

- **Parity with openpak.org.** Everything personal lives in the Account area, grouped as cards (Play, Explore, Help and community), so the bottom bar stays at five.
- **Rewards:** header with balance and today's play points, Missions (cards with art, ladders as tiles, claim), Recent points cards, Shop (unowned items only, "Coming soon" cards, confirm-to-buy), My items (equip), Settings. The equipped theme re-themes the whole app; Preview shows a bar with Buy/Equip/Stop. The equipped badge and profile icon show on the profile card.
- **Trophies, Play activity and Rankings** (hub and boards). On each game: Overview, Rankings, My stats and Trades tabs, shown only when they have data, and an "Open <site>" button for OpenVerse, OpenKart, OpenSplat and OpenMaker. A Sites page lists them.
- **Help** tickets (open, thread, reply, picture attachments) and **Run a region node** (requirements, applications, reply, waitlist, application form).
- **Discord** row in Linked platforms, hidden while the server has no Discord credentials; linking opens the website.
- Profile motto and bio; South Korea in the country list.
- Needs website v0.80.0 (`/api/v1/me/rewards`, `/me/discord`, `/me/operator`).

## v0.24.0 — 2026-11-02

- **Pakka, the OpenPak assistant.** A chat with Pakka, our AI assistant, for setup, connection
  problems and your account, under Account. Replies stream in as they are written, with a
  "Pakka is typing" / "Looking that up" state; chats are kept in a history where each can be
  deleted, and are removed after 30 days. Before the first message a data-use notice must be
  accepted (it stays under "Data use", where consent can be withdrawn); Pakka runs on a Meta AI
  model, so chats are sent to Meta under Meta's terms. Pakka is for players aged 18 and over: the
  entry is hidden on child, supervised, under-18 and unknown-age accounts, and whenever the
  server cannot say. A "Need a person? Open a support ticket" button is always at hand.

## v0.23.0 — 2026-11-01

- **Update prompt.** On start, once per app session, the app asks GitHub for the latest
  `openpak/app` release. When it is newer, a dialog shows the version and the release notes with
  Update and Later; Later is not asked again until the next start. On Android, Update downloads
  the APK for the phone's ABI, checks its size and SHA-256 against the release, and hands it to the
  system installer (needs "install unknown apps" allowed for OpenPak; the settings page opens when
  it is not). Elsewhere Update opens the release page. A network failure shows nothing.
- v0.21.0 and v0.22.0 below were never tagged; they ship in this release. The release workflow
  now publishes this CHANGELOG section as the release notes.

## v0.22.0 — shipped in v0.23.0

- **Turnstile on signup and the reset mail**, as on the website. The app asks
  `GET /api/v1/auth/config` whether Turnstile is on; if so, a "Quick check" dialog shows
  openpak.org's `/turnstile-widget` page in a webview (`webview_flutter`) and the token comes back
  over the `OpenPakTurnstile` JavaScript channel, then goes with `POST /register` or
  `/password/forgot` as `turnstile_token`. A failed, expired or unloadable check can be retried;
  Cancel sends nothing. Where no webview exists the website's own form opens in the browser. A
  server without the endpoint, or with Turnstile off, works as before. `turnstile_failed` and
  `turnstile_unavailable` are translated.
- **Restore a deleted account.** Signing in to an account in its 30-day grace period (409
  `account_deletion_pending`) shows "Your account is scheduled for deletion on <date>. Restore
  it?". Restore calls `POST /api/v1/token/restore` and signs in (a two-factor account then asks
  for its code); Cancel goes back to the form and leaves the account to be deleted. A grace period
  that has run out (`account_erasure_started`) says so.
- New strings in all seven languages.

## v0.21.0 — shipped in v0.23.0

- Signup asks for a date of birth, picked from a calendar, and sends it as `birthday` (YYYY-MM-DD).
  Under 16 the dialog says so and Create stays off; the server's age and date refusals are shown
  in the app's language.
- The `in-development` status reads "In development" (Xbox, Xbox 360 and PS3 features).

## v0.20.0 — 2026-10-18

- Signup now requires a permanent handle, with a separate editable account name.
- Friend lookup uses the unified handle; retired OP codes are removed from the app.
- Numeric console friend codes remain separate. Handle validation errors now explain the shared rules.
- Signed APKs published; release tests passed.

## v0.19.0 — 2026-10-09

- **The console system UI look, as on openpak.org v0.69.0.** Console-shell grey with white tiles (charcoal in dark mode), flat colours with no gradients, and sentence-case labels. Headings, labels and buttons use M PLUS Rounded 1c, bundled under `assets/fonts` (OFL, subset to Latin, Greek and Cyrillic).
- The cyan selection cursor marks the current tab in the bottom bar, and appears on a tappable row when it is hovered or focused. It breathes unless animations are turned off.
- The account page's profile is a flat tile with no cover, and the avatar is a flat accent circle.

## v0.18.0 — 2026-09-27

- **A console can be named**, so two under one account can be told apart: Rename in the console
  screen's app bar opens a field of up to 32 characters (`PUT /me/parental-controls/{moonID}/name`).
  It is prefilled only with a name the parent chose, and Save stays off until the name changes;
  empty goes back to the default. A refused name is shown on the field. The name stays on OpenPak
  and never goes to the console, so there is nothing to wait for. No second unlock: a name is not
  a secret, and the screen is already behind the phone's lock.
- The list and the console screen show the server's name for a console: the parent's, else one
  made from its serial number, else "Console". The status panel adds the serial number and system
  version, small, where the server has them.
- A console that has just paired without a name is offered one, once, in a snackbar with Rename.
- **Play activity says who played.** Under each title, one short line per user with their small
  picture (the Players section's) and their minutes, most first; a user since deleted from the
  console reads "A user no longer on this console", and time played with no user selected is its own
  line when there is any. From a server without the per-user split, titles show as before.
- Needs the website's naming route and the list's `named`, `serial_number` and `firmware`; an older
  website leaves them out and the screens read as before.

## v0.17.0 — 2026-09-27

- **Change restrictions**, from a console's screen. The level (None, Children, Young teens, Older
  teens, Custom); under Custom the age limit, rating system, communication, posting to social
  media and VR; the play timer, the same every day or different each day, each day with its
  limit (0–360 minutes) and bedtime alarm; and what happens when time is up. Only what the
  console's own parse table types, with its own bounds, checked in the form. A save sends back the
  whole document as it was served with only the changed parts replaced, so per-title exceptions,
  always-allowed titles and anything the form does not show go back untouched. A refusal from the
  server is shown on the field it names. After a save the console reads "Waiting for the console"
  until its receipt names the new document, never "applied", with how it picks changes up: the
  Update settings button in its Parental Controls, or its own timer.
- **Change PIN**, beside Show PIN: four digits, typed twice, on the number pad, and only after the
  phone's own unlock again (or the OpenPak password where the device has none). Afterwards the
  new PIN is the one shown, and the screen says the old one keeps working on the console until it
  syncs. Never written to the phone or logged.
- **Remove console**, after a confirmation that says the console itself stays linked until it is
  unlinked there with the PIN.
- **Play activity**: the last seven days, the console's time used per day and each title's time
  under it (by name, or by title id where there is none). One line when nothing was recorded.
- **Fixed: a console's screen, and the locked screen, started under the app bar**, so the top of
  the first panel (the last-synced time) could never be scrolled into view. Their padding was read
  from above the Scaffold, where only the status bar counts, instead of from its body, where the
  app bar does too. A test now opens each parental screen through the lock under a status bar and
  checks the first panel clears the bar.
- The console screen is tighter: the restrictions open the editor from any row and end in a
  Change restrictions row; the PIN panel is one row with its two actions under it. The PIN's help
  no longer says to change it on the console.
- **The parental screens are kept out of screenshots**: Android sets `FLAG_SECURE` while they are
  open (no screenshots or screen recording, a blank recent-apps picture) and clears it when they
  close; iOS covers the window whenever the app stops being active, so the app switcher shows no
  PIN. A `MethodChannel` in `MainActivity.kt` and `AppDelegate.swift`; no new dependency.
- Needs the website's `PUT …/setting`, `PUT …/pin`, `DELETE …/{moonID}` and `GET …/activity`.
  From an older website a save or a PIN change fails with its error, and activity shows as none.

## v0.16.0 — 2026-09-27

- **A console's own screen**, opened from its row: its name, whether it holds the current settings
  and when it last synced, its restrictions as the console is served them (the level; under
  Custom the age limit and rating system, communication, social posting and VR; the play timer
  when set), its players with the pictures the console uploaded, and the times a wrong PIN was
  typed on it. Read-only: nothing here changes a console yet. The row itself names the console and
  says "Up to date" or "Waiting for the console".
- **The console's PIN**, behind Show PIN. Fetched only then, never written to the phone, and gone
  again the moment the app leaves the foreground or the screen is closed.
- **Parental controls open behind the phone's own unlock**: fingerprint or face, falling back to
  its PIN, pattern or passcode (`local_auth`, the one new dependency). Back after more than 60
  seconds in the background, the parental screens close and ask again. A phone with no screen lock
  cannot open them and says how to set one. Where a device has no unlock of its own to ask, the
  OpenPak password stands in (`POST /me/parental-controls/unlock`).
- A console that unlinks drops off the list; one that does so while its screen is open closes it
  with a short message.
- Android: the activity is a `FlutterFragmentActivity` and the themes AppCompat, as the biometric
  prompt needs; `USE_BIOMETRIC`. iOS: `NSFaceIDUsageDescription`.
- Needs the website's phase A fields on `/me/parental-controls`; from an older website the rows
  keep their v0.15.0 pill and a console's screen shows only what was sent.

## v0.15.0 — 2026-09-26

- **Parental controls**, on the Account tab. Nintendo's parent surface is a separate smartphone
  app talking to the console's own API; this is ours. It mints the code to type in the console's
  *System Settings → Parental Controls → Use smartphone app*, shows it large enough to read off a
  phone while typing on a console, copies it on a tap, and lists the consoles this account
  manages. In all seven languages.
- It needs the server side to pair: nx-baas v0.34.0 holds the device records and the website
  route that reaches them is not deployed yet, so until both are live the screen answers "not
  available on this deployment". Nothing on a console changes either way — the PIN and the limits
  are applied by the console itself and keep working offline.
- No restriction editor yet: the console-facing sync is still being brought up, and an editor
  whose changes reached no console would lie about what it had done.
- CI gained a dispatch-only `check` job (`pub get`, `analyze`, `test`), so the app can be compiled
  without tagging and publishing a release.

## v0.14.1 — 2026-09-24

- v0.14.0 with the crash reports' version constant bumped too; v0.14.0's release stopped at that
  test and published nothing.

## v0.14.0 — 2026-09-24

- **Add a friend by Wii U NNID or by email.** The add-friend dialog lists both, typed as they are
  (no code formatting). By email the answer never says whether the address has an account
  (website v0.57.0).
- **Your email is among your friend codes** on the Account tab, with a copy button.
- **Console logos from Wikimedia Commons**, the website's (v0.56.2) byte for byte: Switch, 3DS,
  DS, Wii, Wii U, PS3, PSP, Vita and Xbox 360, each with a dark copy that lightens what is too
  dark and a light copy that darkens what is too faint. A test fails if they drift from the
  website's.
- The marks are 3:2 wordmarks, so they are drawn wider: 42x28 on title rows, 30x20 on the
  friend's platform pill, 44x29 in the saves card, and inside the label of the console filter
  chips (the chip's avatar box is square and trips Flutter's layout when widened).

## v0.13.1 — 2026-09-24

German, French and large accessibility text, checked on every screen at 100, 130 and 200%.

- **Account no longer goes blank with large text.** A row's button (Send the link again, Revoke,
  Turn off, the crash-report choice) could take the whole row, which a list tile refuses; they
  are capped at 40% of the width now and their labels wrap.
- **Tab bar** labels stop growing at 1.15× so "Einladungen" and "Sauvegardes" no longer break
  mid-word; the rest of the app scales in full.
- **Decline and Accept** go onto two lines when they do not fit side by side.
- **Section headings** wrap instead of pushing their count off screen; friend codes stay on one
  line and shrink rather than splitting; the country and code-type dropdowns ellipsize.
- **Titles**: the Titles/Network toggle drops its icons, as the site's; a status dot sits in an
  icon-sized box, as a chip expects.

## v0.13.0 — 2026-09-24

The last of the website's redesign: what the approved mockup has that the app did not.

- **Account** has the site's dashboard shapes: three stat cards under the profile (friends and how
  many are online, consoles linked, requests), a **Confirmed** badge beside the address, incoming
  friend requests in their own card with Decline and Accept, and a section nav under the header
  (Overview, Requests, Linked, Security, Signed in) that scrolls to each.
- **Glass**, as the site's header and tab bar: pages scroll under both, blurred; the tab bar has
  the site's hairline on top.
- **Titles**: the status chips carry each state's colour dot (so they double as the legend) and the
  list says how many it shows. **Online now** is one card of live rows, a dot that pulses while
  anyone is on (still when the system asks for less motion).
- **Saves**: the allowance meter is the site's, 4px indigo-to-violet (amber near full).
- Friend requests on Friends use the same outline Decline and primary Accept.
- The voice call's Mute button is red again when muted; the primary gradient had painted over it.

## v0.12.1 — 2026-09-24

The rest of the redesign, checked screen by screen.

- **Rows with actions** (friends, requests, blocked, invitations) put the name over its pill and the
  buttons on a line of their own, as the site's rows do; at phone width a friend's name and game
  were cut to a few letters.
- **Invitations** name the game from the catalog, as Friends does, instead of showing its title id.
- **Chats** sit in one card, like every other list.
- **Account details** drops its friend-code panel: the Account card above it lists every code.
- The last hard-coded greys on Titles use the palette's muted colour.

## v0.12.0 — 2026-09-23

The website's redesign (website v0.54.0), in the app: one product again.

- **Palette** from `website/web/src/input.css`: a greyer page with white cards in light, near-black
  with lifted cards in dark; the same indigo, green, amber and red.
- **Beta is indigo** (`RowState.beta`), as on the site: it runs, so it is no longer amber. `open`
  reads as amber, `active` green and `banned` red, like the site's `badgeClass`.
- **Pill buttons**, the primary one with the site's indigo gradient; 16px cards with a soft shadow,
  12px fields with an accent focus border, 20px dialogs and sheets, floating snackbars.
- **Tab bar** like the site's: glass, no pill behind the active tab, accent icon and label.
- **Account** opens with the site's profile card: gradient cover, avatar in a ring, the friend code
  in a well with its own copy button.
- **Titles** filter with chips instead of dropdowns: a row of statuses and a row of consoles (with
  their logos), the chosen one inverted.
- A blank avatar is the site's pink-to-violet gradient; screens have 20px side margins.
- **Friend codes** (website v0.55.1): the Account card lists every code you can be added by, from
  `/me`'s `friend_codes` in the site's order: OpenPak (OP-XXXX-XXXX), Switch, Wii U NNID once
  published, 3DS; each with a copy button. An older server still shows OpenPak and Switch. **Add friend** is the
  site's dialog: pick OpenPak, Switch or 3DS, and the field shapes what you type to that code
  (`fitFriendCode`, the same rules as the site's `data-friend-form`); the request carries `kind`.
- Invitations no longer trips a debug assertion on load (`setState` was handed a Future).

## v0.11.2 — 2026-09-23

- Voice chat no longer crashes the moment a second person joins: the app now declares the
  network-state permissions WebRTC needs once a peer connection exists.

## v0.11.1 — 2026-09-23

- The version the app reports in crash reports is its own again (it still said 0.9.0), which
  also unblocks the release build v0.11.0 failed on.

## v0.11.0 — 2026-09-23

Voice chat, the way Nintendo's worked: the game's lobby screen on the TV sends you to
the phone, and the phone carries the voice (website v0.53.0).

- Friends → the headset button opens **Voice chat**. It finds the room of the game you
  are in by itself (the matchmaking room, e.g. a Splatoon 2 Private or League Battle)
  and lists who is in it and who is already talking; or join a room by its six-character
  code (shown on the TV, or made here with "Create a room") to talk outside a game.
- In the call: everyone connected, a green ring on whoever is speaking, mute, loudspeaker
  and leave. Audio is WebRTC phone to phone (full mesh, eight to a room), relayed through
  OpenPak's TURN server when two phones cannot reach each other.
- Microphone permission on Android (`RECORD_AUDIO`, asked the first time you join) and
  iOS (`NSMicrophoneUsageDescription`). New dependency `flutter_webrtc`.
- Talking needs the app open: Android stops giving the microphone to an app in the
  background, and there is no foreground service yet.
- All new strings in every language the app speaks.

## v0.10.0 — 2026-09-23

- **Crash reports, sent only with consent.** Unhandled errors are kept (the last five) and
  offered in a dialog: Send, Don't send, Always send, Never send; the answer can be changed on
  the Account page. Reports go to `POST /api/v1/crash-reports`; a failed send stays for next
  time. No new dependency.

## v0.9.0 — 2026-09-23

Friends say where each friend is playing (website presence `platform`, `client`,
`label`, `title_name`):

- The pill reads "Mario Kart 8 Deluxe on Ryujinx", "Playing on Cemu" when the game
  has no name, and "Online on Switch" outside a game; offline is unchanged.
- The friend's detail shows the platform with a chip for the client (the console's
  mark and "Ryujinx", "Eden", "Citron", "Cemu", "Azahar", "Switch", "Wii U", "3DS").
- The game's name comes from the website first, then the catalog.
- An older server without those fields: the pill is what it was (the game, the
  platform and "In a game", or "Online").
- Friends show their profile pictures.

## v0.8.1 — 2026-09-20

- Friends: the game's name, and a row that opens.

## v0.8.0 — 2026-09-19

The app speaks German, French, Brazilian Portuguese, Italian and Spanish, like website
v0.47.0.

- Languages: every string lives in `lib/l10n/app_*.arb` (Flutter gen-l10n); the app
  follows the phone's language. The translations reuse the website's reviewed wording
  where the English matches, and the shared glossary (`website/docs/glossary.md`)
  elsewhere; `pt` gets the Brazilian text.
- API errors are shown by their stable `code` (website v0.47.0), in the app's language;
  unknown codes fall back by HTTP status.
- Every API call sends `Accept-Language`, so account emails follow the app's language.
- Dates in the locale's own format.

## v0.7.0 — 2026-09-19

Parity with the website (v0.46.0):

- Sign in: a code step for two-factor accounts (authenticator or recovery code)
- Account: email confirmed or not, with the link sent again; change the email
- Account: two-factor set up (key to copy or open in an authenticator app, the
  consoles warning, recovery codes shown once) and turned off
- Account: delete the account, asked twice, then signed out
- Friends: decline a request beside Accept; the accounts you blocked, with Unblock
- Titles: the latest news on top, opened in full with a tap
- Saves: "Move my saves here" in the website's words

## v0.6.17 — 2026-09-19

- Saves in alphabetical order, as on the website
- Friends: a block can be undone from its notice
- Titles: who is online now, per console network
- Sign in: create an account, and a reset mail for a forgotten password
- Account: change the password, link a Wii or DS by friend code, unlink a console
- Avatar: upload a photo from the gallery
- Chat: messages with friends, a conversation list, and a thread per friend

## v0.6.16 — 2026-09-18

- Saves: each game shows its name and icon; a version dropdown restores, and download
  (to the share sheet) and delete sit beside it, as on the website

## v0.6.15 — 2026-09-18

- Saves: the website's page — usage meter, the saves by game with icon, console and
  conflict badge, search and console filter, then your own storage
- WD-0: linked consoles render as platform names [fdc7f7b]


## v0.6.14 — 2026-09-11

- Titles: tests follow the Request-a-game sheet; plain empty state inside the list.

## v0.6.13 — 2026-09-11



## v0.6.12 — 2026-09-11



## v0.6.11 — 2026-09-11



## v0.6.10 — 2026-09-10



## v0.6.9 — 2026-09-10



## v0.6.8 — 2026-09-10



## v0.6.7 — 2026-09-10



## v0.6.6 — 2026-09-10



## v0.6.5 — 2026-09-10



## v0.6.4 — 2026-09-10



## v0.6.3 — 2026-09-10



## v0.6.2 — 2026-09-10



## v0.6.1 — 2026-09-10



## v0.6.0 — 2026-09-10



## v0.5.1 — 2026-09-10



## v0.5.0 — 2026-09-10



## v0.4.1 — 2026-09-08



## v0.4.0 — 2026-09-08



## v0.3.0 — 2026-09-08



## v0.2.1 — 2026-09-08



## v0.2.0 — 2026-09-08



## v0.1.1 — 2026-09-08



## v0.1.0 — 2026-09-08



## v0.1.0 — 2026-09-08

- Record the toolchain, including the JDK the Android build actually needs [249bd64]
- Sign in, friends with presence, and an invitations inbox [99b2f68]

