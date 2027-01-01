import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb } from 'sdk';
import listNativeContacts from '../tgcloud/endpoints/listNativeContacts.js';
import inviteNativeContact from '../tgcloud/endpoints/inviteNativeContact.js';
import respondNativeContact from '../tgcloud/endpoints/respondNativeContact.js';
import setNativeLocationGrant from '../tgcloud/endpoints/setNativeLocationGrant.js';
import sendSignal from '../tgcloud/endpoints/sendSignal.js';
import registerDeviceKey from '../tgcloud/endpoints/registerDeviceKey.js';
import getDeviceKeys from '../tgcloud/endpoints/getDeviceKeys.js';
import listSealedSignals from '../tgcloud/endpoints/listSealedSignals.js';
import ackSealedSignals from '../tgcloud/endpoints/ackSealedSignals.js';
import listPlainSignals from '../tgcloud/endpoints/listPlainSignals.js';
import removeNativeContact from '../tgcloud/endpoints/removeNativeContact.js';
import setLocationMode from '../tgcloud/endpoints/setLocationMode.js';
import putSealedLocation from '../tgcloud/endpoints/putSealedLocation.js';
import getSealedLocations from '../tgcloud/endpoints/getSealedLocations.js';
import onMessage from '../tgcloud/handlers/message.js';
import { nativeStore } from '../tgcloud/lib/nativeStore.js';
import { PLAIN_SIGNAL_TTL_MS, SIGN_EMOJI, SIGNAL_KINDS, SIGNALS_PER_HOUR, signals } from '../tgcloud/lib/sealed.js';
import * as signs from '../miniapp/signs.js';
import { context, generateIdentity, open, seal } from '../miniapp/crypto.js';

const ctx = user => ({ initData: { user } });
const alice = { id: 555, first_name: 'Alice', last_name: 'Martin', language_code: 'en' };
const bob = { id: 666, first_name: 'Bob', language_code: 'fr' };
const carol = { id: 777, first_name: 'Carol', language_code: 'de' };
const bobDevice = 'bobPhoneDevice0001';
let sent;

async function befriend(a, b) {
  await listNativeContacts({}, ctx(a));
  await listNativeContacts({}, ctx(b));
  await inviteNativeContact({ inviteeId: b.id }, ctx(a));
  await respondNativeContact({ requesterId: a.id, accepted: true }, ctx(b));
}

beforeEach(async () => {
  resetDb();
  sent = [];
  api.sendMessage = async message => { sent.push(message); return { message_id: sent.length }; };
  await befriend(alice, bob);
});

test('a plain sign arrives as a Telegram message in the recipient’s language', async () => {
  const result = await sendSignal({ mode: 'plain', kind: 'fine', recipientIds: [bob.id] }, ctx(alice));
  assert.deepEqual(result, { mode: 'plain', delivered: [bob.id], unreachable: [], noKey: [] });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chat_id, bob.id);
  assert.match(sent[0].text, /^Alice Martin vous fait signe : /);
  assert.ok(sent[0].reply_markup.inline_keyboard[0][0].web_app.url.startsWith('https://'));
});

test('a plain sign also waits in the recipient’s Halo for 48 hours, and its button opens the sender', async () => {
  await sendSignal({ mode: 'plain', kind: 'arrived', emoji: '🏡', recipientIds: [bob.id] }, ctx(alice));
  assert.ok(sent[0].reply_markup.inline_keyboard[0][0].web_app.url.endsWith(`?inbox=${alice.id}`));
  const { signals: inbox } = await listPlainSignals({}, ctx(bob));
  assert.equal(inbox.length, 1);
  assert.deepEqual({ senderId: inbox[0].senderId, kind: inbox[0].kind, emoji: inbox[0].emoji }, { senderId: alice.id, kind: 'arrived', emoji: '🏡' });
  // Only the recipient sees it.
  assert.equal((await listPlainSignals({}, ctx(alice))).signals.length, 0);
  // Expired copies are not listed, and pruning deletes them.
  assert.equal((await signals.plainInbox(bob.id, Date.now() + PLAIN_SIGNAL_TTL_MS + 1)).length, 0);
  await signals.prune(Date.now() + PLAIN_SIGNAL_TTL_MS + 1);
  assert.equal((await listPlainSignals({}, ctx(bob))).signals.length, 0);
});

test('plain signs from someone no longer in the circle are not listed', async () => {
  await sendSignal({ mode: 'plain', kind: 'fine', recipientIds: [bob.id] }, ctx(alice));
  await removeNativeContact({ contactId: alice.id }, ctx(bob));
  assert.equal((await listPlainSignals({}, ctx(bob))).signals.length, 0);
});

test('the chosen emoji leads the Telegram message, and only listed emoji are accepted', async () => {
  await sendSignal({ mode: 'plain', kind: 'arrived', emoji: '🏡', recipientIds: [bob.id] }, ctx(alice));
  assert.match(sent[0].text, /^🏡 Alice Martin vous fait signe : /);
  await assert.rejects(sendSignal({ mode: 'plain', kind: 'arrived', emoji: '<b>', recipientIds: [bob.id] }, ctx(alice)), { code: 'INVALID_SIGNAL' });
  // The Mini App offers exactly what the server accepts.
  assert.deepEqual(signs.SIGN_EMOJI, SIGN_EMOJI);
  assert.deepEqual(signs.SIGNAL_KINDS, SIGNAL_KINDS);
  for (const kind of SIGNAL_KINDS) assert.ok(SIGN_EMOJI.includes(signs.KIND_EMOJI[kind]));
});

test('signs only go to accepted contacts, with a known kind, and are rate limited', async () => {
  await listNativeContacts({}, ctx(carol));
  await assert.rejects(sendSignal({ mode: 'plain', kind: 'fine', recipientIds: [carol.id] }, ctx(alice)), { code: 'CONTACT_NOT_APPROVED' });
  await assert.rejects(sendSignal({ mode: 'plain', kind: 'free text', recipientIds: [bob.id] }, ctx(alice)), { code: 'INVALID_SIGNAL' });
  await assert.rejects(sendSignal({ mode: 'plain', kind: 'fine', recipientIds: [alice.id] }, ctx(alice)), { code: 'INVALID_SIGNAL' });
  for (let i = 0; i < SIGNALS_PER_HOUR; i += 1) await sendSignal({ mode: 'plain', kind: 'fine', recipientIds: [bob.id] }, ctx(alice));
  await assert.rejects(sendSignal({ mode: 'plain', kind: 'fine', recipientIds: [bob.id] }, ctx(alice)), { code: 'SIGNAL_LIMIT' });
});

test('a recipient who never started the bot is reported, not hidden', async () => {
  api.sendMessage = async () => { throw new Error('Forbidden: bot can’t initiate conversation with a user'); };
  const result = await sendSignal({ mode: 'plain', kind: 'arrived', recipientIds: [bob.id] }, ctx(alice));
  assert.deepEqual(result.unreachable, [bob.id]);
  assert.deepEqual(result.delivered, []);
});

test('a sealed sign is unreadable on the server and opens only on the recipient device', async () => {
  const bobKey = await generateIdentity();
  await registerDeviceKey({ deviceId: bobDevice, publicKey: bobKey.publicKey }, ctx(bob));
  const { keys } = await getDeviceKeys({ userIds: [bob.id] }, ctx(alice));
  assert.deepEqual(keys, [{ userId: bob.id, deviceId: bobDevice, publicKey: bobKey.publicKey }]);

  const secret = { text: 'Je suis bien arrivée' };
  const envelope = await seal(keys[0].publicKey, secret, context('signal', alice.id, bob.id, bobDevice));
  const result = await sendSignal({ mode: 'sealed', recipientIds: [bob.id], envelopes: [{ recipientId: bob.id, deviceId: bobDevice, ...envelope }] }, ctx(alice));
  assert.deepEqual(result.delivered, [bob.id]);
  // The Telegram notification names no one and carries nothing of the sign.
  assert.doesNotMatch(sent[0].text, /Alice|arrivée/);

  const inbox = (await listSealedSignals({ deviceId: bobDevice }, ctx(bob))).signals;
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].senderId, alice.id);
  assert.doesNotMatch(JSON.stringify(inbox), /arrivée/);
  assert.deepEqual(await open(bobKey, inbox[0].envelope, context('signal', inbox[0].senderId, bob.id, bobDevice)), secret);
  // A server that re-labels the sender breaks decryption.
  await assert.rejects(open(bobKey, inbox[0].envelope, context('signal', 999, bob.id, bobDevice)));

  await ackSealedSignals({ deviceId: bobDevice, ids: [inbox[0].id] }, ctx(bob));
  assert.equal((await listSealedSignals({ deviceId: bobDevice }, ctx(bob))).signals.length, 0);
});

test('sealed mode never falls back to plain text when a recipient has no key', async () => {
  const result = await sendSignal({ mode: 'sealed', recipientIds: [bob.id], envelopes: [] }, ctx(alice));
  assert.deepEqual(result.noKey, [bob.id]);
  assert.equal(sent.length, 0);
});

test('public keys are only given out for accepted contacts', async () => {
  const carolKey = await generateIdentity();
  await registerDeviceKey({ deviceId: 'carolDevice000001', publicKey: carolKey.publicKey }, ctx(carol));
  assert.deepEqual((await getDeviceKeys({ userIds: [carol.id] }, ctx(alice))).keys, []);
  await assert.rejects(registerDeviceKey({ deviceId: 'short', publicKey: carolKey.publicKey }, ctx(carol)), { code: 'INVALID_KEY' });
});

test('encrypted location: no Telegram copy, only allowed contacts, gone once hidden', async () => {
  const bobKey = await generateIdentity();
  await registerDeviceKey({ deviceId: bobDevice, publicKey: bobKey.publicKey }, ctx(bob));
  await setLocationMode({ mode: 'halo' }, ctx(alice));
  await onMessage({ message_id: 1, date: Math.floor(Date.now() / 1000), from: alice, chat: { id: alice.id, type: 'private' },
    location: { latitude: 48.85, longitude: 2.35, live_period: 900 } }, { update: { update_id: 1 } });
  assert.equal(await nativeStore.read(alice.id), undefined);

  const point = { latitude: 48.85, longitude: 2.35, accuracy: 20, at: Date.now() };
  const envelope = { viewerId: bob.id, deviceId: bobDevice, ...await seal(bobKey.publicKey, point, context('location', alice.id, bob.id, bobDevice)) };
  // Without a grant from Alice, Bob's copy is dropped.
  assert.equal((await putSealedLocation({ envelopes: [envelope] }, ctx(alice))).viewers, 0);
  await setNativeLocationGrant({ viewerId: bob.id, allowed: true }, ctx(alice));
  assert.equal((await putSealedLocation({ envelopes: [envelope] }, ctx(alice))).viewers, 1);
  const [seen] = (await getSealedLocations({ deviceId: bobDevice }, ctx(bob))).positions;
  assert.deepEqual(await open(bobKey, seen.envelope, context('location', seen.ownerId, bob.id, bobDevice)), point);

  await setNativeLocationGrant({ viewerId: bob.id, allowed: false }, ctx(alice));
  assert.deepEqual((await getSealedLocations({ deviceId: bobDevice }, ctx(bob))).positions, []);
  await setLocationMode({ mode: 'telegram' }, ctx(alice));
  await assert.rejects(putSealedLocation({ envelopes: [envelope] }, ctx(alice)), { code: 'INVALID_LOCATION_MODE' });
});

test('a Halo QR code (/start add-<code>) opens Halo with the code, and nothing else is passed on', async () => {
  const start = text => onMessage({ message_id: 2, date: Math.floor(Date.now() / 1000), from: alice, chat: { id: alice.id, type: 'private' }, text }, { update: { update_id: 2 } });
  await start('/start add-K7M29QX4T');
  assert.match(sent.at(-1).reply_markup.inline_keyboard[0][0].web_app.url, /\?add=K7M29QX4T$/);
  await start('/start add-<script>');
  assert.doesNotMatch(sent.at(-1).reply_markup.inline_keyboard[0][0].web_app.url, /add=/);
  await start('/start');
  assert.doesNotMatch(sent.at(-1).reply_markup.inline_keyboard[0][0].web_app.url, /add=/);
});
