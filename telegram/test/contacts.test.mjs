import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetDb } from 'sdk';
import listNativeContacts from '../tgcloud/endpoints/listNativeContacts.js';
import inviteNativeContact from '../tgcloud/endpoints/inviteNativeContact.js';
import removeNativeContact from '../tgcloud/endpoints/removeNativeContact.js';
import respondNativeContact from '../tgcloud/endpoints/respondNativeContact.js';
import setNativeLocationGrant from '../tgcloud/endpoints/setNativeLocationGrant.js';
import { DECLINE_COOLDOWN_MS, INVITES_PER_DAY, store } from '../tgcloud/lib/store.js';
import { safePhotoUrl } from '../tgcloud/lib/nativeContacts.js';

const ctx = user => ({ initData: { user } });
const alice = { id: 555, first_name: 'Alice', last_name: 'Martin', username: 'alice_m', photo_url: 'https://t.me/i/userpic/320/alice.jpg' };
const bob = { id: 666, first_name: 'Bob' };
const contactOf = async (user, id) => (await listNativeContacts({}, ctx(user))).contacts.find(contact => contact.id === id);

beforeEach(() => resetDb());

test('inviting does not reveal whether an ID uses Halo', async () => {
  await listNativeContacts({}, ctx(alice));
  assert.deepEqual(await inviteNativeContact({ inviteeId: 555 }, ctx(bob)), { invited: true });
  assert.deepEqual(await inviteNativeContact({ inviteeId: 554 }, ctx(bob)), { invited: true });
  const registered = await contactOf(bob, 555);
  const unknown = await contactOf(bob, 554);
  assert.deepEqual({ ...registered, id: 0 }, { ...unknown, id: 0 });
});

test('an invitee stays anonymous until they accept; the sender is visible to them', async () => {
  await listNativeContacts({}, ctx(alice));
  await inviteNativeContact({ inviteeId: 555 }, ctx(bob));
  const pending = await contactOf(bob, 555);
  assert.equal(pending.status, 'outgoing');
  assert.equal(pending.name, null);
  assert.equal(pending.username, null);
  assert.equal(pending.photoUrl, null);
  assert.equal((await contactOf(alice, 666)).name, 'Bob');
  await respondNativeContact({ requesterId: 666, accepted: true }, ctx(alice));
  const approved = await contactOf(bob, 555);
  assert.equal(approved.name, 'Alice Martin');
  assert.equal(approved.photoUrl, 'https://t.me/i/userpic/320/alice.jpg');
});

test('an invitation to someone new waits until they open Halo', async () => {
  await inviteNativeContact({ inviteeId: 555 }, ctx(bob));
  const request = await contactOf(alice, 666);
  assert.equal(request.status, 'incoming');
  assert.equal(request.name, 'Bob');
});

test('after a refusal the same person cannot be invited again for 30 days', async () => {
  await inviteNativeContact({ inviteeId: 555 }, ctx(bob));
  await respondNativeContact({ requesterId: 666, accepted: false }, ctx(alice));
  assert.equal(await contactOf(alice, 666), undefined);
  await assert.rejects(inviteNativeContact({ inviteeId: 555 }, ctx(bob)), { code: 'INVITE_BLOCKED' });
  // The person who refused can still reach out later.
  assert.deepEqual(await inviteNativeContact({ inviteeId: 666 }, ctx(alice)), { invited: true });
  await removeNativeContact({ contactId: 666 }, ctx(alice));
  // Once the cool-down is over, the original sender may invite again.
  assert.equal(await store.tryInvite(666, 555, Date.now() + DECLINE_COOLDOWN_MS + 1), 'ok');
});

test('one account cannot send more than the daily number of invitations, even by cancelling', async () => {
  for (let i = 0; i < INVITES_PER_DAY; i += 1) {
    await inviteNativeContact({ inviteeId: 1000 + i }, ctx(bob));
    await removeNativeContact({ contactId: 1000 + i }, ctx(bob));
  }
  await assert.rejects(inviteNativeContact({ inviteeId: 2000 }, ctx(bob)), { code: 'INVITE_LIMIT' });
  await store.pruneInvites(Date.now() + 24 * 60 * 60 * 1000 + 1);
  assert.deepEqual(await inviteNativeContact({ inviteeId: 2000 }, ctx(bob)), { invited: true });
});

test('crossed invitations end with one request instead of a database error', async () => {
  const results = await Promise.allSettled([
    inviteNativeContact({ inviteeId: 555 }, ctx(bob)),
    inviteNativeContact({ inviteeId: 666 }, ctx(alice)),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, 'ALREADY_CONNECTED');
});

test('a location grant still requires an accepted contact', async () => {
  await inviteNativeContact({ inviteeId: 555 }, ctx(bob));
  await assert.rejects(setNativeLocationGrant({ viewerId: 555, allowed: true }, ctx(bob)), { code: 'CONTACT_NOT_APPROVED' });
});

test('errors follow the Telegram language of the person, English otherwise', async () => {
  await assert.rejects(inviteNativeContact({ inviteeId: 'abc' }, ctx({ ...bob, language_code: 'fr' })), { message: 'Code Halo invalide.' });
  await assert.rejects(inviteNativeContact({ inviteeId: 'abc' }, ctx({ ...bob, language_code: 'pt-br' })), { message: 'Código do Halo inválido.' });
  await assert.rejects(inviteNativeContact({ inviteeId: 'abc' }, ctx({ ...bob, language_code: 'de-AT' })), { message: 'Ungültiger Halo-Code.' });
  await assert.rejects(inviteNativeContact({ inviteeId: 'abc' }, ctx({ ...bob, language_code: 'eo' })), { message: 'Invalid Halo code.' });
  await assert.rejects(inviteNativeContact({ inviteeId: 'abc' }, ctx(bob)), { message: 'Invalid Halo code.' });
});

test('only https profile photos on Telegram hosts are kept', () => {
  assert.equal(safePhotoUrl('https://t.me/i/userpic/320/a.jpg'), 'https://t.me/i/userpic/320/a.jpg');
  assert.equal(safePhotoUrl('https://cdn4.telegram-cdn.org/file/a.jpg'), 'https://cdn4.telegram-cdn.org/file/a.jpg');
  assert.equal(safePhotoUrl('http://t.me/i/userpic/320/a.jpg'), null);
  assert.equal(safePhotoUrl('https://t.me.evil.example/a.jpg'), null);
  assert.equal(safePhotoUrl('javascript:alert(1)'), null);
  assert.equal(safePhotoUrl(undefined), null);
});
