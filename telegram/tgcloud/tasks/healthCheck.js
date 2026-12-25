import { processQuery } from '../lib/core.js';
import { store } from '../lib/store.js';

export default async function () {
  const answer = await processQuery('H1:ping', 1, store);
  if (answer !== 'H1:ok:pong') throw new Error('Halo protocol check failed.');
  await store.read(1);
  return { ready: true };
}
