import { EndpointError } from 'sdk';
import { db } from 'sdk';
import { eq } from 'sdk/db';
import { contacts } from '../schema.js';
import { contactId } from '../lib/nativeContacts.js';
import { store } from '../lib/store.js';

export default async function (input, ctx) {
  const ownerId = ctx.initData.user.id;
  const otherId = input?.contactId;
  if (!Number.isSafeInteger(otherId) || otherId <= 0 || otherId === ownerId) {
    throw new EndpointError('Invalid contact.', { code: 'INVALID_CONTACT' });
  }
  if (!await db.select().from(contacts).where(eq(contacts.id, contactId(ownerId, otherId))).get()) {
    throw new EndpointError('Contact not found.', { code: 'CONTACT_NOT_FOUND' });
  }
  await store.disconnect(ownerId, otherId);
  return { removed: true };
}
