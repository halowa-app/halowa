import { db } from 'sdk';
import { eq, or } from 'sdk/db';
import { contacts, nativeProfiles } from '../schema.js';
import { nativeStore } from './nativeStore.js';

export const contactId = (a, b) => `${Math.min(a, b)}:${Math.max(a, b)}`;

export async function syncNativeProfile(user) {
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim().slice(0, 100) || `Telegram ${user.id}`;
  const username = typeof user.username === 'string' ? user.username.slice(0, 64) : null;
  const profile = { userId: user.id, name, username, updatedAt: Date.now() };
  await db.insert(nativeProfiles).values(profile).onConflictDoUpdate({
    target: nativeProfiles.userId,
    set: { name, username, updatedAt: profile.updatedAt },
  }).run();
  return profile;
}

export async function listNativeContacts(user) {
  const self = await syncNativeProfile(user);
  const rows = await db.select().from(contacts).where(or(
    eq(contacts.requesterId, user.id), eq(contacts.inviteeId, user.id),
  )).all();
  const people = await Promise.all(rows.map(async row => {
    const otherId = row.requesterId === user.id ? row.inviteeId : row.requesterId;
    const profile = await db.select().from(nativeProfiles).where(eq(nativeProfiles.userId, otherId)).get();
    const approved = row.approved === true;
    return {
      id: otherId,
      name: profile?.name || `Telegram ${otherId}`,
      username: profile?.username || null,
      status: approved ? 'approved' : row.requesterId === user.id ? 'outgoing' : 'incoming',
      canSeeMe: approved && await nativeStore.hasGrant(user.id, otherId),
      canSeeThem: approved && await nativeStore.hasGrant(otherId, user.id),
    };
  }));
  return { self: { id: self.userId, name: self.name }, contacts: people };
}
