import { signals } from '../lib/sealed.js';
import { store } from '../lib/store.js';

// Plain signs of the last 48 hours, from people who are still accepted contacts.
export default async function (input, ctx) {
  const userId = ctx.initData.user.id;
  const rows = await signals.plainInbox(userId);
  const kept = [];
  for (const row of rows) if (await store.isApproved(userId, row.senderId)) kept.push(row);
  return { signals: kept };
}
