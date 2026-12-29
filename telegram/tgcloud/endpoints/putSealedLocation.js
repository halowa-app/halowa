import { fail } from '../lib/i18n.js';
import { nativeStore } from '../lib/nativeStore.js';
import { MAX_DEVICES, MAX_RECIPIENTS, sealedPositions, settings, validDeviceId, validEnvelope, validUserId } from '../lib/sealed.js';

// Stores this person's latest position, encrypted in the Mini App once per allowed contact device.
export default async function (input, ctx) {
  const ownerId = ctx.initData.user.id;
  const envelopes = input?.envelopes;
  if (!Array.isArray(envelopes) || envelopes.length > 50 * MAX_DEVICES || !envelopes.every(envelope =>
    validUserId(envelope?.viewerId) && envelope.viewerId !== ownerId && validDeviceId(envelope.deviceId) && validEnvelope(envelope))) {
    throw fail(ctx, 'invalidEnvelope', 'INVALID_ENVELOPE');
  }
  if (await settings.locationMode(ownerId) !== 'halo') throw fail(ctx, 'invalidLocationMode', 'INVALID_LOCATION_MODE');
  const viewers = await sealedPositions.put(ownerId, envelopes,
    async viewerId => await nativeStore.isApproved(ownerId, viewerId) && await nativeStore.hasGrant(ownerId, viewerId));
  return { viewers, maxRecipients: MAX_RECIPIENTS };
}
