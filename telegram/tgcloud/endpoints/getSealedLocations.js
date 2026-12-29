import { fail } from '../lib/i18n.js';
import { nativeStore } from '../lib/nativeStore.js';
import { sealedPositions, settings, validDeviceId } from '../lib/sealed.js';

// Encrypted positions addressed to this device, from contacts who still allow it and still use encrypted mode.
export default async function (input, ctx) {
  const viewerId = ctx.initData.user.id;
  if (!validDeviceId(input?.deviceId)) throw fail(ctx, 'invalidKey', 'INVALID_KEY');
  const positions = await sealedPositions.visibleTo(viewerId, input.deviceId, async ownerId =>
    await settings.locationMode(ownerId) === 'halo' && await nativeStore.isApproved(ownerId, viewerId) && await nativeStore.hasGrant(ownerId, viewerId));
  return { positions };
}
