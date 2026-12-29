import { db } from 'sdk';
import { and, eq, lt } from 'sdk/db';
import { contactBlocks, contacts, inviteEvents, latestPositions, nativeLocationGrants, permissions, sealedLocations } from '../schema.js';

const pairId = (a, b) => `${Math.min(a, b)}:${Math.max(a, b)}`;
const permissionId = (owner, viewer) => `${owner}:${viewer}`;
const dayMs = 24 * 60 * 60 * 1000;

export const INVITES_PER_DAY = 20;
export const DECLINE_COOLDOWN_MS = 30 * dayMs;

export const store = {
  // Creates the invitation when allowed. Returns 'ok' | 'exists' | 'blocked' (refused less than 30 days ago)
  // | 'limited' (daily cap reached).
  // Whether the invitee has ever opened Halo is deliberately not part of the answer.
  async tryInvite(requesterId, inviteeId, now = Date.now()) {
    const id = pairId(requesterId, inviteeId);
    if (await db.select().from(contacts).where(eq(contacts.id, id)).get()) return 'exists';
    const block = await db.select().from(contactBlocks).where(eq(contactBlocks.id, permissionId(requesterId, inviteeId))).get();
    if (block && block.blockedUntil > now) return 'blocked';
    const sent = await db.select().from(inviteEvents).where(eq(inviteEvents.requesterId, requesterId)).all();
    if (sent.filter(event => event.createdAt > now - dayMs).length >= INVITES_PER_DAY) return 'limited';
    try {
      await db.insert(contacts).values({ id, requesterId, inviteeId, approved: false }).run();
    } catch (error) {
      // Two people inviting each other at the same moment: the second insert loses the race.
      if (await db.select().from(contacts).where(eq(contacts.id, id)).get()) return 'exists';
      throw error;
    }
    await db.insert(inviteEvents).values({ id: `${requesterId}:${inviteeId}:${now}`, requesterId, createdAt: now }).onConflictDoUpdate({
      target: inviteEvents.id, set: { createdAt: now },
    }).run();
    return 'ok';
  },
  async invite(requesterId, inviteeId, now = Date.now()) {
    return await this.tryInvite(requesterId, inviteeId, now) === 'ok';
  },
  async decline(inviteeId, requesterId, now = Date.now()) {
    await this.disconnect(inviteeId, requesterId);
    const id = permissionId(requesterId, inviteeId);
    const blockedUntil = now + DECLINE_COOLDOWN_MS;
    await db.insert(contactBlocks).values({ id, blockedUntil }).onConflictDoUpdate({
      target: contactBlocks.id, set: { blockedUntil },
    }).run();
  },
  async pruneInvites(now = Date.now()) {
    await db.delete(inviteEvents).where(lt(inviteEvents.createdAt, now - dayMs)).run();
    await db.delete(contactBlocks).where(lt(contactBlocks.blockedUntil, now)).run();
  },
  async accept(inviteeId, requesterId) {
    const result = await db.update(contacts).set({ approved: true }).where(and(
      eq(contacts.id, pairId(inviteeId, requesterId)),
      eq(contacts.requesterId, requesterId),
      eq(contacts.inviteeId, inviteeId),
    )).run();
    return result.rowsAffected > 0;
  },
  async isApproved(a, b) {
    const contact = await db.select().from(contacts).where(eq(contacts.id, pairId(a, b))).get();
    return contact?.approved === true;
  },
  async allow(ownerId, viewerId, epoch) {
    const position = await this.read(ownerId);
    if (!position?.active || position.epoch !== epoch) return false;
    const id = permissionId(ownerId, viewerId);
    await db.insert(permissions).values({ id, ownerId, viewerId, epoch }).onConflictDoUpdate({
      target: permissions.id,
      set: { viewerId, epoch },
    }).run();
    return true;
  },
  async revoke(ownerId, viewerId) {
    await db.delete(permissions).where(eq(permissions.id, permissionId(ownerId, viewerId))).run();
  },
  async disconnect(a, b) {
    await db.delete(contacts).where(eq(contacts.id, pairId(a, b))).run();
    await db.delete(permissions).where(eq(permissions.id, permissionId(a, b))).run();
    await db.delete(permissions).where(eq(permissions.id, permissionId(b, a))).run();
    await db.delete(nativeLocationGrants).where(eq(nativeLocationGrants.id, permissionId(a, b))).run();
    await db.delete(nativeLocationGrants).where(eq(nativeLocationGrants.id, permissionId(b, a))).run();
    await db.delete(sealedLocations).where(and(eq(sealedLocations.ownerId, a), eq(sealedLocations.viewerId, b))).run();
    await db.delete(sealedLocations).where(and(eq(sealedLocations.ownerId, b), eq(sealedLocations.viewerId, a))).run();
  },
  async canRead(ownerId, viewerId, epoch) {
    return Boolean(await db.select().from(permissions).where(and(
      eq(permissions.id, permissionId(ownerId, viewerId)), eq(permissions.epoch, epoch),
    )).get());
  },
  async start(ownerId, command, now) {
    // A generation is a millisecond timestamp created when a new sharing
    // session starts. Older or replayed starts never replace a newer session.
    if (Math.abs(command.generation - now) > 5 * 60_000) return false;
    const result = await db.run(`INSERT INTO latest_positions
      (owner_id, epoch, generation, sequence, interval_seconds, ciphertext, updated_at, active)
      VALUES (:owner_id, :epoch, :generation, :sequence, :interval_seconds, :ciphertext, :updated_at, 1)
      ON CONFLICT(owner_id) DO UPDATE SET
        epoch = excluded.epoch, generation = excluded.generation,
        sequence = excluded.sequence, interval_seconds = excluded.interval_seconds,
        ciphertext = excluded.ciphertext, updated_at = excluded.updated_at, active = 1
      WHERE excluded.generation > latest_positions.generation`, {
      ':owner_id': ownerId,
      ':epoch': command.epoch,
      ':generation': command.generation,
      ':sequence': command.sequence,
      ':interval_seconds': command.intervalSeconds,
      ':ciphertext': command.ciphertext,
      ':updated_at': now,
    });
    return result.rowsAffected > 0;
  },
  async update(ownerId, command, now) {
    const result = await db.update(latestPositions).set({
      sequence: command.sequence,
      ciphertext: command.ciphertext,
      updatedAt: now,
    }).where(and(
      eq(latestPositions.ownerId, ownerId),
      eq(latestPositions.epoch, command.epoch),
      eq(latestPositions.active, true),
      lt(latestPositions.sequence, command.sequence),
    )).run();
    return result.rowsAffected > 0;
  },
  async stop(ownerId, command, now) {
    const result = await db.update(latestPositions).set({
      sequence: command.sequence,
      ciphertext: null,
      updatedAt: now,
      active: false,
    }).where(and(
      eq(latestPositions.ownerId, ownerId),
      eq(latestPositions.epoch, command.epoch),
      eq(latestPositions.active, true),
      lt(latestPositions.sequence, command.sequence),
    )).run();
    if (result.rowsAffected > 0) {
      await db.delete(permissions).where(eq(permissions.ownerId, ownerId)).run();
      return true;
    }
    const previous = await this.read(ownerId);
    if (previous?.epoch === command.epoch && !previous.active && previous.sequence === command.sequence) {
      await db.delete(permissions).where(eq(permissions.ownerId, ownerId)).run();
      return true;
    }
    return false;
  },
  async read(ownerId) {
    return await db.select().from(latestPositions).where(eq(latestPositions.ownerId, ownerId)).get();
  },
};
