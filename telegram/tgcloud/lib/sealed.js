import { db } from 'sdk';
import { and, eq, lt } from 'sdk/db';
import { deviceKeys, nativeLivePositions, plainSignals, sealedLocations, sealedSignals, signalEvents, userSettings } from '../schema.js';
import { maxLocationAgeMs } from './nativeLocation.js';

// Everything here stores or forwards ciphertext produced by the Mini App (miniapp/crypto.js).
// The server checks who may talk to whom; it never holds a private key and cannot read a sealed sign or position.

const hourMs = 60 * 60 * 1000;
export const MAX_DEVICES = 5;
export const MAX_RECIPIENTS = 20;
export const SIGNALS_PER_HOUR = 30;
export const SEALED_SIGNAL_TTL_MS = 7 * 24 * hourMs;
export const PLAIN_SIGNAL_TTL_MS = 48 * hourMs;
export const PLAIN_INBOX_MAX = 50;
export const SIGNAL_KINDS = ['fine', 'arrived', 'thinking', 'miss', 'allGood', 'safe'];
// Same list as miniapp/signs.js: the emoji a sender may put in front of a sign.
export const SIGN_EMOJI = ['😊', '🏡', '💭', '💕', '☀️', '😌', '❤️', '🥰', '🤗', '✨', '☕', '🌙', '😘', '🥺', '🎉', '😴'];
export const LOCATION_MODES = ['telegram', 'halo'];

const b64url = /^[A-Za-z0-9_-]+$/;
export const validDeviceId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{16,32}$/.test(value);
// An uncompressed P-256 point (0x04 || x || y) is 65 bytes: 87 base64url characters starting with "B".
export const validPublicKey = value => typeof value === 'string' && value.length === 87 && value.startsWith('B') && b64url.test(value);
export const validUserId = value => Number.isSafeInteger(value) && value > 0;

export function validEnvelope(envelope, maxCiphertext = 1024) {
  return Boolean(envelope && typeof envelope === 'object' && validPublicKey(envelope.e) &&
    typeof envelope.n === 'string' && envelope.n.length === 16 && b64url.test(envelope.n) &&
    typeof envelope.c === 'string' && envelope.c.length >= 24 && envelope.c.length <= maxCiphertext && b64url.test(envelope.c));
}

const packEnvelope = ({ e, n, c }) => JSON.stringify({ e, n, c });
const unpackEnvelope = text => { try { return JSON.parse(text); } catch { return null; } };
const randomId = () => crypto.randomUUID();

export const keys = {
  async register(userId, deviceId, publicKey, now = Date.now()) {
    const id = `${userId}:${deviceId}`;
    await db.insert(deviceKeys).values({ id, userId, deviceId, publicKey, updatedAt: now }).onConflictDoUpdate({
      target: deviceKeys.id, set: { publicKey, updatedAt: now },
    }).run();
    // Keep the five most recently used devices; an older device must open Halo again to get a new key in.
    const all = await db.select().from(deviceKeys).where(eq(deviceKeys.userId, userId)).all();
    for (const old of all.sort((a, b) => b.updatedAt - a.updatedAt).slice(MAX_DEVICES)) {
      await db.delete(deviceKeys).where(eq(deviceKeys.id, old.id)).run();
      await db.delete(sealedSignals).where(and(eq(sealedSignals.recipientId, userId), eq(sealedSignals.deviceId, old.deviceId))).run();
      await db.delete(sealedLocations).where(and(eq(sealedLocations.viewerId, userId), eq(sealedLocations.deviceId, old.deviceId))).run();
    }
  },
  async of(userId) {
    return (await db.select().from(deviceKeys).where(eq(deviceKeys.userId, userId)).all())
      .map(({ userId: owner, deviceId, publicKey }) => ({ userId: owner, deviceId, publicKey }));
  },
  async has(userId, deviceId) {
    return Boolean(await db.select().from(deviceKeys).where(eq(deviceKeys.id, `${userId}:${deviceId}`)).get());
  },
};

export const signals = {
  async allowed(senderId, now = Date.now()) {
    const sent = await db.select().from(signalEvents).where(eq(signalEvents.senderId, senderId)).all();
    return sent.filter(event => event.createdAt > now - hourMs).length < SIGNALS_PER_HOUR;
  },
  async record(senderId, now = Date.now()) {
    await db.insert(signalEvents).values({ id: randomId(), senderId, createdAt: now }).run();
  },
  // Keeps only envelopes addressed to a real device of an expected recipient. Returns the recipients reached.
  async seal(senderId, envelopes, recipientIds, now = Date.now()) {
    const reached = new Set();
    for (const envelope of envelopes) {
      if (!recipientIds.includes(envelope.recipientId) || !await keys.has(envelope.recipientId, envelope.deviceId)) continue;
      await db.insert(sealedSignals).values({
        id: randomId(), recipientId: envelope.recipientId, deviceId: envelope.deviceId, senderId,
        envelope: packEnvelope(envelope), createdAt: now,
      }).run();
      reached.add(envelope.recipientId);
    }
    return reached;
  },
  async inbox(userId, deviceId, now = Date.now()) {
    const rows = await db.select().from(sealedSignals).where(and(eq(sealedSignals.recipientId, userId), eq(sealedSignals.deviceId, deviceId))).all();
    return rows.filter(row => row.createdAt > now - SEALED_SIGNAL_TTL_MS).sort((a, b) => a.createdAt - b.createdAt).slice(0, 100)
      .map(row => ({ id: row.id, senderId: row.senderId, envelope: unpackEnvelope(row.envelope), createdAt: row.createdAt }));
  },
  async ack(userId, deviceId, ids) {
    for (const id of ids) {
      await db.delete(sealedSignals).where(and(eq(sealedSignals.id, id), eq(sealedSignals.recipientId, userId), eq(sealedSignals.deviceId, deviceId))).run();
    }
  },
  // Plain signs: one row per recipient, read by every device of that person until it expires (no acknowledgement).
  async keepPlain(senderId, recipientIds, kind, emoji, now = Date.now()) {
    for (const recipientId of recipientIds) {
      await db.insert(plainSignals).values({ id: randomId(), recipientId, senderId, kind, emoji: emoji || null, createdAt: now }).run();
    }
  },
  async plainInbox(userId, now = Date.now()) {
    const rows = await db.select().from(plainSignals).where(eq(plainSignals.recipientId, userId)).all();
    return rows.filter(row => row.createdAt > now - PLAIN_SIGNAL_TTL_MS).sort((a, b) => b.createdAt - a.createdAt).slice(0, PLAIN_INBOX_MAX)
      .map(row => ({ id: row.id, senderId: row.senderId, kind: row.kind, emoji: row.emoji || null, createdAt: row.createdAt }));
  },
  async prune(now = Date.now()) {
    await db.delete(signalEvents).where(lt(signalEvents.createdAt, now - hourMs)).run();
    await db.delete(plainSignals).where(lt(plainSignals.createdAt, now - PLAIN_SIGNAL_TTL_MS)).run();
    await db.delete(sealedSignals).where(lt(sealedSignals.createdAt, now - SEALED_SIGNAL_TTL_MS)).run();
  },
};

export const settings = {
  async locationMode(userId) {
    const row = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).get();
    return row?.locationMode === 'halo' ? 'halo' : 'telegram';
  },
  async setLocationMode(userId, mode, now = Date.now()) {
    await db.insert(userSettings).values({ userId, locationMode: mode, updatedAt: now }).onConflictDoUpdate({
      target: userSettings.userId, set: { locationMode: mode, updatedAt: now },
    }).run();
    if (mode === 'halo') {
      // Switching to encrypted positions forgets the readable Telegram one straight away.
      await db.update(nativeLivePositions).set({ active: false, latitude: null, longitude: null, accuracy: null })
        .where(eq(nativeLivePositions.ownerId, userId)).run();
    } else {
      await db.delete(sealedLocations).where(eq(sealedLocations.ownerId, userId)).run();
    }
  },
};

export const sealedPositions = {
  // Replaces the owner's previous copies. `allowedViewer(viewerId)` checks contact + location grant.
  async put(ownerId, envelopes, allowedViewer, now = Date.now()) {
    const kept = [];
    for (const envelope of envelopes) {
      if (await allowedViewer(envelope.viewerId) && await keys.has(envelope.viewerId, envelope.deviceId)) kept.push(envelope);
    }
    await db.delete(sealedLocations).where(eq(sealedLocations.ownerId, ownerId)).run();
    for (const envelope of kept) {
      await db.insert(sealedLocations).values({
        id: `${ownerId}:${envelope.viewerId}:${envelope.deviceId}`, ownerId, viewerId: envelope.viewerId,
        deviceId: envelope.deviceId, envelope: packEnvelope(envelope), updatedAt: now,
      }).onConflictDoUpdate({ target: sealedLocations.id, set: { envelope: packEnvelope(envelope), updatedAt: now } }).run();
    }
    return new Set(kept.map(envelope => envelope.viewerId)).size;
  },
  async visibleTo(viewerId, deviceId, stillAllowed, now = Date.now()) {
    const rows = await db.select().from(sealedLocations).where(and(eq(sealedLocations.viewerId, viewerId), eq(sealedLocations.deviceId, deviceId))).all();
    const visible = [];
    for (const row of rows) {
      if (row.updatedAt < now - maxLocationAgeMs || !await stillAllowed(row.ownerId)) continue;
      visible.push({ ownerId: row.ownerId, envelope: unpackEnvelope(row.envelope), updatedAt: row.updatedAt });
    }
    return visible;
  },
  async forget(ownerId, viewerId) {
    await db.delete(sealedLocations).where(and(eq(sealedLocations.ownerId, ownerId), eq(sealedLocations.viewerId, viewerId))).run();
  },
  async prune(now = Date.now()) {
    await db.delete(sealedLocations).where(lt(sealedLocations.updatedAt, now - maxLocationAgeMs)).run();
  },
};
