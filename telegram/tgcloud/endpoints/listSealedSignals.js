import { fail } from '../lib/i18n.js';
import { signals, validDeviceId } from '../lib/sealed.js';

export default async function (input, ctx) {
  if (!validDeviceId(input?.deviceId)) throw fail(ctx, 'invalidKey', 'INVALID_KEY');
  return { signals: await signals.inbox(ctx.initData.user.id, input.deviceId) };
}
