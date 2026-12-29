import { db } from 'sdk';
import { eq, or } from 'sdk/db';
import { contacts, nativeProfiles } from '../schema.js';
import { nativeStore } from './nativeStore.js';
import { settings } from './sealed.js';

export const contactId = (a, b) => `${Math.min(a, b)}:${Math.max(a, b)}`;

// Telegram signs photo_url inside initData; still, only keep an https address on a Telegram host.
export function safePhotoUrl(value) {
  if (typeof value !== 'string' || value.length > 512) return null;
  try {
    const url = new URL(value);
    const host = url.hostname;
    const telegramHost = host === 't.me' || host.endsWith('.t.me') || host === 'telegram.org' ||
      host.endsWith('.telegram.org') || host.endsWith('.telegram-cdn.org');
    return url.protocol === 'https:' && telegramHost ? url.href : null;
  } catch {
    return null;
  }
}

export async function syncNativeProfile(user) {
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim().slice(0, 100) || `Telegram ${user.id}`;
  const username = typeof user.username === 'string' ? user.username.slice(0, 64) : null;
  const photoUrl = safePhotoUrl(user.photo_url);
  const languageCode = typeof user.language_code === 'string' ? user.language_code.slice(0, 16) : null;
  const profile = { userId: user.id, name, username, photoUrl, languageCode, updatedAt: Date.now() };
  await db.insert(nativeProfiles).values(profile).onConflictDoUpdate({
    target: nativeProfiles.userId,
    set: { name, username, photoUrl, languageCode, updatedAt: profile.updatedAt },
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
    const approved = row.approved === true;
    const status = approved ? 'approved' : row.requesterId === user.id ? 'outgoing' : 'incoming';
    // Someone you invited stays anonymous until they accept: inviting an ID must not reveal who it is.
    // An incoming request shows its sender, who chose to reveal themselves by inviting.
    const profile = status === 'outgoing' ? null
      : await db.select().from(nativeProfiles).where(eq(nativeProfiles.userId, otherId)).get();
    return {
      id: otherId,
      name: status === 'outgoing' ? null : profile?.name || `Telegram ${otherId}`,
      username: profile?.username || null,
      photoUrl: profile?.photoUrl || null,
      status,
      canSeeMe: approved && await nativeStore.hasGrant(user.id, otherId),
      canSeeThem: approved && await nativeStore.hasGrant(otherId, user.id),
    };
  }));
  return { self: { id: self.userId, name: self.name, photoUrl: self.photoUrl }, contacts: people,
    settings: { locationMode: await settings.locationMode(user.id) } };
}
