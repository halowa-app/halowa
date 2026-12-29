import { nativeStore } from '../lib/nativeStore.js';
import { store } from '../lib/store.js';
import { sealedPositions, signals } from '../lib/sealed.js';

export default async function () {
  await nativeStore.prune();
  await store.pruneInvites();
  await signals.prune();
  await sealedPositions.prune();
  return { pruned: true };
}
