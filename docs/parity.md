# Companion and website feature audit

Compared the player-facing website account, rewards, social, storage and
title pages with the v0.36 mobile screens and mobile API routes. This is a
source review. Device and provider checks are listed separately.

| Website area | Companion entry point | Differences and limits |
| --- | --- | --- |
| Profile, handle, avatar, email, password, two-factor and sessions | Account and account details | The profile shortcut opens the signed-in account. It cannot look up a stranger by ID. The website can also show the linked Mii beside the account picture. |
| Friends, requests, blocked accounts, invitations and chat | Friends and Invitations | The app polls open conversations. Invitations are read without consuming them. The console joins the game. |
| Rewards shop, missions, inventory and theme previews | Account → Rewards | The server determines available items. The mobile app uses its own theme renderer. |
| Trophies, play history, rankings and game companions | Account and Titles | A game shows companion tabs only when the server lists them. Links use the catalog row ID. |
| Cloud saves, versions, quotas and connected drives | Saves | Mobile downloads go to the share sheet. Drive authorization uses a browser. Account routes to Saves for setup. |
| Wii and DS linking | Account → linked consoles | Scan a plain code from a QR image or enter the code manually. No QR generator runs on consoles. Confirm the code and optional player name before submission. |
| Support, Discord and region nodes | Account | Browser authorization is still required for external accounts. |
| News, requests and network status | Titles | The mobile client presents the catalog and network view together. |
| Open sites | Account → Explore | External sites open in the browser. |

## Mobile behavior

The first screen is Home. Visits to a tab retain its filters and request
fresh data. Returning from the background refreshes the visible tab when
there is no dialog or detail route in front of it. Home keeps only display
names, the signed-in handle, game names and recent play labels in device
secure storage. The cache is tied to the server and session, limited to 100
entries per list and ten recent titles, and ignored after seven days. It does
not cache messages, invitations, online state, credentials or save files.
Sign-out and rejected sessions clear the local copy.

The phone navigation uses labeled accessibility targets and tooltips, with
visible text labels on wide displays. The UI catalog covers English, German,
Spanish, French, Italian and Portuguese. Product names, identifiers and
server-provided text retain their original wording.

## Checks that require devices or operators

- Exercise camera permission denial, scan a real Wii or DS code and confirm
  the correct console before submitting.
- Open a shortcut with the app stopped and while signed out. Check screen
  reader traversal and large text on a phone.
- With a configured Firebase project, opt in, receive a friend request,
  invitation and chat alert, then disable notifications and sign out.
- Verify iOS signing, installation and the production APNs entitlement in
  TestFlight before advertising an iOS download.
