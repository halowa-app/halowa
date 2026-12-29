import { nativeLocationEvent } from '../lib/nativeLocation.js';
import { nativeStore } from '../lib/nativeStore.js';
import { settings } from '../lib/sealed.js';

export default async function (message, ctx) {
  const liveLocation = nativeLocationEvent(message, ctx?.update?.update_id, true);
  if (liveLocation && await settings.locationMode(liveLocation.ownerId) !== 'halo') await nativeStore.write(liveLocation);
}
