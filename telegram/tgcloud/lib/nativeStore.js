import { db } from 'sdk';
import { and, eq, lt, or } from 'sdk/db';
import { contacts, nativeLivePositions, nativeLocationGrants, sealedLocations } from '../schema.js';
import { isVisibleNativeLocation, maxLocationAgeMs } from './nativeLocation.js';

const pairId = (a, b) => `${Math.min(a, b)}:${Math.max(a, b)}`;
const grantId = (ownerId, viewerId) => `${ownerId}:${viewerId}`;

export const nativeStore = {
  async write(event) {
    const result = await db.run(`INSERT INTO native_live_positions
      (owner_id, message_id, started_at, event_at, update_id, latitude, longitude, accuracy, expires_at, active)
      VALUES (:owner_id, :message_id, :started_at, :event_at, :update_id, :latitude, :longitude, :accuracy, :expires_at, :active)
      ON CONFLICT(owner_id) DO UPDATE SET
        message_id = excluded.message_id, started_at = excluded.started_at,
        event_at = excluded.event_at, update_id = excluded.update_id,
        latitude = excluded.latitude, longitude = excluded.longitude,
        accuracy = excluded.accuracy, expires_at = excluded.expires_at, active = excluded.active
      WHERE excluded.started_at > native_live_positions.started_at
        OR (excluded.started_at = native_live_positions.started_at AND excluded.message_id > native_live_positions.message_id)
        OR (excluded.started_at = native_live_positions.started_at AND excluded.message_id = native_live_positions.message_id
            AND (excluded.event_at > native_live_positions.event_at
              OR (excluded.event_at = native_live_positions.event_at AND excluded.update_id > native_live_positions.update_id)))`, {
      ':owner_id': event.ownerId,
      ':message_id': event.messageId,
      ':started_at': event.startedAt,
      ':event_at': event.eventAt,
      ':update_id': event.updateId,
      ':latitude': event.latitude,
      ':longitude': event.longitude,
      ':accuracy': event.accuracy,
      ':expires_at': event.expiresAt,
      ':active': event.active ? 1 : 0,
    });
    return result.rowsAffected > 0;
  },
  async read(ownerId) {
    return await db.select().from(nativeLivePositions).where(eq(nativeLivePositions.ownerId, ownerId)).get();
  },
  async isApproved(a, b) {
    const contact = await db.select().from(contacts).where(eq(contacts.id, pairId(a, b))).get();
    return contact?.approved === true;
  },
  async setGrant(ownerId, viewerId, allowed) {
    const id = grantId(ownerId, viewerId);
    if (!allowed) {
      await db.delete(nativeLocationGrants).where(eq(nativeLocationGrants.id, id)).run();
      // Hiding your position also drops the encrypted copies already made for that person.
      await db.delete(sealedLocations).where(and(eq(sealedLocations.ownerId, ownerId), eq(sealedLocations.viewerId, viewerId))).run();
      return;
    }
    await db.insert(nativeLocationGrants).values({ id, ownerId, viewerId }).onConflictDoUpdate({
      target: nativeLocationGrants.id, set: { viewerId },
    }).run();
  },
  async hasGrant(ownerId, viewerId) {
    return Boolean(await db.select().from(nativeLocationGrants).where(eq(nativeLocationGrants.id, grantId(ownerId, viewerId))).get());
  },
  async visibleTo(ownerId, viewerId, now = Date.now()) {
    if (ownerId !== viewerId && (!await this.isApproved(ownerId, viewerId) || !await this.hasGrant(ownerId, viewerId))) return null;
    const position = await this.read(ownerId);
    if (!isVisibleNativeLocation(position, now)) return null;
    return { ownerId, latitude: position.latitude, longitude: position.longitude,
      accuracy: position.accuracy, updatedAt: position.eventAt, expiresAt: position.expiresAt };
  },
  async prune(now = Date.now()) {
    await db.update(nativeLivePositions).set({ active: false, latitude: null, longitude: null, accuracy: null })
      .where(and(eq(nativeLivePositions.active, true), or(
        lt(nativeLivePositions.expiresAt, now), lt(nativeLivePositions.eventAt, now - maxLocationAgeMs),
      ))).run();
  },
};
