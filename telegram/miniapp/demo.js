import { t } from './i18n.js';

export const demoMode = new URLSearchParams(window.location.search).get('demo') === '1';

const demoData = {
  self: { id: 9000, get name() { return t('you'); } },
  contacts: [
    { id: 9001, name: 'Léa', username: 'lea_demo', status: 'approved', canSeeMe: true, canSeeThem: true },
    { id: 9002, name: 'Camille', username: 'camille_demo', status: 'approved', canSeeMe: false, canSeeThem: true },
    { id: 9003, name: 'Yanis', username: 'yanis_demo', status: 'approved', canSeeMe: true, canSeeThem: false },
    { id: 9004, name: 'Noa', username: null, status: 'incoming', canSeeMe: false, canSeeThem: false },
  ],
  positions: [
    { ownerId: 9000, latitude: 48.8566, longitude: 2.3522, accuracy: 10, updatedAt: Date.now() - 15_000 },
    { ownerId: 9001, latitude: 48.8625, longitude: 2.3379, accuracy: 15, updatedAt: Date.now() - 45_000 },
    { ownerId: 9002, latitude: 48.8489, longitude: 2.3761, accuracy: 20, updatedAt: Date.now() - 120_000 },
  ],
};

// Signs received: encrypted ones as the inbox shows them once decrypted on the device, and a plain one.
export function demoInbox() {
  return [
    { id: 'demo-sign', senderId: 9001, kind: 'arrived', emoji: '🏡', at: Date.now() - 8 * 60_000 },
    // A plain sign, as the 48-hour copy of the bot's message shows it.
    { id: 'p:demo-plain', senderId: 9002, kind: 'fine', emoji: '😊', at: Date.now() - 20 * 3_600_000, plain: true },
    { id: 'demo-sign-2', senderId: 9001, kind: 'thinking', emoji: '💭', at: Date.now() - 26 * 3_600_000 },
  ];
}

export function demoCall(name, input = {}) {
  const person = demoData.contacts.find(contact => contact.id === input.contactId || contact.id === input.viewerId || contact.id === input.requesterId);
  switch (name) {
    case 'listNativeContacts':
      return { self: { ...demoData.self }, contacts: demoData.contacts.map(contact => ({ ...contact })) };
    case 'getNativeLocations':
      return { positions: demoData.positions.filter(position => input.ownerIds.includes(position.ownerId) &&
        (position.ownerId === demoData.self.id || demoData.contacts.some(contact => contact.id === position.ownerId && contact.status === 'approved' && contact.canSeeThem))) };
    case 'setNativeLocationGrant':
      if (!person || person.status !== 'approved') throw new Error(t('demoNotAllowed'));
      person.canSeeMe = input.allowed;
      return { allowed: input.allowed };
    case 'inviteNativeContact':
      if (!Number.isSafeInteger(input.inviteeId) || input.inviteeId <= 0 || demoData.contacts.some(contact => contact.id === input.inviteeId)) {
        throw new Error(t('demoPickFreeId'));
      }
      demoData.contacts.push({ id: input.inviteeId, name: null, username: null, status: 'outgoing', canSeeMe: false, canSeeThem: false });
      return { invited: true };
    case 'respondNativeContact':
      if (!person || person.status !== 'incoming') throw new Error(t('requestNotFound'));
      if (input.accepted) person.status = 'approved';
      else demoData.contacts = demoData.contacts.filter(contact => contact !== person);
      return { accepted: input.accepted };
    case 'removeNativeContact':
      if (!person) throw new Error(t('contactNotFound'));
      demoData.contacts = demoData.contacts.filter(contact => contact !== person);
      return { removed: true };
    default:
      throw new Error(t('demoUnavailable'));
  }
}
