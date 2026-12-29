import { db } from 'sdk';
import { eq } from 'sdk/db';
import { contacts } from '../schema.js';
import { contactId } from '../lib/nativeContacts.js';
import { store } from '../lib/store.js';
import { fail } from '../lib/i18n.js';

export default async function (input, ctx) {
  const ownerId = ctx.initData.user.id;
  const otherId = input?.contactId;
  if (!Number.isSafeInteger(otherId) || otherId <= 0 || otherId === ownerId) {
    throw fail(ctx, 'invalidContact', 'INVALID_CONTACT');
  }
  if (!await db.select().from(contacts).where(eq(contacts.id, contactId(ownerId, otherId))).get()) {
    throw fail(ctx, 'contactNotFound', 'CONTACT_NOT_FOUND');
  }
  await store.disconnect(ownerId, otherId);
  return { removed: true };
}
