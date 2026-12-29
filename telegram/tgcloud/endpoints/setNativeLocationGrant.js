import { nativeStore } from '../lib/nativeStore.js';
import { fail } from '../lib/i18n.js';

export default async function (input, ctx) {
  const ownerId = ctx.initData.user.id;
  const viewerId = input?.viewerId;
  const allowed = input?.allowed;
  if (!Number.isSafeInteger(viewerId) || viewerId <= 0 || viewerId === ownerId || typeof allowed !== 'boolean') {
    throw fail(ctx, 'invalidGrant', 'INVALID_GRANT');
  }
  if (allowed && !await nativeStore.isApproved(ownerId, viewerId)) {
    throw fail(ctx, 'notApproved', 'CONTACT_NOT_APPROVED');
  }
  await nativeStore.setGrant(ownerId, viewerId, allowed);
  return { allowed };
}
