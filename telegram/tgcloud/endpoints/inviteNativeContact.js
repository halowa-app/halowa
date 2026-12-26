import { EndpointError } from 'sdk';
import { db } from 'sdk';
import { eq } from 'sdk/db';
import { nativeProfiles } from '../schema.js';
import { store } from '../lib/store.js';
import { syncNativeProfile } from '../lib/nativeContacts.js';

export default async function (input, ctx) {
  const requesterId = ctx.initData.user.id;
  const inviteeId = input?.inviteeId;
  if (!Number.isSafeInteger(inviteeId) || inviteeId <= 0 || inviteeId === requesterId) {
    throw new EndpointError('Choose a valid contact ID.', { code: 'INVALID_CONTACT' });
  }
  await syncNativeProfile(ctx.initData.user);
  const profile = await db.select().from(nativeProfiles).where(eq(nativeProfiles.userId, inviteeId)).get();
  if (!profile) throw new EndpointError('This person must open Halo first.', { code: 'CONTACT_NOT_FOUND' });
  if (!await store.invite(requesterId, inviteeId)) {
    throw new EndpointError('A contact request already exists.', { code: 'ALREADY_CONNECTED' });
  }
  return { invited: true };
}
