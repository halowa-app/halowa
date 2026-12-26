import { EndpointError } from 'sdk';
import { nativeStore } from '../lib/nativeStore.js';

export default async function (input, ctx) {
  const ownerId = ctx.initData.user.id;
  const viewerId = input?.viewerId;
  const allowed = input?.allowed;
  if (!Number.isSafeInteger(viewerId) || viewerId <= 0 || viewerId === ownerId || typeof allowed !== 'boolean') {
    throw new EndpointError('Invalid contact or access choice.', { code: 'INVALID_GRANT' });
  }
  if (allowed && !await nativeStore.isApproved(ownerId, viewerId)) {
    throw new EndpointError('Approve this contact first.', { code: 'CONTACT_NOT_APPROVED' });
  }
  await nativeStore.setGrant(ownerId, viewerId, allowed);
  return { allowed };
}
