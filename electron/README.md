# Community renderer preview

React panels for the Community desktop experiment. They are separate from the Flutter release. Lobbies covers game servers and player-hosted groups. Conversation covers Community, OpenVerse and direct messages. Both accept an action dispatcher and a viewer object. Keep credentials outside the renderer and check authorization on every server action.

Run `npm ci --ignore-scripts` followed by `npm run check` in this directory for strict type checking. There is no standalone launcher yet.

## Appearance

Import the panels directly. Each imports the same scoped theme stylesheet. The host supplies the font and the Sharkord background, foreground, card, border, secondary, primary, primary-foreground, muted-foreground, accent, ring, destructive and radius CSS variables. Do not inject a separate palette into the page wrapper. Standalone previews use neutral dark defaults. Give each panel a parent with a definite height and room to shrink horizontally.

In an isolated Sharkord 0.0.34 instance, check the server list, game picker, host form, expanded roster and OpenVerse feed at desktop width and in a 340 px wide content pane. Check the focus outline and keyboard navigation. Return to the group after switching pages and verify that the host can close it.

The preview uses synthetic accounts and a test dispatcher. It does not provide production sign-in, console calls or a packaged desktop updater. OpenVerse uploads and DM attachment downloads still require a transport implementation.

## Sharkord plugin preview

Build from this folder using Node 22. Run `npm ci --ignore-scripts`, `npm run check`, `npm test` and `npm run plugin`. The build reads the public OpenPak title catalogue over HTTPS. Rebuild to refresh it. The generated client bundles only game names, IDs, platforms, artwork paths and OpenVerse links. Artwork loads from OpenPak when viewed.

For a local Sharkord 0.0.34 trial, copy `dist/openpak` as a directory under the server's plugins folder. Enable plugins, enable OpenPak Community and grant the test member role permission to use plugins. Select OpenVerse in the sidebar, then search or filter by console. Unlinked users open the official community links externally. OpenPak Lobbies explains that an account connection is required. This preview registers no message hooks.

The included `server/sessions.js` returns no linked account. A trusted server integration must implement `resolveSession(userId)` for the authenticated Sharkord caller. Resolve the immutable mapping and current eligibility on every action. Return null for expired or unlinked sessions. Otherwise return an object with an OpenPak accountId and an async request(path, payload) method bound exclusively to that account. The method must use the OpenPak v1 API, GET when payload is absent and POST with JSON otherwise, enforce authorization and return only the decoded response. Never accept credentials or identity mappings from the browser. The UI refreshes its account view every 30 seconds.

Do not deploy the synthetic test adapter or enable real account access until identity provisioning and revocation are integrated. The package uses the host React instance and store from Sharkord SDK 2. Verify compatibility before updating Sharkord.
