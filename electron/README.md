# Community renderer preview

React panels for the Community desktop experiment. They are separate from the Flutter release. Lobbies covers game servers and player-hosted groups. Conversation covers Community, OpenVerse and direct messages. Both accept an action dispatcher and a viewer object. Keep credentials outside the renderer and check authorization on every server action.

Run `npm ci --ignore-scripts` followed by `npm run check` in this directory for strict type checking. There is no standalone launcher yet.

## Appearance

Import the panels directly. Each imports the same scoped theme stylesheet. The host supplies the font and the Sharkord background, foreground, card, border, secondary, primary, primary-foreground, muted-foreground, accent, ring, destructive and radius CSS variables. Do not inject a separate palette into the page wrapper. Standalone previews use neutral dark defaults. Give each panel a parent with a definite height and room to shrink horizontally.

In an isolated Sharkord 0.0.34 instance, check the server list, game picker, host form, expanded roster and OpenVerse feed at desktop width and in a 340 px wide content pane. Check the focus outline and keyboard navigation. Return to the group after switching pages and verify that the host can close it.

The preview uses synthetic accounts and a test dispatcher. It does not provide production sign-in, console calls or a packaged desktop updater. OpenVerse uploads and DM attachment downloads still require a transport implementation.
