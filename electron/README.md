# OpenPak Community — Electron Desktop & Web Application

Native-feeling Electron desktop client and shared React + TypeScript + Vite web application for OpenPak Community, backed directly by the OpenPak Go services (`https://openpak.org/api/v1/*`, `/api/v1/me/live`, `/api/v1/me/voice/ws`).

The Flutter mobile app (`../lib`) and the operational Sharkord SDK v2 plugin (`plugin/` + `src/Plugin.tsx`) remain intact in this repository.

## Staff access

Companion Account and the Community sidebar link eligible accounts to
[OpenPak Staff](https://staff.openpak.org/) for separate two-factor sign-in.
The default build excludes StaffView. Set `VITE_LEGACY_STAFF=true` at build
time to restore the older embedded staff features described below.
Player support tickets stay in the shared client.

## Connection status and mobile checks

The shared header shows device connectivity and the live update connection.
The offline event takes priority over socket state. Reconnecting means the
device is online but the live stream has not opened yet or has disconnected.

Run the **Community mobile smoke tests** workflow on the target commit to
build the direct Android debug APK and iPhone simulator app. The workflow
checks that the email field appears using Android accessibility and iOS
screen text recognition. It requires no credentials and publishes no builds.

Use Node 22.12 or later in the Node 22 series. The npm overrides keep the
Electron packaging and Capacitor tools on patched archive, glob matching
and version parsing dependencies. Check changes with `npm ci`, `npm audit`,
`npm run pack:dir` and both mobile builds.

## Session recovery and message drafts

Startup retries a failed account request every 15 seconds, on reconnect or on demand.
Only a 401 for the request’s current bearer token triggers automatic sign-out.
Inbox refreshes retain the last successful DM and group lists independently.
Chat text drafts use account-scoped local storage where available and clear on
sign-out. Files, scroll positions and the outbox exist only in the running session.
A scheduled send depends on an active signed-in client and may be late after sleep.
Up to five attachments send separately. Retry reuses the original message nonce.
Send completion clears only the submitted revisions. Inbox search optionally pages
through all available private and joined group history, with up to 60 results.
The regression suite in `src/test/session_recovery.test.tsx` simulates delayed replies,
offline startup, account changes and partial inbox failures.

## Calls, notifications and game activity

Calls retry a dropped connection up to three times. Reconnection leaves video
off. Both peers need the updated media layout to switch camera and screen tracks
independently. Processing changes apply on the next call.

### Console live streaming (Switch & Harbor LAN → P2P WebRTC)

Desktop (Electron), Android (Capacitor), and iOS (Capacitor) builds include a
local-network **OPST v1** bridge (`electron/opst.ts`, `electron/consoleStream.ts`,
`android/.../ConsoleStreamPlugin.java`, `ios/.../ConsoleStreamPlugin.swift`)
that discovers Switch (`openpak-streamd`) and Harbor broadcasters over UDP
`24720`, authenticates over TCP `24721` using 6-digit PIN HMAC-SHA256
challenge-response, and forwards 720p30 H.264 Annex-B video + 48 kHz stereo
S16LE PCM audio over an authenticated loopback WebSocket (`ws://127.0.0.1`).

In the renderer (`src/platform/consoleStream.ts`, `public/console-pcm-worklet.js`,
`src/state/VoiceContext.tsx`), WebCodecs `VideoDecoder` + `AudioWorklet` produce
a `MediaStream` that publishes into the active voice room's `screen` video slot
(capped at **2 Mbps / 30 fps** and **4 concurrent viewers**) while mixing game
audio with the microphone via Web Audio `GainNode`s so muting the mic keeps game
audio live. Verify the bridge end-to-end with `npm run build:electron && node src/test/console_bridge_e2e.mjs`.

Background alerts compare per-source unread counts after the account finishes
loading. Desktop, web and mobile local alerts use the account’s Notification
details preference. The default names the source and omits message text. Type-only
mode hides names. Opt-in previews use available inbox and mention text, masking
spoilers. Group summaries with a numeric latest ID have no text to preview.
Clicks are checked against the signed-in account before navigation. Multiple
chat updates open Messages, while mixed alerts open the first listed destination.
Remote push payloads are independent of these local settings.

Android Companion opens the Community inbox with a package-scoped
`ACTION_VIEW` for `org.openpak.community` on both direct and Play builds.
The native method accepts no arguments. A missing or disabled package
falls back to the fixed HTTPS inbox at `https://community.openpak.org/channels/@me`.
No push payload, identity, login token or conversation reference is passed.
Community handles profile selection and sign-in independently.

Android remote notifications require an untracked `android/app/google-services.json`
matching the application and a configured delivery service. Opt-in registers an
FCM token with `POST /api/v1/me/push` after Android grants permission.
Companion checks both the runtime grant and the system-wide setting for
this app via NotificationManagerCompat. The latter covers Android versions
before 13, where the push plugin always reports permission granted.
Checks run on opt-in, restoration, return to the foreground and notification
taps. Concurrent foreground and tap checks share a result for the same
session. Token rotation waits for a pending check before registering.
A denial clears the saved registration. A failed permission check keeps it
for retry and ignores incoming callbacks until approval. Run
`npx vitest run src/test/mobile_notifications.test.ts` to exercise revocation,
late results during account changes and retries using simulated callbacks.
Android serializes token uploads, rotation cleanup and local preference writes.
Turning alerts off immediately stops tap handling. Explicit sign-out waits for
in-flight registration and attempts removal with `DELETE /api/v1/me/push`
before ending the session. A lost upload response triggers best-effort cleanup
of a new token. A session change cancels queued uploads and prevents cleanup
under the next player's credentials. Network failure can prevent remote removal.
iOS uses local notifications only. Android accepts
`ACTION_SEND` plain text up to 4096 characters into a selected chat draft.

Friend alerts use observed presence transitions. Recent players are friends
observed in the same public lobby this session. Lobby links open room details
for joining in game. Invitations use the community composer and one-hour calendar
exports are local. Diagnostics are opt-in, in-memory error counts with manual copy.

## Browser checks

After `npm ci`, set `CHROMIUM_PATH` if Chromium is outside `/usr/bin/chromium`.
Run `npm run test:browser` for responsive layouts, phone Preferences modal
scrolling, offline recovery, header image comparison, lobby navigation and an
8 MiB heap growth limit over 15 dialog cycles.
Set `COMMUNITY_STAGING_URL` to additionally check the HTTPS sign-in screen.
Run `npm run test:voice` for local two-way video and track replacement.
Production builds enforce a 500 KiB gzip budget for initial JavaScript, including
static dependencies. Non-English dictionaries load on demand.
Vite targets `['es2020', 'safari15']` (`cssTarget: 'safari15'`) and runs a
build-time `safari15-compat-guard` AST check (`vite.config.mts`, paired with
`src/test/ios15_compat.test.tsx`) so iOS 15.8.8 (WebKit / Safari 15.6) builds
never ship unsupported regex lookbehinds, regex `/v` flags, class static blocks,
or `AbortSignal.timeout()` / `AbortSignal.any()` calls. Use `src/utils/compat.ts`
(`createTimeoutSignal`, `cloneValue`, `mixHexColors`) instead of Safari 16+ APIs.
Keep shared modal layout rules (`.prefs-layout`, `.prefs-nav`, `.modal-body`
touch scrolling) in `src/styles/app.css` rather than lazy-loaded view
stylesheets, and size full-screen mobile modals with `100%` of the fixed
backdrop rather than `100dvh` for WebKit 15 WKWebView compatibility.

## Development & running

Use Node 22 from this directory:

```bash
npm ci
npm run check          # strict TypeScript check (renderer + Electron main/preload)
npm test               # Sharkord plugin tests + Vitest UI/integration tests
npm run dev:web        # shared web frontend on http://localhost:5173 (proxies /api to openpak.org)
npm run start:electron # compile Electron main/preload + renderer and launch desktop window
```

- Point the web dev server at a local `website` process with `OPENPAK_API_ORIGIN=http://127.0.0.1:20010 npm run dev:web`.
- Run offline UI verification against synthetic data with `http://localhost:5173/?demo=1` or `OPENPAK_DEMO=1 npm run start:electron`.
- Run Electron against Vite HMR with `VITE_DEV_SERVER_URL=http://localhost:5173 npx electron .`.

## Desktop, mobile & touch layout

The UI uses [Ionic React](https://ionicframework.com/docs/react) components (`@ionic/react`, iOS mode, set up by `initIonic()` in `src/components/IonUI.tsx`). `App.tsx` wraps everything in `<IonApp>` and imports Ionic's `core.css` plus `src/styles/ionic-theme.css`. That file only **bridges** `--ion-*` variables onto the existing theme tokens (`tokens.css`, Rewards Shop palettes in `shopTheme.ts`) and styles the `opk-*` wrappers, so theming works exactly as before. Phone and touch layout rules live in `src/styles/mobile.css`, imported last from `src/main.tsx`.

Shared controls (use these instead of hand-rolled tabs, searches and selects):

- `SectionTabs`: an `IonSegment` on desktop. On phones (`useIsPhone()`, width ≤ 680 px) `placement="auto"` renders a fixed bottom `IonTabBar`; pages with a message composer (channels, DMs, game feeds, Saves) pass `placement="top"` to keep a segment above the content. Items accept `shortLabel`, `badge` and `badgeTone`. Role and ARIA attributes are mirrored onto host elements because Ionic keeps them in its shadow DOM.
- `IonSearchField` (`IonSearchbar`) and `IonFilterSelect` (`IonSelect`: popover on desktop, action sheet on phones). Both forward native `change` events and mirror dynamic `aria-label`/`placeholder` attributes onto the inner input so tests can drive them with `fireEvent.change`. Toolbar fields are 34 px high on phones.

Desktop & phone shell (`AppShell.tsx`, `Sidebar.tsx`, `MobileChrome.tsx`):

- **Unified titlebar, server rail & opt-in sidebar (`AppShell.tsx`, `Sidebar.tsx`, `MobileChrome.tsx`, `CataloguePicker.tsx`, `utils/channels.ts`):** On desktop (`!isPhone`) and Electron (`isElectron`), `.app-titlebar` spans the full window above the server rail, channel sidebar, main view header, and members list (brand, centered Quick Switcher, Mentions `@`, and Electron window controls; macOS adds left traffic-light clearance). Both desktop and mobile Home share `<MobileRail />` (OpenPak, DMs with unread badge, pinned games/platforms, and `+` to pin directly to the rail). DMs live solely on the rail / mobile bottom tab bar (no duplicate item inside `MAIN`). Pinning a game or platform moves it to the rail and removes it from the `GAMES` / `PLATFORMS` sidebar lists so entries are never duplicated; unpinning returns it to the sidebar list. `COMMUNITY` keeps one always-on global channel (`#global` when present on the server, falling back to `#general`/`#english`) plus opt-in language/community channels managed via the `+` browse picker. `TROUBLESHOOTING` consolidates all localized help channels into a single unified **Help forum** (`SuggestionsForumView` in `mode="help"` with help tags, pinned official Pakka troubleshooting guides, `openpak://post/<help-channel>/<id>` deep-link opening, clickable in-app `openpak://guides/<slug>` links, and a language switcher). On desktop, `.app-sidebar` renders an inset rounded top-left panel with a 44 px `.app-sidebar-head`; collapsing (`is-nav-collapsed`) hides the sidebar cleanly and docks the user avatar at the bottom of `.m-rail`. Members slides over below 980 px.
- **Phone shell:** `.is-phone` plus `m-mode-{home|messages|notifications|you|detail}` and `m-route-<kind>` classes on the shell. Home shows the server rail and channel list; the bottom `IonTabBar` switches Home, Messages, Notifications and You (profile, status, preferences as an `IonList`). The top bar stays visible with a compact menu button (`mobile-menu-btn`, "Open navigation"/"Close navigation") and the members button. Edge swipes open and close the drawer, Android back closes sheets and returns to Home.
- Long-pressing a message opens an `IonModal` action sheet ("Message actions"); the click that follows a long press is swallowed for 450 ms.
- `(hover: none), (pointer: coarse)`: icon buttons are at least 36 px, form fields use 16 px text so iOS does not zoom on focus, and the tab bar hides while a text field has focus. Wide dialogs go full screen and other dialogs become bottom sheets.
- **Rich link cards & pinned shop filters:** `RichMessage.tsx` renders `.rich-link-card` previews with flush left accent strips, icons/game art, and in-app routing for OpenPak URLs. `RewardsView.tsx` renders `.rw-shop-dock` outside `.gm-scroll` so breadcrumbs, `IonSearchField`, Affordable only, and item-type/rarity/slot chips remain pinned while scrolling or filtering.

Events: `src/views/EventsView.tsx` renders the hub (`openpak://events`), a page per calendar event (`openpak://events/<id>`) and the live Splatfest page (`openpak://splatfest`). `src/api/splatfest.ts` reads `https://splat.openpak.org/api/splatfest`, `/api/s2/splatfest` and `/api/s3/fests` (allowlisted in the CSP of `index.html` and `electron/main.ts`; demo data under `?demo=1`). In dev, Vite proxies `/opensplat` to that host, and API calls go through the `/api` proxy (`DEFAULT_BASE_URL` is the page origin in dev) to avoid CORS.

Check changes with `?demo=1` at 390×844 with touch emulation, plus 820×1180 (tablet) and 1440×900 (desktop). `src/test/mobile_layout.test.tsx` covers the phone shell, long-press sheet and menu button.

## Packaging & updates

`electron-builder.yml` packages installable desktop builds for Linux (`x64`/`arm64` AppImage, `.tar.gz`, `.deb`), Windows (`x64`/`arm64` NSIS installer & ZIP), and macOS (`x64`/`arm64` DMG & ZIP):

```bash
npm run build:web      # production shared web SPA in dist/web/
npm run build:electron # compiled Electron main/preload (dist-electron/) + renderer (dist/web/)
npm run pack:dir       # unpacked local desktop directory bundle in release/
npm run pack:linux     # Linux packages
npm run pack:win       # Windows packages
npm run pack:mac       # macOS packages
```

The desktop shell enforces `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webviewTag: false`, strict CSP headers, encrypted token persistence via Electron `safeStorage`, single-instance window focus, a system tray with unread indicator and voice shortcuts (with graceful fallback on trayless Linux desktops), optional Push-to-Talk (`F6`–`F9`), and cross-platform update detection + SHA-256 verified auto-updates:

- **Desktop (Linux / macOS / Windows):** `electron/updater.ts` checks GitHub Releases on startup and hourly, streams SHA-256 verified downloads with live progress pushed to the renderer (`openpak:updater:state`), and performs in-place self-replacement + restart for Linux AppImages, user-writable Linux `.tar.gz` installs, and writable macOS `.app` bundles (via `.zip`), falling back to launching the verified installer on Windows (`.exe`), system Linux `.deb`, and read-only macOS `.dmg`.
- **Android (`direct` vs `play` flavors, API 36 / Android 16):** `electron/android/app/build.gradle` builds two flavors under package `org.openpak.openpak`:
  - `direct` (`npm run android:direct` → `assembleDirectRelease`): includes `REQUEST_INSTALL_PACKAGES` and `AppUpdaterPlugin.java` (in `src/direct/`) for SHA-256 verified in-place APK upgrades on GitHub Releases.
  - `play` (`npm run android:play` → `bundlePlayRelease`): omits `REQUEST_INSTALL_PACKAGES` and `AppUpdaterPlugin` completely (`src/play/` registers only `AppDistributionPlugin`), sets `installMode: 'play-store'` so self-updater controls are hidden in favor of Google Play updates, and supports an optional separate upload keystore (`play-key.properties` / `ANDROID_PLAY_KEYSTORE_*`). Edge-to-edge system bar insets on Android 15/16 are handled via `android.adjustMarginsForEdgeToEdge: "auto"` in `capacitor.config.json`. See [`../docs/play-store.md`](../docs/play-store.md).
- **In-app Account Deletion, legal links & UGC compliance:** `PreferencesModal.tsx` includes an in-app **Delete account** flow (`DELETE /api/v1/me` with password + 2FA confirmation and 30-day restore window, localized across all 11 languages), visible **Privacy Policy** and **Terms of Use** links on both `AuthScreen.tsx` and Preferences, and mobile-accessible **Report** and **Block** actions across public chat, DMs/groups, OpenVerse posts, and Help forum / Suggestions threads.
- **iOS & Web:** iOS detects newer releases and hands off the `.ipa` download for AltStore/SideStore/Sideloadly; Web detects freshly deployed `./index.html` module bundles (plus GitHub Releases) and offers a one-click cache-clearing reload.
- **In-app UI:** `AppShell.tsx` shows a dismissible update banner across all platforms and `PreferencesModal.tsx` displays live status, progress, release notes, and auto-download controls.
- **Message copy everywhere (`platformBridge.copyText`):** Inline Copy buttons (with visual checkmark feedback) and right-click context menus copy individual messages and full ticket threads across user Support Tickets (`SupportTicketsView.tsx`), Staff Tickets (`StaffView.tsx`), Help forum & Suggestions (`SuggestionsForumView.tsx`), OpenVerse game posts/replies (`OpenVerseView.tsx`), channels (`ChannelView.tsx`), and DMs/groups (`DirectMessagesView.tsx`), using `platformBridge.copyText` with textarea fallback.
- **Multi-language UI (`src/i18n/`):** Modular per-locale translation tables (`src/i18n/locales/*.ts`) with parameter interpolation covering all 11 Community languages (`en`, `de`, `es`, `fr`, `it`, `pt`, `ru`, `ja`, `ko`, `pl`, `nl`) plus `System default` auto-detection, wired across navigation, mobile chrome, pickers, members, preferences, update banners, Help forum, Friends, Rewards, and Mentions (`src/test/i18n.test.tsx` enforces 100% key and placeholder parity across all locales).
- **Server-driven channels, games, platforms & Rewards Shop:** Community channels (`category: 'community'`), Help forum language channels (`category: 'support'`, including `помощь` for Russian), platform channels (`category: 'platforms'`, resolved via `getServerPlatforms`/`resolvePlatformInfo` in `utils/channels.ts` with bundled console SVGs as optional display hints), games (`GET /api/v1/titles`), `@channel`/`@platform` mentions, and Rewards Shop missions, items, packs, and `subcat_art` banners (`GET /api/v1/me/rewards`) are all loaded dynamically from the server so newly added channels, games, platforms, or shop items appear automatically without requiring an app release. Install `org.openpak.community.desktop` in `~/.local/share/applications/` for Linux desktop integration.

## Community renderer preview (Sharkord plugin)

React panels (`Lobbies.tsx`, `Calendar.tsx`, `Conversation.tsx`, `Plugin.tsx`) continue to power the Sharkord plugin without modification. Find players covers network totals, active games and live rooms. Conversation covers Community, OpenVerse and direct messages. Both accept an action dispatcher and a viewer object. Keep credentials outside the renderer and check authorization on every server action.

## Appearance

Import the panels directly. Each imports the same scoped theme stylesheet. The host supplies the font and the Sharkord background, foreground, card, border, secondary, primary, primary-foreground, muted-foreground, accent, ring, destructive and radius CSS variables. Do not inject a separate palette into the page wrapper. Standalone previews use neutral dark defaults. Give each panel a parent with a definite height and room to shrink horizontally.

In an isolated Sharkord 0.0.34 instance, check the network filters, friend matches, expanded roster and OpenVerse feed at desktop width and in a 340 px wide content pane. Check the focus outline and keyboard navigation. Verify anonymous private slots show only occupancy and never contribute to public spots.

The preview has been tested with synthetic accounts. Console calls and a packaged desktop updater are pending. OpenVerse uploads and DM attachment downloads still require a transport implementation.

## Sharkord plugin 0.6.0

The hosted pilot uses the official Sharkord app or browser at
https://community.openpak.org. Sign in with an eligible OpenPak account.
Sharkord provides the plugin to members with USE_PLUGINS. The Calendar page
opens a local-time month grid. Select a day for its agenda, then an event for
artwork, schedule, description and any tournament code. Event boundaries are
exclusive. The page checks for updates every minute while visible. Use the
back arrow to return to the day and month. Public channels and staff channels
are managed in Sharkord itself.

OpenPak Friends lists handles and permitted activity. Find players polls
the authenticated server every ten seconds while visible. Network totals,
catalogued games and room occupancy are independent. Switch rooms with
sharing friends are matched by the website. Only public vacancies count
toward Public spots. OpenVerse discussions are public. Community group
creation, listing and membership actions have been removed from the plugin.

## Building the plugin

Build from this folder using Node 22. Run `npm ci --ignore-scripts`, `npm run check`, `npm test` and `npm run plugin`. The build reads the public OpenPak title catalogue over HTTPS. Rebuild to refresh it. The generated client bundles only game names, IDs, platforms, artwork paths and OpenVerse links. Artwork loads from OpenPak when viewed.

For a local Sharkord 0.0.34 trial, copy `dist/openpak` as a directory under the server's plugins folder. Enable plugins, enable OpenPak Community and grant the test member role permission to use plugins. Select OpenVerse in the sidebar, then search or filter by console. Unlinked users open the official community links externally. Find players explains that an account connection is required. This preview registers no message hooks.

## Hosted automatic sign-in

The hosted plugin uses the authenticated Sharkord caller's OpenPak identity
for Calendar, Find players and OpenVerse. No pairing code is needed.
Set COMMUNITY_SHARKORD_AUTO=1 and COMMUNITY_SHARKORD_DB to the absolute path
of the local Sharkord 0.0.34 database. The plugin reads only the sign-in
subject for that user and checks the issuer and ban flag for every action.
It fails closed if the profile is missing or belongs to another issuer.
The public profile SDK omits this information. Retest the database query
before upgrading Sharkord. Never accept a subject from the client.

Enable SHARKORD_AUTO_CONNECT=1 on the website, configure the dedicated
shared key and origin below, and disable local sign-in at the server.
Stop the pilot before changing identity providers. Existing plugin links
are not used in automatic mode. Sign out of Sharkord to end access on a
shared device. Sign-in to the OpenPak website is separate.

## Optional account connection for local test servers

Use one trusted test instance of Sharkord and one matching website process. Leave both unconfigured for public catalogue access only. To test with a local website, set `COMMUNITY_APPROVAL_ORIGIN` to its browser-visible origin when running `npm run plugin`. The default approval origin is https://openpak.org. The server process needs `COMMUNITY_SHARKORD_ORIGIN` pointing to the same website's private origin and `COMMUNITY_SHARKORD_KEY` matching the dedicated website key. Use HTTPS or loopback HTTP. The hosted same-machine Podman network also permits the exact service origin http://openpak-website:20010. Keep it on a trusted host. Keep the key out of build variables and client code. Use only audited plugins on this server.

Select **Connect**, open the OpenPak link and sign in with the normal website flow, including 2FA where enabled. Enter the five-minute code shown in your own window and choose **Allow access**. Never share a code. The plugin checks pending approvals every four seconds. The website checks the approving session and Community eligibility before every protected action. It accepts no general app token through this bridge.

**Disconnect** removes the current grant. The approval page can also revoke all links for your account. Access ends within eight hours or when the approving session ends. The preview stores grants in memory. Restarting the website removes all grants. If the plugin restarts while the website retains a grant, revoke it on the website before reconnecting. Use synthetic accounts until the deployment has been reviewed. The plugin uses the host React instance and store from Sharkord SDK 2.
