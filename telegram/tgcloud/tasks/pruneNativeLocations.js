import { nativeStore } from '../lib/nativeStore.js';
import { store } from '../lib/store.js';

export default async function () {
  await nativeStore.prune();
  await store.pruneInvites();
  return { pruned: true };
}
