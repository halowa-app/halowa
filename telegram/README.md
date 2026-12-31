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

Each person has a **Halo code** in the Contacts tab, such as `AGQ-4WF-T5R`: nine characters from Crockford's base 32 (no I, L, O or U; typing them still works), the last one a check character that catches any single typo or swap of two neighbours. The code is only another spelling of the numeric Telegram account ID, computed in the Mini App (`miniapp/haloId.js`, tested in `test/haloId.test.mjs`), so the server and database are unchanged and still receive the number. It mixes the bits so that neighbouring IDs look unrelated, but it is not a secret: someone who reads the code can work out the number. The person can copy the code, show it as a **QR code**, or share it as a link through Telegram's share sheet. The QR code holds `https://t.me/halowa_bot?start=add-<code>`: scanned with a phone camera it opens the bot, whose button opens Halo on the Contacts tab with the code filled in (`?add=<code>`); the scan button next to the field uses Telegram's own scanner (Bot API 6.4+) and fills the field the same way. The person then taps **Invite** to confirm. One enters the other's code to invite them; the invitation waits if the other person has not opened Halo yet. The other accepts in the Contacts tab. The invite answer is the same whether or not an ID belongs to a Halo user, and the inviter sees only the ID until the invitee accepts, so IDs cannot be probed for names. After a refusal, the same sender cannot invite that person again for 30 days, and one account can send at most 20 invitations per day. Contacts who accepted see each other's Telegram profile photo when the person's Telegram privacy settings share it (`photo_url` in the signed init data); otherwise the app shows their initial. Each owner then separately enables **Allow my location** for that contact. Only after both acceptance and the owner's grant can the contact see a map marker. Removing a contact deletes grants in both directions.

**Privacy:** each person chooses their location mode in the Contacts tab (**Location privacy**).

- **Telegram location** (default): Telegram and the bot receive native live-location coordinates in plaintext, and SQLite stores the latest point in plaintext. The Mini App's authentication and contact grants limit who can ask for them. It keeps working while Telegram is in the background.
- **Encrypted location**: the Mini App reads the position on the phone (`navigator.geolocation`), encrypts it once per device of each contact the owner allows, and stores only those envelopes (`sealed_locations`, latest copy only). The server cannot read them. Updates happen only while Halo is open and visible, at most every 30 seconds. While this mode is on, live locations sent to the bot are ignored and the stored Telegram point is cleared at once. Hiding your location from someone deletes their encrypted copies.

**Timing:** Telegram controls the frequency and background behavior of its live-location updates. Halo cannot guarantee one update every 15 seconds. Live sharing also has a duration selected in Telegram; the user must restart it after that duration expires.

## Signs ("Je vais bien" and preset phrases)

The Signs screen (full screen in Telegram on phones, Inter type, fits one screen without scrolling: the circle takes the height left by the other blocks) has the Halo logo bar at the top, then a left-aligned title (the chosen phrase, with "For Léa and Camille" under it), and shows, from top to bottom: the circle of accepted contacts around a central emoji button, the preset phrases and a **slide to send** rail, raised a little above the tabs so it falls under the thumb. The encryption switch sits in the top bar next to the logo, on the Signs screen only: off, just a lock and the switch; on, it reads *Encrypted*. The line above the phrases explains end-to-end encryption only while it is on (in the demo, it otherwise gives the how-to). Pick a phrase, tap the people around the circle (the ones signed last time stay ticked), then slide the rail to the end and keep holding: the rail closes into a ball under the finger, the ball beats twice like a heart while a ring fills for 2.6 s (each beat has two strokes: Telegram haptics, a heavy then a medium impact, 120 ms apart), then the sign leaves and the ball grows around the emoji. The third heartbeat is split over the send: one heavy stroke as "Sending…" appears, one as "Sent to …" appears. A failed send gives Telegram's error vibration instead. Releasing early turns the ball back into the rail. With a keyboard, holding Enter or Space on the slider does the same. On a touch screen the central button pops out as soon as it is pressed, and the emoji choice opens once the animation has played. The central button (adapted from Uiverse.io's *Popout Cards Button* by dexter-st, MIT) opens a choice of 16 emoji for this one message; each phrase has its own default emoji. Emoji are drawn from Apple's 160 px images in `miniapp/public/emoji/` (the set Telegram shows on every platform, taken from Telegram Web A), so they look the same on iPhone and Android; if an image fails, the phone's own emoji is shown. These images belong to Apple: fine for the demo, but a free set (Noto, Twemoji) is safer for a public release.

**Map**: there is no draggable sheet. A glass row of story bubbles sits above the tabs: *My location* (centres the map on your position; with no position yet it opens the bot to share it; there is no separate locate button), then each accepted contact, newest sign first, with a green ring when they share a position, a blue ring and the emoji when a sign is unread, then *Invite*. Tapping a bubble opens an unread sign, otherwise centres the map on that person. A dot on the Map tab marks unread signs, and status messages show briefly above the bubbles.

A sign goes only to accepted contacts, at most 20 at a time and 30 per sender per hour. The kinds are fixed (`fine`, `arrived`, `thinking`, `miss`, `allGood`, `safe`) and the emoji comes from a fixed list shared by `miniapp/signs.js` and `tgcloud/lib/sealed.js`; there is no free text. Each person chooses on their device whether to **Encrypt my signs**:

- **Off** (default): `@halowa_bot` sends the recipient a Telegram message in their own language, for example "Alice schickt dir ein Zeichen: Ich bin gut angekommen." Telegram and the server see it.
- **On**: the sign is end-to-end encrypted in the Mini App for every device of each recipient. The bot only sends "someone in your circle sent you an encrypted sign" with a button that opens Halo on the sender's story, where it is decrypted, kept on the device and deleted from the server. Undelivered envelopes expire after 7 days. If a recipient has no key yet (never opened Halo), they are reported and nothing is sent to them in plain text.

A recipient who never started `@halowa_bot` cannot get a bot message; the sender sees who was not reached. An encrypted sign still waits in their Halo stories.

**Encryption** (`miniapp/crypto.js`, Web Crypto only): every device has a P-256 key pair whose private key is created non-extractable and kept in IndexedDB (`miniapp/keystore.js`; a local-storage fallback exists for browsers without IndexedDB). Each message uses a fresh ephemeral key, ECDH, HKDF-SHA-256 and AES-256-GCM. The associated data names the kind, sender, recipient and device, so the server cannot relabel a sign as coming from someone else. Public keys are given out only for accepted contacts (at most five devices per person).

Known limits: the server distributes the public keys and could in theory hand out a false one (there are no safety numbers to compare yet); the server still sees who sends a sign to whom and when; clearing Telegram's web storage creates a new key, and signs sealed for the old one can no longer be opened. This is not a Telegram Secret Chat: bots and Mini Apps cannot use those.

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
- `miniapp/`: Telegram Mini App with the Signs screen described above (stories, circle, emoji choice, slide-then-hold rail with heartbeat haptics), the existing OpenStreetMap/OpenFreeMap map, and live marker polling. `signs.js` lists the kinds and emoji; `crypto.js`, `keystore.js` and `secure.js` handle device keys, sealed signs and encrypted positions.
- `tgcloud/endpoints/sendSignal.js`: plain or sealed signs. `registerDeviceKey.js`, `getDeviceKeys.js`, `listSealedSignals.js`, `ackSealedSignals.js`: keys and the encrypted inbox. `setLocationMode.js`, `putSealedLocation.js`, `getSealedLocations.js`: encrypted location. Shared logic in `tgcloud/lib/sealed.js`.
- `tgcloud/lib/mapWidget.js`: dormant widget prototype retained for a future change in Telegram availability; it is not called by current bot commands.
- `test/nativeLocation.test.mjs`: local event and visibility tests.
- `test/contacts.test.mjs`: invitation privacy, refusal cool-down, daily invite cap and photo URL checks, run against the in-memory SDK stand-in in `test/support/`.
- `test/signals.test.mjs`: plain and sealed signs, rate limit, key directory, inbox decryption with the real Mini App crypto, and encrypted location grants.
- `client/`, `tgcloud/handlers/inline_query.js`, `../src/telegram/`, and native TDLib bridges: preparatory code for the previous standalone-client design, not wired to the Mini App.

## Remaining work

- Check the Mini App on two actual Telegram accounts and try the QR code from a phone camera and from Telegram's scanner. The bot's launch button opens the hosted Mini App; BotFather can additionally register it as the bot's main Mini App.
- Validate on two real Telegram accounts that Android and iOS send initial updates, edits, and stop events to the bot, including while Telegram is in the background. No device-level end-to-end test has been completed.
- Check signs and encrypted location on two real phones (iOS and Android): bot notifications, the button that opens the sender's story, the heartbeat haptics, IndexedDB keeping the key between launches, and the location permission prompt inside Telegram.
- Add safety numbers so two people can confirm each other's keys, and let a person read a sign on another of their own devices.

## Checks and deployment

Run `npm test` in this directory. The Serverless CLI Access credential lives in ignored `.tgcloud/credentials`; never commit or paste it. Check `npx tgcloud fetch` before changes, then `npx tgcloud status`. A code push does not migrate SQLite automatically (the invitation fixes add the `contact_blocks` and `invite_events` tables and a `native_profiles.photo_url` column; signs and encryption add `signal_events`, `device_keys`, `sealed_signals`, `user_settings`, `sealed_locations` and a `native_profiles.language_code` column): inspect `npx tgcloud migrate --dry-run`, apply reviewed additions with `npx tgcloud migrate --safe`, then `npx tgcloud push`. `npx tgcloud webhook` confirms that `message` and `edited_message` are enabled. `npx tgcloud run endpoints/getNativeLocations '{ownerIds:[]}' --ctx '{initData:{user:{id:123456789}}}'` can check the endpoint with a synthetic identity without writing coordinates.

For a visual demo without database writes, send `/demo` to `@halowa_bot` to receive the Mini App button, or open `https://app8604796650.tgcloud.ai/?demo=1` directly. The Mini App uses in-memory fictional people and positions for that browser tab. Its Signs tab simulates the slide-and-hold send without sending messages, and shows one sample encrypted sign in Léa's story. Removing `?demo=1` restores the real Telegram flow.
