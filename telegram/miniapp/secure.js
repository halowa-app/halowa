import { context, open, seal } from './crypto.js';
import { deviceIdentity } from './keystore.js';
import { SIGN_EMOJI, SIGNAL_KINDS } from './signs.js';

// Glue between the Mini App and the sealed endpoints. `call(name, input)` is the Serverless caller from main.js.

export async function registerDevice(call) {
  const identity = await deviceIdentity();
  await call('registerDeviceKey', { deviceId: identity.deviceId, publicKey: identity.publicKey });
  return identity;
}

// One envelope per device of each person. `field` is recipientId (signs) or viewerId (positions).
async function sealForAll(call, selfId, userIds, kind, message, field) {
  if (!userIds.length) return [];
  const { keys } = await call('getDeviceKeys', { userIds });
  return await Promise.all(keys.filter(key => userIds.includes(key.userId)).map(async key => ({
    [field]: key.userId, deviceId: key.deviceId,
    ...await seal(key.publicKey, message, context(kind, selfId, key.userId, key.deviceId)),
  })));
}

export const sealSign = (call, selfId, recipientIds, message) => sealForAll(call, selfId, recipientIds, 'signal', message, 'recipientId');
export const sealLocation = (call, selfId, viewerIds, point) => sealForAll(call, selfId, viewerIds, 'location', point, 'viewerId');

// Decrypts waiting signs, then deletes them from the server (also the ones this device cannot open, so they do not pile up).
export async function receiveSigns(call, selfId) {
  const identity = await deviceIdentity();
  const { signals } = await call('listSealedSignals', { deviceId: identity.deviceId });
  const opened = [];
  let unreadable = 0;
  for (const sign of signals) {
    try {
      const message = await open(identity, sign.envelope, context('signal', sign.senderId, selfId, identity.deviceId));
      if (!SIGNAL_KINDS.includes(message?.kind)) throw new Error('Unknown sign');
      opened.push({ id: sign.id, senderId: sign.senderId, kind: message.kind,
        emoji: SIGN_EMOJI.includes(message.emoji) ? message.emoji : null, at: sign.createdAt });
    } catch {
      unreadable += 1;
    }
  }
  if (signals.length) await call('ackSealedSignals', { deviceId: identity.deviceId, ids: signals.map(sign => sign.id) });
  return { opened, unreadable };
}

const validPoint = point => Number.isFinite(point?.latitude) && Math.abs(point.latitude) <= 90 &&
  Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;

export async function receiveLocations(call, selfId) {
  const identity = await deviceIdentity();
  const { positions } = await call('getSealedLocations', { deviceId: identity.deviceId });
  const points = [];
  for (const row of positions) {
    try {
      const point = await open(identity, row.envelope, context('location', row.ownerId, selfId, identity.deviceId));
      if (!validPoint(point)) continue;
      points.push({ ownerId: row.ownerId, latitude: point.latitude, longitude: point.longitude,
        accuracy: Number.isFinite(point.accuracy) ? point.accuracy : null, updatedAt: row.updatedAt, sealed: true });
    } catch { /* Made for an older key of this device: skipped until the owner shares again. */ }
  }
  return points;
}
