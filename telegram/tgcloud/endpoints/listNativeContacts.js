import { listNativeContacts } from '../lib/nativeContacts.js';

export default async function (_input, ctx) {
  return await listNativeContacts(ctx.initData.user);
}
