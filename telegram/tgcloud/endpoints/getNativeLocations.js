import { EndpointError } from 'sdk';
import { nativeStore } from '../lib/nativeStore.js';

export default async function (input, ctx) {
  const viewerId = ctx.initData.user.id;
  const ownerIds = input?.ownerIds;
  if (!Array.isArray(ownerIds) || ownerIds.length > 50 || ownerIds.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw new EndpointError('Choose up to 50 valid contacts.', { code: 'INVALID_CONTACTS' });
  }
  const positions = await Promise.all([...new Set(ownerIds)].map(id => nativeStore.visibleTo(id, viewerId)));
  return { positions: positions.filter(Boolean) };
}
