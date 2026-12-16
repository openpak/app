# Community renderer preview

React panels for the Community desktop experiment. They are separate from the Flutter release. Find players covers network totals, active games and live rooms. Conversation covers Community, OpenVerse and direct messages. Both accept an action dispatcher and a viewer object. Keep credentials outside the renderer and check authorization on every server action.

Run `npm ci --ignore-scripts` followed by `npm run check` in this directory for strict type checking. There is no standalone launcher yet.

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
