import { fail } from '../lib/i18n.js';
import { MAX_RECIPIENTS, keys, validUserId } from '../lib/sealed.js';
import { store } from '../lib/store.js';

// Public keys of accepted contacts only, so the key directory cannot be used to probe other accounts.
export default async function (input, ctx) {
  const userId = ctx.initData.user.id;
  const userIds = input?.userIds;
  if (!Array.isArray(userIds) || userIds.length > MAX_RECIPIENTS * 2 || !userIds.every(validUserId)) {
    throw fail(ctx, 'invalidContacts', 'INVALID_CONTACTS');
  }
  const result = [];
  for (const id of new Set(userIds)) {
    if (id !== userId && !await store.isApproved(userId, id)) continue;
    result.push(...await keys.of(id));
  }
  return { keys: result };
}
