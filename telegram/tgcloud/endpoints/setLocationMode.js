import { fail } from '../lib/i18n.js';
import { LOCATION_MODES, settings } from '../lib/sealed.js';

export default async function (input, ctx) {
  if (!LOCATION_MODES.includes(input?.mode)) throw fail(ctx, 'invalidLocationMode', 'INVALID_LOCATION_MODE');
  await settings.setLocationMode(ctx.initData.user.id, input.mode);
  return { mode: input.mode };
}
