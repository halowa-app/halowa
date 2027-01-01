import { api, db } from 'sdk';
import { eq } from 'sdk/db';
import { nativeProfiles } from '../schema.js';
import { fail, tr } from '../lib/i18n.js';
import { openHaloButton } from '../lib/links.js';
import { syncNativeProfile } from '../lib/nativeContacts.js';
import { MAX_DEVICES, MAX_RECIPIENTS, SIGN_EMOJI, SIGNAL_KINDS, signals, validDeviceId, validEnvelope, validUserId } from '../lib/sealed.js';
import { store } from '../lib/store.js';

// Sends a sign to accepted contacts.
// plain:  { mode: 'plain', kind, emoji?, recipientIds } — the bot writes "😊 Léa sent you a sign: I'm fine." in each recipient's language.
// sealed: { mode: 'sealed', recipientIds, envelopes: [{ recipientId, deviceId, e, n, c }] } — the text is encrypted
//         in the Mini App for each recipient device; the bot only says that a sign is waiting in Halo.
export default async function (input, ctx) {
  const user = ctx.initData.user;
  const mode = input?.mode;
  const recipientIds = input?.recipientIds;
  if (!['plain', 'sealed'].includes(mode) || !Array.isArray(recipientIds) || !recipientIds.length ||
      recipientIds.length > MAX_RECIPIENTS || !recipientIds.every(validUserId) ||
      new Set(recipientIds).size !== recipientIds.length || recipientIds.includes(user.id)) {
    throw fail(ctx, 'invalidSignal', 'INVALID_SIGNAL');
  }
  if (mode === 'plain' && (!SIGNAL_KINDS.includes(input.kind) || (input.emoji !== undefined && !SIGN_EMOJI.includes(input.emoji)))) {
    throw fail(ctx, 'invalidSignal', 'INVALID_SIGNAL');
  }
  const envelopes = mode === 'sealed' ? input.envelopes : [];
  if (mode === 'sealed' && (!Array.isArray(envelopes) || envelopes.length > MAX_RECIPIENTS * MAX_DEVICES ||
      !envelopes.every(envelope => validUserId(envelope?.recipientId) && validDeviceId(envelope.deviceId) && validEnvelope(envelope)))) {
    throw fail(ctx, 'invalidSignal', 'INVALID_SIGNAL');
  }
  for (const id of recipientIds) {
    if (!await store.isApproved(user.id, id)) throw fail(ctx, 'recipientsNotApproved', 'CONTACT_NOT_APPROVED');
  }
  if (!await signals.allowed(user.id)) throw fail(ctx, 'signalLimit', 'SIGNAL_LIMIT');

  const sender = await syncNativeProfile(user);
  await signals.record(user.id);
  const reached = mode === 'sealed' ? await signals.seal(user.id, envelopes, recipientIds) : new Set(recipientIds);
  // The Mini App shows plain signs too; the copy expires after 48 hours.
  if (mode === 'plain') await signals.keepPlain(user.id, recipientIds, input.kind, input.emoji);
  const delivered = [];
  const unreachable = [];
  const noKey = recipientIds.filter(id => !reached.has(id));
  for (const id of [...reached]) {
    const profile = await db.select().from(nativeProfiles).where(eq(nativeProfiles.userId, id)).get();
    const reader = { language_code: profile?.languageCode };
    // A sealed sign's notification names no one and says nothing: Telegram only sees that a sign is waiting.
    const plain = mode === 'plain' && tr(reader, 'sigPlain', { name: sender.name, phrase: tr(reader, `sig_${input.kind}`) });
    const text = mode === 'plain' ? (input.emoji ? `${input.emoji} ${plain}` : plain) : tr(reader, 'sigSealed');
    try {
      // "Open Halo" opens the sender's sheet. A sealed sign's button names no one: Halo opens the newest unread sign instead.
      const query = mode === 'sealed' ? '?inbox=1' : `?inbox=${user.id}`;
      await api.sendMessage({ chat_id: id, text, reply_markup: openHaloButton(tr(reader, 'btnOpen'), query) });
      delivered.push(id);
    } catch (error) {
      // Usually the recipient never started the bot or blocked it. A sealed sign still waits in their Halo inbox.
      console.warn('Halo sign notification failed', id, error?.message);
      unreachable.push(id);
    }
  }
  return { mode, delivered, unreachable, noKey };
}
