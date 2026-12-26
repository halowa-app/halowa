# Halo Telegram integration

Halo's selected direction is a Telegram Mini App backed by Telegram Serverless. The user starts **Telegram's native live-location sharing** in a private conversation with `@halowa_bot`. Telegram sends the initial `message` and subsequent `edited_message` updates to the Serverless bot. The bot stores only the most recent point for each owner in its SQLite database. An authenticated Mini App endpoint returns that point only to an approved contact with a separate location grant.

This changes the earlier encrypted inline-query and TDLib approach. Those prototype modules remain in this repository but are **not part of the current native live-location flow**. The existing Vite/Capacitor interface still uses the local Node API; it has not yet been converted to or hosted as the Telegram Mini App. A successful bot share therefore does not yet show a marker in the existing UI.

## Deployed location flow

1. The user opens the bot's private chat and selects **Attach → Location → Share live location**, then chooses Telegram's duration. A one-time static location and a location from a group are ignored.
2. `handlers/message.js` stores the initial live point; `handlers/edited_message.js` replaces it when Telegram delivers an edit. Ordering checks keep delayed updates from replacing newer ones.
3. `native_live_positions` has one row per owner. The scheduled task clears expired or stale coordinates. Reads independently reject points older than 24 hours, expired shares, and stopped shares. This bot does not retain a location history.
4. `getNativeLocations` reads at most 50 requested owner IDs for the authenticated Mini App user. It returns another person's point only if the contact invitation was accepted and the owner explicitly granted that viewer access. `setNativeLocationGrant` manages the separate grant. Disconnecting a contact removes grants in both directions.
5. The user stops the native share in the Telegram chat. Removing a grant immediately blocks future reads by that viewer, but it does not stop Telegram from delivering the owner's live-location edits to the bot.

**Privacy:** Telegram and the bot receive native live-location coordinates in plaintext. SQLite stores the latest coordinates in plaintext. The Mini App's authentication and contact grants limit who can ask the bot for them; this is not end-to-end encryption for location. The bipper and private-message encryption are separate features and are not implemented in the Mini App yet.

**Timing:** Telegram controls the frequency and background behavior of its live-location updates. Halo cannot guarantee one update every 15 seconds. Live sharing also has a duration selected in Telegram; the user must restart it after that duration expires.

## Current files

- `tgcloud/schema.js`: contact tables, legacy encrypted location tables, native live-location and grant tables.
- `tgcloud/handlers/message.js`, `edited_message.js`: native live-location ingestion and bot help text.
- `tgcloud/lib/nativeLocation.js`, `nativeStore.js`: event validation, latest-point storage, and read authorization.
- `tgcloud/endpoints/getNativeLocations.js`, `setNativeLocationGrant.js`: authenticated Mini App calls.
- `tgcloud/tasks/pruneNativeLocations.js`: hourly cleanup of stale coordinates.
- `test/nativeLocation.test.mjs`: local event and visibility tests.
- `client/`, `tgcloud/handlers/inline_query.js`, `../src/telegram/`, and native TDLib bridges: preparatory code for the previous standalone-client design, not wired to the Mini App.

## Remaining work

- Build and host the actual Mini App on Telegram Serverless, with a styled OpenStreetMap map, contact invitations and acceptance, explicit location grants, and live marker refresh while the map is open.
- Configure the bot's Mini App launch button in BotFather. The current bot chat alone cannot display the map.
- Validate on two real Telegram accounts that Android and iOS send initial updates, edits, and stop events to the bot, including while Telegram is in the background. No device-level end-to-end test has been completed.
- Implement the press-and-hold bipper and decide its encryption and delivery design. A bot chat or Mini App call is not a Telegram Secret Chat.

## Checks and deployment

Run `npm test` in this directory. The Serverless CLI Access credential lives in ignored `.tgcloud/credentials`; never commit or paste it. Check `npx tgcloud fetch` before changes, then `npx tgcloud status`. A code push does not migrate SQLite automatically: inspect `npx tgcloud migrate --dry-run`, apply reviewed additions with `npx tgcloud migrate --safe`, then `npx tgcloud push`. `npx tgcloud webhook` confirms that `message` and `edited_message` are enabled. `npx tgcloud run endpoints/getNativeLocations '{ownerIds:[]}' --ctx '{initData:{user:{id:123456789}}}'` can check the endpoint with a synthetic identity without writing coordinates.
