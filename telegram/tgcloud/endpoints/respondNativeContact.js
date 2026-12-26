import { EndpointError } from 'sdk';
import { db } from 'sdk';
import { eq } from 'sdk/db';
import { contacts } from '../schema.js';
import { contactId } from '../lib/nativeContacts.js';
import { store } from '../lib/store.js';

export default async function (input, ctx) {
  const inviteeId = ctx.initData.user.id;
  const requesterId = input?.requesterId;
  const accepted = input?.accepted;
  if (!Number.isSafeInteger(requesterId) || requesterId <= 0 || requesterId === inviteeId || typeof accepted !== 'boolean') {
    throw new EndpointError('Invalid contact request.', { code: 'INVALID_CONTACT' });
  }
  const row = await db.select().from(contacts).where(eq(contacts.id, contactId(requesterId, inviteeId))).get();
  if (!row || row.requesterId !== requesterId || row.inviteeId !== inviteeId || row.approved) {
    throw new EndpointError('Contact request not found.', { code: 'REQUEST_NOT_FOUND' });
  }
  if (accepted) await store.accept(inviteeId, requesterId);
  else await store.disconnect(inviteeId, requesterId);
  return { accepted };
}
