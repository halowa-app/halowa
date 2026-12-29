import { fail } from '../lib/i18n.js';
import { signals, validDeviceId } from '../lib/sealed.js';

// The device has decrypted these signs and keeps them locally: the server copy is deleted.
export default async function (input, ctx) {
  const ids = input?.ids;
  if (!validDeviceId(input?.deviceId) || !Array.isArray(ids) || ids.length > 100 ||
      !ids.every(id => typeof id === 'string' && id.length <= 64)) throw fail(ctx, 'invalidSignal', 'INVALID_SIGNAL');
  await signals.ack(ctx.initData.user.id, input.deviceId, ids);
  return { acknowledged: ids.length };
}
