import { nativeStore } from '../lib/nativeStore.js';

export default async function () {
  await nativeStore.prune();
  return { pruned: true };
}
