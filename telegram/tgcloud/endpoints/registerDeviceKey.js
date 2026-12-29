import { fail } from '../lib/i18n.js';
import { keys, validDeviceId, validPublicKey } from '../lib/sealed.js';

// Publishes this device's public key so contacts can encrypt signs and positions for it.
export default async function (input, ctx) {
  if (!validDeviceId(input?.deviceId) || !validPublicKey(input?.publicKey)) throw fail(ctx, 'invalidKey', 'INVALID_KEY');
  await keys.register(ctx.initData.user.id, input.deviceId, input.publicKey);
  return { registered: true };
}
