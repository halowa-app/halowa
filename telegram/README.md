# Halo Telegram integration

Halo's selected direction is a Telegram Mini App backed by Telegram Serverless. The user starts **Telegram's native live-location sharing** in a private conversation with `@halowa_bot`. Telegram sends the initial `message` and subsequent `edited_message` updates to the Serverless bot. The bot stores only the most recent point for each owner in its SQLite database. An authenticated Mini App endpoint returns that point only to an approved contact with a separate location grant.

This changes the earlier encrypted inline-query and TDLib approach. Those prototype modules remain in this repository but are **not part of the current native live-location flow**. The existing Vite/Capacitor interface still uses the local Node API. The new Mini App is in `miniapp/` and is built and hosted separately on Telegram Serverless.

## Deployed location flow

1. The user opens the bot's private chat and selects **Attach → Location → Share live location**, then chooses Telegram's duration. A one-time static location and a location from a group are ignored.
2. `handlers/message.js` stores the initial live point; `handlers/edited_message.js` replaces it when Telegram delivers an edit. Ordering checks keep delayed updates from replacing newer ones.
3. `native_live_positions` has one row per owner. The scheduled task clears expired or stale coordinates. Reads independently reject points older than 24 hours, expired shares, and stopped shares. This bot does not retain a location history.
4. `getNativeLocations` reads at most 50 requested owner IDs for the authenticated Mini App user. It returns another person's point only if the contact invitation was accepted and the owner explicitly granted that viewer access. `setNativeLocationGrant` manages the separate grant. Disconnecting a contact removes grants in both directions.
5. The user stops the native share in the Telegram chat. Removing a grant immediately blocks future reads by that viewer, but it does not stop Telegram from delivering the owner's live-location edits to the bot.
6. The Mini App fetches authorized locations when opened and every 15 seconds while visible. This polling does not control how often Telegram itself updates the native live location.
7. `/demo` opens the fictional map in the Mini App, and `/widget` opens the real map. Both commands send a Mini App button in the bot chat. Telegram currently rejects `sendWidget` for this production bot with `INPUT_MEDIA_WIDGET_NOT_ALLOWED`, including a minimal HTML widget, so there is no in-chat interactive widget. `/status` checks the message handler.

## Mini App contact flow

Each person copies their own numeric Halo ID from the Contacts tab. One enters the other's ID to invite them; the invitation waits if the other person has not opened Halo yet. The other accepts in the Contacts tab. The invite answer is the same whether or not an ID belongs to a Halo user, and the inviter sees only the ID until the invitee accepts, so IDs cannot be probed for names. After a refusal, the same sender cannot invite that person again for 30 days, and one account can send at most 20 invitations per day. Contacts who accepted see each other's Telegram profile photo when the person's Telegram privacy settings share it (`photo_url` in the signed init data); otherwise the app shows their initial. Each owner then separately enables **Allow my location** for that contact. Only after both acceptance and the owner's grant can the contact see a map marker. Removing a contact deletes grants in both directions. The numeric ID is a temporary invitation method; a friendlier Telegram invitation flow is still needed.

**Privacy:** Telegram and the bot receive native live-location coordinates in plaintext. SQLite stores the latest coordinates in plaintext. The Mini App's authentication and contact grants limit who can ask the bot for them; this is not end-to-end encryption for location. The bipper and private-message encryption are separate features and are not implemented in the Mini App yet.

**Timing:** Telegram controls the frequency and background behavior of its live-location updates. Halo cannot guarantee one update every 15 seconds. Live sharing also has a duration selected in Telegram; the user must restart it after that duration expires.

## Languages

Halo speaks the 30 official Telegram languages: en, ar, be, ca, cs, de, es, fa, fi, fr, he, hr, hu, id, it, kk, ko, ms, nb, nl, pl, pt-br, ro, ru, sk, sr, sv, tr, uk, uz. The language is the one Telegram reports for the person (`language_code`); any other language falls back to English. Arabic, Persian and Hebrew switch the layout to right-to-left.

- Mini App: `miniapp/i18n.js` and one file per language in `miniapp/locales/`, loaded on demand. Static text in `index.html` uses `data-i18n`, `data-i18n-aria` and `data-i18n-placeholder`; code uses `t('key', { name })`. `en.js` is the reference: a missing key shows the English text.
- Server errors and bot replies: `tgcloud/lib/i18n.js` with `tgcloud/lib/messages.js`, chosen from `initData.user.language_code` or `message.from.language_code`.
- To add or change a text, edit `en.js` (or the English entry of `messages.js`) and the same key in every other language.

## Current files

- `tgcloud/schema.js`: contact tables, legacy encrypted location tables, native live-location and grant tables.
- `tgcloud/handlers/message.js`, `edited_message.js`: native live-location ingestion and bot help text.
- `tgcloud/lib/nativeLocation.js`, `nativeStore.js`: event validation, latest-point storage, and read authorization.
- `tgcloud/endpoints/getNativeLocations.js`, `setNativeLocationGrant.js`: authenticated Mini App calls.
- `tgcloud/tasks/pruneNativeLocations.js`: hourly cleanup of stale coordinates.
- `tgcloud/endpoints/listNativeContacts.js`, `inviteNativeContact.js`, `respondNativeContact.js`, `removeNativeContact.js`: Mini App contact flow.
- `miniapp/`: Telegram Mini App with a dedicated "Je vais bien" landing screen, a circular three-second hold control, Telegram haptic feedback, the existing OpenStreetMap/OpenFreeMap map, and live marker polling. The press-and-hold and phrase sends run only as simulations in demo mode until the requested encryption transport is selected and implemented.
- `tgcloud/lib/mapWidget.js`: dormant widget prototype retained for a future change in Telegram availability; it is not called by current bot commands.
- `test/nativeLocation.test.mjs`: local event and visibility tests.
- `test/contacts.test.mjs`: invitation privacy, refusal cool-down, daily invite cap and photo URL checks, run against the in-memory SDK stand-in in `test/support/`.
- `client/`, `tgcloud/handlers/inline_query.js`, `../src/telegram/`, and native TDLib bridges: preparatory code for the previous standalone-client design, not wired to the Mini App.

## Remaining work

- Check the Mini App on two actual Telegram accounts and improve the numeric-ID invitation flow. The bot's launch button opens the hosted Mini App; BotFather can additionally register it as the bot's main Mini App.
- Validate on two real Telegram accounts that Android and iOS send initial updates, edits, and stop events to the bot, including while Telegram is in the background. No device-level end-to-end test has been completed.
- Implement encrypted delivery and receipt of the press-and-hold bipper and preset phrases. Their Mini App screens are visible, but real sends are disabled. A bot chat or Mini App call is not a Telegram Secret Chat; the earlier TDLib prototype does not make Secret Chats accessible from the Mini App.

## Checks and deployment

Run `npm test` in this directory. The Serverless CLI Access credential lives in ignored `.tgcloud/credentials`; never commit or paste it. Check `npx tgcloud fetch` before changes, then `npx tgcloud status`. A code push does not migrate SQLite automatically (the invitation fixes add the `contact_blocks` and `invite_events` tables and a `native_profiles.photo_url` column): inspect `npx tgcloud migrate --dry-run`, apply reviewed additions with `npx tgcloud migrate --safe`, then `npx tgcloud push`. `npx tgcloud webhook` confirms that `message` and `edited_message` are enabled. `npx tgcloud run endpoints/getNativeLocations '{ownerIds:[]}' --ctx '{initData:{user:{id:123456789}}}'` can check the endpoint with a synthetic identity without writing coordinates.

For a visual demo without database writes, send `/demo` to `@halowa_bot` to receive the Mini App button, or open `https://app8604796650.tgcloud.ai/?demo=1` directly. The Mini App uses in-memory fictional people and positions for that browser tab. Its Signals tab simulates hold confirmation and preset phrases without sending messages. Removing `?demo=1` restores the real Telegram flow.
