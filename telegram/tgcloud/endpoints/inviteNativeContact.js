import { store } from '../lib/store.js';
import { syncNativeProfile } from '../lib/nativeContacts.js';
import { fail } from '../lib/i18n.js';

const refusals = {
  exists: ['alreadyInvited', 'ALREADY_CONNECTED'],
  blocked: ['inviteBlocked', 'INVITE_BLOCKED'],
  limited: ['inviteLimit', 'INVITE_LIMIT'],
};

// The answer is the same whether or not the ID belongs to a Halo user, so IDs cannot be probed.
// An invitation to someone who has not opened Halo yet waits until they do.
export default async function (input, ctx) {
  const requesterId = ctx.initData.user.id;
  const inviteeId = input?.inviteeId;
  if (!Number.isSafeInteger(inviteeId) || inviteeId <= 0 || inviteeId === requesterId) {
    throw fail(ctx, 'invalidId', 'INVALID_CONTACT');
  }
  await syncNativeProfile(ctx.initData.user);
  const status = await store.tryInvite(requesterId, inviteeId);
  if (status !== 'ok') {
    const [key, code] = refusals[status];
    throw fail(ctx, key, code);
  }
  return { invited: true };
}
