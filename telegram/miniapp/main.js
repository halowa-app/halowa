import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import '@fontsource-variable/inter';
import './style.css';
import { demoCall, demoInbox, demoMode } from './demo.js';
import { LANGUAGES, currentLanguage, loadLanguage, t, translateDocument } from './i18n.js';
import { receiveLocations, receiveSigns, registerDevice, sealLocation, sealSign } from './secure.js';
import { KIND_EMOJI, SIGN_EMOJI, SIGNAL_KINDS, emojiFile } from './signs.js';
import { haloCode, inviteLink, parseHaloCode } from './haloId.js';
import qrcode from 'qrcode-generator';

maplibregl.setWorkerUrl(mapWorkerUrl);

const webApp = window.Telegram?.WebApp;
const $ = id => document.getElementById(id);
const state = { self: null, contacts: [], positions: [], markers: new Map(), map: null, focused: false, tab: 'signals',
  signalRecipients: new Set(), signalKind: null, signalEmoji: null, recipientsRestored: false, sheet: null, sending: false,
  // 'plain': a Telegram message from the bot. 'sealed': end-to-end encrypted, read in Halo. Chosen per device.
  signalMode: localStorage.getItem('halo.signalMode') === 'sealed' ? 'sealed' : 'plain',
  // 'telegram': live location in the bot chat. 'halo': encrypted by this app, only while it is open. Stored on the server.
  locationMode: 'telegram', inbox: [], ownPoint: null, locationWatch: null, lastLocationPush: 0, deviceReady: null };

// Preset signs: "fine" first, then the phrase list in t('phrases') order.
const PHRASE_KINDS = SIGNAL_KINDS.slice(1);
const phraseOf = kind => kind === 'fine' ? t('fineTitle') : t('phrases')[PHRASE_KINDS.indexOf(kind)];
const nameOf = id => state.contacts.find(contact => contact.id === id)?.name || `Telegram ${id}`;
const listOf = ids => new Intl.ListFormat(currentLanguage(), { type: 'conjunction' }).format(ids.map(nameOf));

// One stroke family (24px grid, 2.25 stroke, round caps), authored inline so the Mini App stays dependency-free.
const ICONS = {
  lock: '<rect width="16" height="11" x="4" y="11" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  navigation: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  pin: '<path d="M20 10c0 4.99-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 14.99 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  map: '<path d="M14.1 5.55a2 2 0 0 0 1.8 0l3.65-1.83A1 1 0 0 1 21 4.62v12.76a1 1 0 0 1-.55.9l-4.56 2.27a2 2 0 0 1-1.78 0l-4.22-2.1a2 2 0 0 0-1.78 0l-3.66 1.83A1 1 0 0 1 3 19.38V6.62a1 1 0 0 1 .55-.9L8.1 3.45a2 2 0 0 1 1.8 0z"/><path d="M15 5.76v15"/><path d="M9 3.24v15"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  send: '<path d="M14.54 21.69a.5.5 0 0 0 .94-.03l6.5-19a.5.5 0 0 0-.64-.63l-19 6.5a.5.5 0 0 0-.02.93l7.93 3.18a2 2 0 0 1 1.11 1.11z"/><path d="m21.85 2.15-10.94 10.94"/>',
  qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/>',
  archive: '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
  reply: '<path d="M9 17 4 12l5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  copy: '<rect width="13" height="13" x="8" y="8" rx="3"/><path d="M4 16c-1.1 0-2-.9-2-2V5c0-1.66 1.34-3 3-3h9c1.1 0 2 .9 2 2"/>',
  userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c4.65 0 8.6 2.97 9.94 6.65a1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.44 2.49"/><path d="M14.08 14.16a3 3 0 0 1-4.24-4.24"/><path d="M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14"/><path d="m2 2 20 20"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
};

function iconSvg(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

function icon(name) {
  const node = create('span', name === 'chevron' ? 'icon icon-flip' : 'icon');
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = iconSvg(name);
  return node;
}

function hydrateIcons(root = document) {
  for (const node of root.querySelectorAll('[data-icon]')) node.innerHTML = iconSvg(node.dataset.icon);
}

let toastTimer = 0;
function setStatus(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
  // The map has no sheet any more: messages worth reading (not the routine "updated" ones) show briefly above its bubbles.
  if (!error && [t('updating'), t('upToDate'), t('mapUpdated')].includes(message)) return;
  // On the map above its bubbles; on the other screens above the tabs.
  const toast = $(state.tab === 'map' ? 'map-toast' : 'toast');
  if (!toast) return;
  $(state.tab === 'map' ? 'toast' : 'map-toast')?.classList.add('hidden');
  toast.textContent = message;
  toast.classList.toggle('error', error);
  toast.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.add('hidden'), error ? 6000 : 3500);
}

function call(name, input = {}) {
  return new Promise((resolve, reject) => {
    if (demoMode) {
      try { return resolve(demoCall(name, input)); }
      catch (error) { return reject(error); }
    }
    if (!webApp?.initData || !webApp?.Serverless?.call) return reject(new Error(t('openFromTelegram')));
    webApp.Serverless.call(name, input, (error, result) => error ? reject(new Error(error.message || t('connectionError'))) : resolve(result));
  });
}

// An emoji as Apple's image, with the character kept as alt text (copy, screen readers, a failed load).
function emojiImg(emoji) {
  const img = document.createElement('img');
  img.className = 'emoji-img';
  img.alt = emoji;
  img.draggable = false;
  img.decoding = 'async';
  img.addEventListener('error', () => img.replaceWith(document.createTextNode(emoji)), { once: true });
  img.src = emojiFile(emoji);
  return img;
}
function emojiNode(emoji, className = 'emoji') {
  const node = create('span', className);
  node.append(emojiImg(emoji));
  return node;
}

function initials(name) {
  return (name || '?').trim().slice(0, 1).toUpperCase();
}

function elapsed(when) {
  const minutes = Math.max(0, Math.floor((Date.now() - when) / 60000));
  if (minutes < 1) return t('justNow');
  if (minutes < 60) return t('minutesAgo', { n: minutes });
  return t('hoursAgo', { n: Math.floor(minutes / 60) });
}

function create(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function button(text, onClick, className = '', iconName = null) {
  const node = create('button', className);
  node.type = 'button';
  if (iconName) node.append(icon(iconName));
  node.append(document.createTextNode(text));
  node.addEventListener('click', onClick);
  return node;
}

// The person's Telegram profile photo when their privacy settings share it; otherwise their initial
// on a stable candy colour, so someone keeps the same bubble on the map, in lists and in pickers.
function avatar(person) {
  const node = create('span', 'avatar', initials(person?.name));
  node.dataset.tone = String((Math.abs(Number(person?.id) || 0) % 6) + 1);
  node.setAttribute('aria-hidden', 'true');
  if (typeof person?.photoUrl === 'string' && person.photoUrl.startsWith('https://')) {
    const photo = create('img');
    photo.alt = '';
    photo.decoding = 'async';
    photo.referrerPolicy = 'no-referrer';
    photo.addEventListener('error', () => photo.remove());
    photo.addEventListener('load', () => node.classList.add('has-photo'));
    photo.src = person.photoUrl;
    node.append(photo);
  }
  return node;
}

function openBot() {
  const url = 'https://t.me/halowa_bot';
  if (webApp?.openTelegramLink) webApp.openTelegramLink(url);
  else window.location.href = url;
}

function popupContent(person, point, own) {
  const node = create('div');
  node.append(create('strong', '', own ? t('you') : person.name));
  node.append(create('span', '', t('positionAt', { time: elapsed(point.updatedAt) })));
  return node;
}

// Keeps a focused marker above the sheet instead of hidden beneath it.
function focusPoint(point, zoom = 15) {
  if (!state.map) return;
  const visible = state.sheet?.visibleHeight() || 0;
  state.map.flyTo({ center: [point.longitude, point.latitude], zoom, offset: [0, -visible / 2], duration: 900 });
}

const HALO_GLOW = '<svg viewBox="0 0 85 56" xmlns="http://www.w3.org/2000/svg"><path d="M0 24.98A43 43 0 0 0 82.29 0L41.15 12.49Z" fill="url(#halo-gradient)"/><defs><radialGradient id="halo-gradient" cx="0" cy="0" r="1" gradientTransform="translate(41.1461 12.4899) rotate(90) scale(43)" gradientUnits="userSpaceOnUse"><stop stop-color="#579DFF"/><stop offset="1" stop-color="#57C4FF" stop-opacity="0"/></radialGradient></defs></svg>';

function renderMarkers() {
  if (!state.map) return;
  const next = new Map();
  for (const point of state.positions) {
    const own = point.ownerId === state.self?.id;
    const person = own ? state.self : approvedPeople().find(contact => contact.id === point.ownerId);
    if (!person) continue;
    let marker = state.markers.get(point.ownerId);
    if (!marker) {
      const node = create('div', own ? 'marker own' : 'marker');
      if (own) {
        const glow = create('span', 'marker-glow');
        glow.innerHTML = HALO_GLOW;
        node.append(glow);
      } else {
        node.append(create('span', 'marker-ring'));
      }
      node.append(avatar(person), create('span', 'marker-name', own ? t('you') : person.name));
      // The coordinate sits at the centre of the 56px bubble, not at the top of the marker.
      marker = new maplibregl.Marker({ element: node, anchor: 'top', offset: [0, -28] })
        .setLngLat([point.longitude, point.latitude])
        .setPopup(new maplibregl.Popup({ offset: 12, closeButton: false }).setDOMContent(popupContent(person, point, own)))
        .addTo(state.map);
    } else {
      marker.setLngLat([point.longitude, point.latitude]);
      marker.getPopup()?.setDOMContent(popupContent(person, point, own));
    }
    marker.getElement().classList.toggle('fresh', !own && Date.now() - point.updatedAt < 60_000);
    next.set(point.ownerId, marker);
  }
  for (const [id, marker] of state.markers) if (!next.has(id)) marker.remove();
  state.markers = next;
  if (!state.focused && state.positions.length && state.tab === 'map') {
    const point = state.positions.find(value => value.ownerId === state.self?.id) || state.positions[0];
    focusPoint(point, 13);
    state.focused = true;
  }
}

function renderPeople() {
  fillStories($('map-stories'), true);
  const container = $('people');
  container.replaceChildren();
  const approved = approvedPeople();
  if (!approved.length) {
    container.append(create('p', 'empty', t('emptyCircle')));
    return;
  }
  for (const person of approved) {
    const point = state.positions.find(position => position.ownerId === person.id);
    const row = create(point ? 'button' : 'div', point ? 'person-row live' : 'person-row');
    if (point) {
      row.type = 'button';
      row.setAttribute('aria-label', t('seeOnMap', { name: person.name, time: elapsed(point.updatedAt) }));
      row.addEventListener('click', () => focusPoint(point));
    }
    row.append(avatar(person));
    const copy = create('div', 'person-copy');
    copy.append(create('strong', '', person.name));
    copy.append(create('small', '', point ? t('sharedAt', { time: elapsed(point.updatedAt) }) : person.canSeeThem ? t('notShared') : t('notAllowed')));
    row.append(copy);
    if (point) {
      const go = create('span', 'row-go');
      go.append(icon('navigation'));
      row.append(go);
    }
    container.append(row);
  }
}

async function mutate(name, input) {
  try {
    setStatus(t('updating'));
    await call(name, input);
    await loadContacts();
    setStatus(t('upToDate'));
  } catch (error) {
    setStatus(error.message, true);
  }
}

const contactOrder = { incoming: 0, approved: 1, outgoing: 2 };

// ───────────── Halo codes: QR, scanner, invite links ─────────────

// The QR code as one SVG path, dark modules on white, with the 4-module quiet zone scanners need.
function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const size = count + 8;
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) if (qr.isDark(row, col)) path += `M${col + 4} ${row + 4}h1v1h-1z`;
  }
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-hidden="true"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="currentColor"/></svg>`;
}

function openQr() {
  if (!state.self?.id) return;
  $('qr-code').innerHTML = qrSvg(inviteLink(state.self.id));
  $('qr-text').textContent = haloCode(state.self.id);
  haptic('step');
  openDialog('qr-modal');
}

// Telegram's share sheet, where the person picks the chat themselves.
function shareInviteLink() {
  const link = inviteLink(state.self.id);
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t('shareText'))}`;
  if (webApp?.openTelegramLink) webApp.openTelegramLink(url);
  else navigator.clipboard?.writeText(link).then(() => setStatus(t('linkCopied')), () => setStatus(t('copyFailed'), true));
}

function setInviteHelp(error = '') {
  const help = $('invite-help');
  help.textContent = error || t('inviteHint');
  help.classList.toggle('error', Boolean(error));
  $('invite-id').setAttribute('aria-invalid', String(Boolean(error)));
}

// A code read by the scanner, from a link, or from the bot: shown in the field for the person to confirm.
function fillInviteCode(id) {
  showTab('contacts');
  $('invite-id').value = haloCode(id);
  setInviteHelp();
  setStatus(t('codeReceived'));
  haptic('success');
}

// Telegram's own QR scanner (Bot API 6.4+). It reads Halo QR codes and typed-out links alike.
function scanCode() {
  if (!webApp?.showScanQrPopup || !webApp.isVersionAtLeast?.('6.4')) { setStatus(t('scanUnavailable'), true); return; }
  webApp.showScanQrPopup({ text: t('scanHint') }, text => {
    const id = parseHaloCode(text);
    if (!id) { haptic('error'); return false; }
    if (id === state.self?.id) { setInviteHelp(t('ownCode')); haptic('error'); return true; }
    fillInviteCode(id);
    return true;
  });
}

// ?add=<code> from the bot's button (a scanned QR code opened with the phone camera), or t.me/…?startapp=add-<code>.
function receiveInviteCode() {
  const text = new URLSearchParams(window.location.search).get('add') || webApp?.initDataUnsafe?.start_param || '';
  const id = text && parseHaloCode(text.startsWith('add-') ? text.slice(4) : text);
  if (id && id !== state.self?.id) fillInviteCode(id);
}

function renderContacts() {
  $('my-id').textContent = state.self?.id ? haloCode(state.self.id) : '—';
  const container = $('contacts');
  container.replaceChildren();
  const incoming = state.contacts.filter(contact => contact.status === 'incoming').length;
  $('contacts-badge').textContent = incoming ? String(incoming) : '';
  $('contacts-badge').classList.toggle('hidden', !incoming);
  $('tab-contacts').setAttribute('aria-label', incoming ? t('pendingInvites', { n: incoming }) : t('tabContacts'));
  if (!state.contacts.length) container.append(create('p', 'empty', t('noContacts')));
  const rank = person => (person.status === 'approved' && aside().has(person.id) ? 3 : contactOrder[person.status] ?? 4);
  const sorted = [...state.contacts].sort((a, b) => rank(a) - rank(b));
  for (const person of sorted) {
    const isAside = person.status === 'approved' && aside().has(person.id);
    const card = create('article', `contact-card ${person.status}${isAside ? ' aside' : ''}`);
    const head = create('div', 'contact-head');
    head.append(avatar(person));
    const title = create('div', 'contact-title');
    // An invitee stays anonymous until they accept, so only their ID is known.
    title.append(create('strong', '', person.name || haloCode(person.id)));
    const handle = create('small', '', person.status === 'outgoing' ? t('invitationSent') : person.username ? `@${person.username}` : haloCode(person.id));
    // @username and IDs are Latin text: keep them left-to-right inside Arabic, Persian or Hebrew.
    if (person.status !== 'outgoing') handle.dir = 'ltr';
    title.append(handle);
    head.append(title);
    card.append(head);
    if (person.status === 'incoming') {
      card.append(create('p', 'contact-note', t('wantsToJoin')));
      const actions = create('div', 'contact-actions');
      actions.append(button(t('accept'), () => mutate('respondNativeContact', { requesterId: person.id, accepted: true }), 'action-primary', 'check'));
      actions.append(button(t('decline'), () => mutate('respondNativeContact', { requesterId: person.id, accepted: false })));
      card.append(actions);
    } else if (person.status === 'outgoing') {
      card.append(create('p', 'contact-note', t('waitingApproval')));
      card.append(button(t('cancel'), () => mutate('removeNativeContact', { contactId: person.id }), 'text-action'));
    } else {
      card.append(create('p', 'contact-note', isAside ? t('asideNote') : person.canSeeMe ? t('canSeeYou') : t('hiddenFromThem')));
      const actions = create('div', 'contact-actions');
      if (isAside) actions.append(button(t('bringBack'), () => setAside(person, false), 'action-primary', 'undo'));
      actions.append(button(person.canSeeMe ? t('hideMyLocation') : t('allowMyLocation'),
        () => mutate('setNativeLocationGrant', { viewerId: person.id, allowed: !person.canSeeMe }),
        person.canSeeMe ? '' : 'action-primary', person.canSeeMe ? 'eyeOff' : 'eye'));
      if (!isAside) actions.append(button(t('setAside'), () => setAside(person, true), '', 'archive'));
      actions.append(button(t('remove'), () => mutate('removeNativeContact', { contactId: person.id }), 'action-danger'));
      card.append(actions);
    }
    container.append(card);
  }
}

// People set aside are kept as contacts (nothing changes on the server or for them) but left out of the circle,
// the story bubbles and the map, until they are brought back. The choice stays on this device.
const asideKey = () => `halo.aside.${state.self?.id}`;
let asideIds = null;
const aside = () => (asideIds ??= new Set(demoMode ? [] : readJson(asideKey(), [])));
const approvedPeople = () => state.contacts.filter(contact => contact.status === 'approved' && !aside().has(contact.id));

function setAside(person, on) {
  if (on) aside().add(person.id);
  else aside().delete(person.id);
  if (!demoMode) localStorage.setItem(asideKey(), JSON.stringify([...aside()]));
  state.signalRecipients.delete(person.id);
  haptic('step');
  setStatus(t(on ? 'setAsideDone' : 'broughtBack', { name: person.name || haloCode(person.id) }));
  renderContacts();
  renderSignals();
  renderMarkers();
  renderPeople();
}
const recipientsKey = () => `halo.recipients.${state.self?.id}`;
const seenKey = () => `halo.seen.${state.self?.id}`;
const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
// "Je vais bien." on a chip or a drawer reads better without its final full stop.
const shortPhrase = kind => phraseOf(kind).replace(/[.。!！]\s*$/u, '');
const currentEmoji = () => state.signalEmoji || (state.signalKind ? KIND_EMOJI[state.signalKind] : '❤️');
// The line above the signs: the encryption note only when encryption is on; otherwise nothing (the demo's how-to in demo).
const defaultNote = () => state.signalMode === 'sealed' ? t('signNoteSealed') : demoMode ? t('demoSlide') : '';

function toggleRecipient(id, on) {
  if (on) state.signalRecipients.add(id);
  else state.signalRecipients.delete(id);
  haptic('step');
  renderSendState();
}

// Contacts past the twelve that fit around the circle get a plain checkbox row under it.
function recipientChoice(person) {
  const label = create('label', 'recipient');
  const checkbox = create('input');
  checkbox.type = 'checkbox';
  checkbox.checked = state.signalRecipients.has(person.id);
  checkbox.addEventListener('change', () => toggleRecipient(person.id, checkbox.checked));
  const check = create('span', 'recipient-check');
  check.append(icon('check'));
  label.append(checkbox, avatar(person), create('span', 'recipient-name', person.name), check);
  return label;
}

const ORBIT_MAX = 12;

function orbitPerson(person, index, count, named) {
  const node = button('', () => toggleRecipient(person.id, !state.signalRecipients.has(person.id)), 'orbit-person');
  node.style.setProperty('--a', `${-90 + (360 / count) * index}deg`);
  node.dataset.id = String(person.id);
  node.setAttribute('aria-label', person.name);
  const check = create('span', 'orbit-check');
  check.append(icon('check'));
  node.append(avatar(person), check);
  if (named) node.append(create('span', 'orbit-name', person.name));
  return node;
}

// The last sign a person sent sits on their avatar; it opens their sheet. Tapping the avatar still picks them as a recipient.
const lastSignOf = id => state.inbox.find(sign => sign.senderId === id);
const unreadFrom = id => { const last = lastSignOf(id); return Boolean(last && last.at > (readJson(seenKey(), {})[id] || 0)); };
function orbitSign(person, index, count) {
  const last = lastSignOf(person.id);
  if (!last) return null;
  const unread = unreadFrom(person.id);
  const node = button('', () => openStory(person), `orbit-sign${unread ? ' unread' : ''}`);
  node.style.setProperty('--a', `${-90 + (360 / count) * index}deg`);
  node.setAttribute('aria-label', t(unread ? 'storyUnread' : 'storyOpen', { name: person.name }));
  const emoji = emojiNode(last.emoji || KIND_EMOJI[last.kind], 'emoji');
  emoji.setAttribute('aria-hidden', 'true');
  node.append(emoji);
  return node;
}

function renderSignals() {
  const people = approvedPeople();
  if (!state.recipientsRestored && state.self) {
    // The people you signed last time are ticked again.
    state.recipientsRestored = true;
    const saved = demoMode ? people.slice(0, 2).map(person => person.id) : readJson(recipientsKey(), []);
    for (const id of saved) state.signalRecipients.add(id);
  }
  const ids = new Set(people.map(person => person.id));
  for (const id of state.signalRecipients) if (!ids.has(id)) state.signalRecipients.delete(id);

  const orbit = $('orbit-people');
  orbit.replaceChildren();
  const shown = people.slice(0, ORBIT_MAX);
  const named = shown.length <= 6;
  $('orbit').style.setProperty('--av-max', `${shown.length <= 6 ? 52 : shown.length <= 9 ? 44 : 38}px`);
  $('orbit').classList.toggle('named', named);
  shown.forEach((person, index) => {
    orbit.append(orbitPerson(person, index, shown.length, named));
    const badge = orbitSign(person, index, shown.length);
    if (badge) orbit.append(badge);
  });
  if (!people.length) {
    const invite = button('', () => showTab('contacts'), 'orbit-person orbit-invite', 'userPlus');
    invite.style.setProperty('--a', '-90deg');
    invite.setAttribute('aria-label', t('addPerson'));
    orbit.append(invite);
  }
  const extra = $('signal-extra');
  extra.replaceChildren(...people.slice(ORBIT_MAX).map(recipientChoice));
  extra.classList.toggle('hidden', people.length <= ORBIT_MAX);

  const chips = $('signal-phrases');
  chips.replaceChildren();
  for (const kind of SIGNAL_KINDS) {
    const chip = button('', () => { state.signalKind = kind; haptic('step'); renderSendState(); }, 'sign-chip');
    chip.dataset.kind = kind;
    const emoji = emojiNode(KIND_EMOJI[kind]);
    emoji.setAttribute('aria-hidden', 'true');
    chip.append(emoji, create('span', '', shortPhrase(kind)));
    chips.append(chip);
  }
  $('encrypt-signs').checked = state.signalMode === 'sealed';
  $('signal-note').textContent = people.length ? defaultNote() : t('addApprovedFirst');
  renderSendState();
  renderStories();
}

// Everything that follows the chosen sign, emoji and people, without rebuilding the lists.
function renderSendState() {
  const kind = state.signalKind;
  const ids = [...state.signalRecipients];
  for (const chip of document.querySelectorAll('.sign-chip')) chip.setAttribute('aria-pressed', String(chip.dataset.kind === kind));
  for (const node of document.querySelectorAll('.orbit-person[data-id]')) {
    node.setAttribute('aria-pressed', String(state.signalRecipients.has(Number(node.dataset.id))));
  }
  $('orbit-title').textContent = kind ? phraseOf(kind) : t('orbitAsk');
  if ($('orbit-emoji').dataset.emoji !== currentEmoji()) {
    $('orbit-emoji').dataset.emoji = currentEmoji();
    $('orbit-emoji').replaceChildren(emojiImg(currentEmoji()));
  }
  $('emoji-button').setAttribute('aria-label', t('changeEmoji', { emoji: currentEmoji() }));
  $('popout-top').textContent = kind ? shortPhrase(kind) : t('pickSign');
  $('popout-bottom').textContent = ids.length ? listOf(ids) : t('pickPeopleShort');
  const ready = Boolean(kind && ids.length);
  $('send-rail').classList.toggle('ready', ready);
  $('rail-label').textContent = !kind ? t('pickSign') : !ids.length ? t('pickPeopleShort') : t('slideToSend');
  $('rail-thumb').setAttribute('aria-disabled', String(!ready));
  $('orbit-for').textContent = ids.length ? t('forNames', { names: listOf(ids) }) : t('pickPeopleShort');
}

// Stories: one bubble per person, a lilac ring while an encrypted sign from them is unread.
// "My location" on the map: centre it on my own position. Without one yet, a real user
// is sent to the bot to start sharing it.
function focusMe() {
  const point = state.positions.find(value => value.ownerId === state.self?.id) || state.ownPoint;
  if (point) focusPoint(point);
  else if (demoMode) setStatus(t('noPosition'));
  else { setStatus(t('noPosition')); openBot(); }
}

function renderStories() {
  fillStories($('stories'), false);
  fillStories($('map-stories'), true);
  const seen = readJson(seenKey(), {});
  const unread = approvedPeople().some(person => state.inbox.some(sign => sign.senderId === person.id && sign.at > (seen[person.id] || 0)));
  $('map-badge').classList.toggle('hidden', !unread);
}

// One bubble per person, newest sign first. On the map the row starts with "My location", each bubble shows
// whether that person shares a position (green ring), and a tap opens an unread sign or else centres the map on them.
function fillStories(list, onMap) {
  list.replaceChildren();
  const seen = readJson(seenKey(), {});
  const item = node => { const wrap = create('div', 'story'); wrap.setAttribute('role', 'listitem'); wrap.append(node); return wrap; };
  const action = (name, iconName, onClick, extra = '') => {
    const node = button('', onClick, `story-button story-invite ${extra}`.trim());
    const ring = create('span', 'story-ring');
    ring.append(icon(iconName));
    node.append(ring, create('span', 'story-name', name));
    return item(node);
  };
  if (onMap) list.append(action(t('myLocation'), 'pin', focusMe, 'story-share'));
  else list.append(action(t('invite'), 'userPlus', () => showTab('contacts')));
  const people = approvedPeople().map(person => ({ person, last: state.inbox.find(sign => sign.senderId === person.id) }))
    .sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0));
  for (const { person, last } of people) {
    const unread = Boolean(last && last.at > (seen[person.id] || 0));
    const point = onMap ? state.positions.find(position => position.ownerId === person.id) : null;
    const open = () => (onMap && point && !unread ? focusPoint(point) : openStory(person));
    const node = button('', open, `story-button${unread ? ' unread' : ''}${point ? ' live' : ''}`);
    node.setAttribute('aria-label', unread ? t('storyUnread', { name: person.name })
      : point ? t('seeOnMap', { name: person.name, time: elapsed(point.updatedAt) }) : person.name);
    const bubble = create('span', 'story-ring');
    bubble.append(avatar(person));
    if (last) {
      const badge = emojiNode(last.emoji || KIND_EMOJI[last.kind], 'story-emoji emoji');
      badge.setAttribute('aria-hidden', 'true');
      bubble.append(badge);
    }
    node.append(bubble, create('span', 'story-name', person.name));
    list.append(item(node));
  }
  if (onMap) list.append(action(t('invite'), 'userPlus', () => showTab('contacts')));
}

// A person's sheet: their three latest signs (how each one came), then Reply, and Map when they share a position.
function openStory(person) {
  const signs = state.inbox.filter(sign => sign.senderId === person.id);
  const name = create('h2', '', person.name);
  name.id = 'story-name';
  const point = state.positions.find(position => position.ownerId === person.id);
  const title = create('div', 'story-title');
  title.append(name, create('span', '', point ? t('positionAt', { time: elapsed(point.updatedAt) }) : t('notShared')));
  $('story-head').replaceChildren(avatar(person), title);
  const list = $('story-list');
  list.replaceChildren();
  if (!signs.length) list.append(create('p', 'empty', t('noSignReceived')));
  for (const sign of signs.slice(0, 3)) {
    const row = create('div', 'story-item');
    const emoji = emojiNode(sign.emoji || KIND_EMOJI[sign.kind], 'story-item-emoji emoji');
    emoji.setAttribute('aria-hidden', 'true');
    const copy = create('span', 'inbox-copy');
    const meta = create('span', 'story-meta');
    const how = create('span', `story-how${sign.plain ? '' : ' sealed'}`);
    if (!sign.plain) how.append(icon('lock'));
    how.append(document.createTextNode(t(sign.plain ? 'viaTelegram' : 'inboxEncrypted')));
    meta.append(create('span', '', elapsed(sign.at)), how);
    copy.append(create('strong', '', phraseOf(sign.kind)), meta);
    row.append(emoji, copy);
    list.append(row);
  }
  if (signs.length > 3) list.append(create('p', 'story-more', t('signsKept')));
  const actions = create('div', 'story-actions');
  actions.append(button(t('reply'), () => replyTo(person), 'pill-button story-reply', 'reply'));
  if (point) actions.append(button(t('tabMap'), () => { closeDialog('story-modal'); showTab('map'); focusPoint(point); }, 'pill-button pill-light', 'pin'));
  list.append(actions);
  if (signs.length) {
    const seen = readJson(seenKey(), {});
    seen[person.id] = signs[0].at;
    localStorage.setItem(seenKey(), JSON.stringify(seen));
    renderStories();
    renderSignals();
  }
  openDialog('story-modal');
}

// Reply: that person alone becomes the recipient; choosing the sign and sliding stay the usual gesture.
function replyTo(person) {
  closeDialog('story-modal');
  state.signalRecipients.clear();
  state.signalRecipients.add(person.id);
  showTab('signals');
  haptic('step');
  renderSendState();
  $('signal-note').textContent = t('replyTo', { name: person.name });
}

// From the bot's "Open Halo": ?inbox=<sender id> opens that person; ?inbox=1 (encrypted, names no one) the newest unread.
function openInboxFromLink(value) {
  const person = /^\d+$/.test(value || '') && value !== '1' ? approvedPeople().find(contact => String(contact.id) === value) : null;
  if (person) openStory(person);
  else if (value) openFirstUnreadStory();
}

function openFirstUnreadStory() {
  const seen = readJson(seenKey(), {});
  const sign = state.inbox.find(item => item.at > (seen[item.senderId] || 0));
  const person = sign && approvedPeople().find(contact => contact.id === sign.senderId);
  if (person) openStory(person);
}

// The grid is built once (its images load and decode while the sheet is still closed); opening only marks the current emoji.
const POPOUT_SHOW_MS = 320;
let popoutPressedAt = -Infinity;

function buildEmojiGrid() {
  const grid = $('emoji-grid');
  if (grid.childElementCount) return;
  for (const emoji of SIGN_EMOJI) {
    const node = button('', () => {
      // Picking the sign's own emoji is the same as keeping the default.
      state.signalEmoji = state.signalKind && emoji === KIND_EMOJI[state.signalKind] ? null : emoji;
      haptic('step');
      renderSendState();
      closeDialog('emoji-modal');
    }, 'emoji-choice emoji');
    node.dataset.emoji = emoji;
    node.append(emojiImg(emoji));
    grid.append(node);
  }
}

function openEmojiPicker() {
  buildEmojiGrid();
  $('emoji-button').closest('.popout')?.classList.remove('is-open');
  for (const node of $('emoji-grid').children) node.setAttribute('aria-pressed', String(node.dataset.emoji === currentEmoji()));
  $('emoji-default').classList.toggle('hidden', !state.signalEmoji);
  openDialog('emoji-modal');
}

let dialogReturn = null;
// Whether the last input was a finger or mouse. After a tap, closing a sheet does not give the focus back to the
// button that opened it: on the emoji button that focus kept the popout open, with a focus ring, under the finger.
let pointerInput = true;
document.addEventListener('pointerdown', () => { pointerInput = true; }, true);
document.addEventListener('keydown', () => { pointerInput = false; }, true);
let dialogOpenedAt = -Infinity;
function openDialog(id) {
  dialogOpenedAt = performance.now();
  dialogReturn = document.activeElement;
  $(id).classList.remove('hidden');
  $(id).querySelector('[data-close]').focus({ preventScroll: true });
}
function closeDialog(id) {
  if ($(id).classList.contains('hidden')) return;
  $(id).classList.add('hidden');
  if (!pointerInput) dialogReturn?.focus?.({ preventScroll: true });
  else document.activeElement?.blur?.();
  dialogReturn = null;
  if (id === 'emoji-modal') $('emoji-button').closest('.popout').classList.remove('is-open');
}

const inboxKey = () => `halo.inbox.${state.self?.id}`;

async function loadInbox() {
  if (demoMode || !state.self) return;
  try {
    await state.deviceReady;
    // Encrypted signs are decrypted here and deleted from the server; plain ones are a 48-hour copy of the bot's message.
    const [{ opened, unreadable }, plain] = await Promise.all([
      receiveSigns(call, state.self.id),
      call('listPlainSignals', {}).then(result => result.signals).catch(() => []),
    ]);
    const received = [...opened, ...plain.filter(sign => SIGNAL_KINDS.includes(sign.kind)).map(sign => ({
      id: `p:${sign.id}`, senderId: sign.senderId, kind: sign.kind,
      emoji: SIGN_EMOJI.includes(sign.emoji) ? sign.emoji : null, at: sign.createdAt, plain: true }))];
    const known = new Set(state.inbox.map(item => item.id));
    const fresh = received.filter(item => !known.has(item.id));
    if (fresh.length) {
      state.inbox = [...fresh, ...state.inbox].sort((a, b) => b.at - a.at).slice(0, 60);
      localStorage.setItem(inboxKey(), JSON.stringify(state.inbox));
      if (opened.length) haptic('success');
    }
    renderSignals();
    renderStories();
    if (unreadable) { $('signal-note').textContent = t('inboxUnreadable'); setStatus(t('inboxUnreadable'), true); }
  } catch (error) {
    console.warn('Halo inbox', error);
  }
}

// Sends for real outside the demo. Resolves to the ids of the people the sign reached.
async function sendSign(kind, emoji) {
  const recipientIds = [...state.signalRecipients];
  const note = $('signal-note');
  if (!recipientIds.length) { note.textContent = t('pickAtLeastOne'); return []; }
  if (demoMode) {
    note.textContent = t('demoConfirmed', { phrase: phraseOf(kind), n: recipientIds.length });
    setStatus(t('fakeSignalConfirmed'));
    return recipientIds;
  }
  if (state.sending) return [];
  state.sending = true;
  try {
    const sealed = state.signalMode === 'sealed';
    const result = sealed
      ? await call('sendSignal', { mode: 'sealed', recipientIds,
        envelopes: await sealSign(call, state.self.id, recipientIds, { kind, emoji, at: Date.now() }) })
      : await call('sendSignal', { mode: 'plain', kind, emoji, recipientIds });
    const reached = sealed ? recipientIds.filter(id => !result.noKey.includes(id)) : result.delivered;
    const parts = [];
    if (reached.length) parts.push(t('signSent', { n: reached.length }));
    if (result.unreachable.length) parts.push(t(sealed ? 'sealedNoNotice' : 'signUnreachable', { names: listOf(result.unreachable) }));
    if (result.noKey.length) parts.push(t('signNoKey', { names: listOf(result.noKey) }));
    note.textContent = parts.join(' ');
    if (!reached.length) haptic('error');
    // The ball only says "Sent to …": who was not reached shows as a message once it has gone.
    const missed = parts.slice(reached.length ? 1 : 0);
    if (reached.length && missed.length) {
      const warn = result.noKey.length > 0 || (!sealed && result.unreachable.length > 0);
      window.setTimeout(() => setStatus(missed.join(' '), warn), 2200);
    }
    return reached;
  } catch (error) {
    note.textContent = error.message;
    haptic('error');
    return [];
  } finally {
    state.sending = false;
  }
}

function haptic(kind) {
  try {
    if (kind === 'success') webApp?.HapticFeedback?.notificationOccurred('success');
    else if (kind === 'error') webApp?.HapticFeedback?.notificationOccurred('error');
    else if (kind === 'step') webApp?.HapticFeedback?.selectionChanged();
    else webApp?.HapticFeedback?.impactOccurred('light');
    if (!webApp?.HapticFeedback) navigator.vibrate?.(kind === 'success' ? [25, 50, 25] : kind === 'error' ? 45 : 12);
  } catch { /* Haptics are optional on unsupported devices. */ }
}

// One heavy stroke: the third heartbeat is two of them, one on "Sending…" and one on "Sent to …".
function stroke() {
  try {
    if (webApp?.HapticFeedback) webApp.HapticFeedback.impactOccurred('heavy');
    else navigator.vibrate?.(45);
  } catch { /* Haptics are optional on unsupported devices. */ }
}

// One heartbeat in two strokes, like a heart: a strong beat, then a softer one 120 ms later, felt and seen on the ball.
function heartbeat(ball) {
  try {
    const feedback = webApp?.HapticFeedback;
    if (feedback) {
      feedback.impactOccurred('heavy');
      window.setTimeout(() => feedback.impactOccurred('medium'), 120);
    } else {
      navigator.vibrate?.([40, 90, 22]);
    }
  } catch { /* Haptics are optional on unsupported devices. */ }
  if (!ball || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  ball.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)', offset: 0.3 }, { transform: 'scale(1)', offset: 0.5 },
    { transform: 'scale(1.07)', offset: 0.68 }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' });
}

// Slide to send, then hold: at the end of the rail the bar closes into a ball under the finger,
// the ball beats three times while its ring fills (the third beat sends), then flies to the emoji, grows, and fades away.
const HOLD_MS = 2600;
// Two heartbeats while the ring fills. The third is split over the send: its first stroke as "Sending…" appears,
// its second as "Sent to …" appears.
const BEATS = [650, 1625];
const BALL = 96;

function initializeRail() {
  const rail = $('send-rail');
  const thumb = $('rail-thumb');
  const ball = $('send-ball');
  let phase = 'idle';
  let drag = null;
  let x = 0;
  let raf = 0;
  let startedAt = 0;
  let beat = 0;
  let timer = 0;
  const dir = () => (document.documentElement.dir === 'rtl' ? -1 : 1);
  const maxX = () => Math.max(0, rail.clientWidth - thumb.offsetWidth - 8);
  const place = (value, settle = false) => {
    x = value;
    rail.classList.toggle('settling', settle);
    rail.style.setProperty('--x', `${value}px`);
    thumb.setAttribute('aria-valuenow', String(Math.round((value / Math.max(1, maxX())) * 100)));
  };
  const box = (left, top, width, height, radius) => Object.assign(ball.style, {
    left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, borderRadius: radius });
  const onRail = () => { const r = rail.getBoundingClientRect(); box(r.left, r.top, r.width, r.height, `${r.height / 2}px`); };
  // A percentage keeps the ball round through the springy growth.
  const circle = (cx, cy, size) => box(cx - size / 2, cy - size / 2, size, size, '50%');
  const ready = () => Boolean(state.signalKind && state.signalRecipients.size) && !state.sending;

  const refuse = () => {
    $('signal-note').textContent = !approvedPeople().length ? t('addApprovedFirst') : !state.signalKind ? t('pickSign') : t('pickAtLeastOne');
    haptic('error');
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      rail.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 260 });
    }
  };

  const tick = now => {
    if (phase !== 'ball') return;
    const held = now - startedAt;
    while (beat < BEATS.length && held >= BEATS[beat]) { heartbeat(ball); beat += 1; }
    ball.style.setProperty('--p', `${Math.min(100, (held / HOLD_MS) * 100)}%`);
    if (held >= HOLD_MS) { send(); return; }
    raf = requestAnimationFrame(tick);
  };

  const toBall = () => {
    phase = 'ball';
    const r = thumb.getBoundingClientRect();
    // Under the finger, kept fully on screen.
    const cx = Math.min(Math.max(r.left + r.width / 2, BALL / 2 + 10), window.innerWidth - BALL / 2 - 10);
    const cy = r.top + r.height / 2;
    ball.className = 'send-ball';
    ball.style.setProperty('--p', '0%');
    ball.style.transition = 'none';
    onRail();
    void ball.offsetWidth;
    ball.style.transition = '';
    ball.classList.add('morph');
    rail.classList.add('morphing');
    // No tick here: the only vibrations of a send are its three heartbeats.
    circle(cx, cy, r.height);
    $('signal-note').textContent = t('keepHolding');
    timer = window.setTimeout(() => {
      if (phase !== 'ball') return;
      circle(cx, cy, BALL);
      ball.classList.add('holding');
      startedAt = performance.now();
      beat = 0;
      raf = requestAnimationFrame(tick);
    }, 180);
  };

  // The finale is choreographed with the Web Animations API on transform and opacity only,
  // so it stays smooth on phones and every step can be cancelled cleanly.
  const veil = $('send-veil');
  const wave = ball.querySelector('.ball-wave');
  const ballEmoji = $('ball-emoji');
  const ballText = $('ball-text');
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = (node, frames, options) => node.animate(frames, { fill: 'both', ...options });
  const wait = ms => new Promise(resolve => { timer = window.setTimeout(resolve, ms); });
  const swapText = (text, shown) => {
    play(ballText, [{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-in' }).finished.then(() => {
      ballText.textContent = text;
      shown?.();
      play(ballText, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'ease-out' });
    });
  };

  const resetBall = () => {
    for (const animation of [...ball.getAnimations({ subtree: true }), ...veil.getAnimations()]) animation.cancel();
    window.clearTimeout(timer);
    ball.className = 'send-ball hidden';
    ball.style.transition = '';
    veil.classList.add('hidden');
    phase = 'idle';
    renderSendState();
  };

  // The rail comes back from below in a fade, once the ball has gone.
  const railBack = delay => {
    rail.classList.remove('morphing');
    place(0);
    if (!calm()) rail.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
  };

  // Released too early: the ball closes back into the rail, then cross-fades with it.
  const backToRail = () => {
    window.clearTimeout(timer);
    ball.classList.remove('holding');
    ball.classList.add('morph', 'back');
    onRail();
    timer = window.setTimeout(() => {
      rail.classList.remove('morphing');
      place(0, true);
      play(ball, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' }).finished.then(resetBall, resetBall);
    }, 280);
  };

  // Sent (or refused): content fades, the ball breathes out and dissolves, the veil lifts, the rail returns.
  const dissolve = delay => {
    timer = window.setTimeout(() => {
      // The screen behind is reset while the veil still covers it, so nothing jumps when it shows again.
      renderSendState();
      play(ballEmoji, [{ opacity: 1 }, { opacity: 0, transform: 'scale(.9)' }], { duration: 220, easing: 'ease-in' });
      play(ballText, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-in' });
      const out = play(ball, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: calm() ? 'scale(1)' : 'scale(1.12)' }],
        { duration: 560, delay: 120, easing: 'cubic-bezier(.4, 0, .2, 1)' });
      play(veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 520, delay: 180, easing: 'ease-out' });
      railBack(360);
      out.finished.then(resetBall, resetBall);
    }, delay);
  };

  const send = async () => {
    phase = 'sent';
    cancelAnimationFrame(raf);
    window.clearTimeout(timer);
    const kind = state.signalKind;
    const emoji = currentEmoji();
    // From the small ball under the finger to a big disc centred on the emoji button.
    const from = ball.getBoundingClientRect();
    const target = $('emoji-button').getBoundingClientRect();
    const size = Math.min(window.innerWidth - 24, window.innerHeight * 0.56, 380);
    const cx = Math.min(Math.max(target.left + target.width / 2, size / 2 + 12), window.innerWidth - size / 2 - 12);
    const cy = Math.max(target.top + target.height / 2, size / 2 + 12);
    const dx = from.left + from.width / 2 - cx;
    const dy = from.top + from.height / 2 - cy;
    const k = from.width / size;
    for (const animation of ball.getAnimations()) animation.cancel();
    ball.style.transition = 'none';
    ball.classList.remove('holding', 'morph', 'back');
    ball.classList.add('grown');
    circle(cx, cy, size);
    ballEmoji.replaceChildren(emojiImg(emoji));
    ballText.textContent = t('signSending');
    // First stroke of the third heartbeat, as "Sending…" fades in.
    window.setTimeout(() => { if (phase === 'sent') stroke(); }, calm() ? 160 : 580);

    veil.classList.remove('hidden');
    play(veil, [{ opacity: 0 }, { opacity: 1 }], { duration: 460, easing: 'ease-out' });
    if (calm()) {
      play(ball, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
      play(ballEmoji, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 120 });
      play(ballText, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 160 });
    } else {
      const at = `translate(${dx}px, ${dy}px)`;
      // A small breath in under the finger, then the flight, a soft overshoot and the settle.
      play(ball, [
        { transform: `${at} scale(${k})` },
        { transform: `${at} scale(${k * 0.86})`, offset: 0.12 },
        { transform: 'translate(0, 0) scale(1.03)', offset: 0.8 },
        { transform: 'translate(0, 0) scale(1)' },
      ], { duration: 760, easing: 'cubic-bezier(.3, .7, .2, 1)' });
      play(wave, [{ opacity: 0.5, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.45)' }], { duration: 1100, delay: 600, easing: 'cubic-bezier(.2, .7, .3, 1)' });
      play(ballEmoji, [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.14)', offset: 0.6 }, { opacity: 1, transform: 'scale(1)' }],
        { duration: 600, delay: 380, easing: 'ease-out' });
      play(ballText, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 580, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    }

    // The result fades in only once the ball has landed, even when the server answers at once.
    const [reached] = await Promise.all([sendSign(kind, emoji), wait(calm() ? 300 : 900)]);
    if (phase !== 'sent') return;
    if (reached.length) {
      // Second stroke of the third heartbeat, as "Sent to …" appears.
      swapText(t('sentTo', { names: listOf(reached) }), () => { if (phase === 'sent') stroke(); });
      // The emoji was for this message only; the people stay ticked for next time.
      state.signalKind = null;
      state.signalEmoji = null;
      if (!demoMode) localStorage.setItem(recipientsKey(), JSON.stringify([...state.signalRecipients]));
      dissolve(1800);
    } else {
      ball.classList.add('failed');
      swapText($('signal-note').textContent);
      dissolve(2800);
    }
  };

  const cancel = () => {
    if (phase === 'drag') { phase = 'idle'; place(0, true); return; }
    if (phase !== 'ball') return;
    phase = 'cancel';
    cancelAnimationFrame(raf);
    haptic('start');
    $('signal-note').textContent = defaultNote();
    backToRail();
  };

  thumb.addEventListener('pointerdown', event => {
    if (phase !== 'idle') return;
    if (!ready()) { refuse(); return; }
    event.preventDefault();
    try { thumb.setPointerCapture(event.pointerId); } catch { /* The pointer already left. */ }
    phase = 'drag';
    drag = { id: event.pointerId, start: event.clientX, origin: x };
    rail.classList.remove('settling');
  });
  thumb.addEventListener('pointermove', event => {
    if (phase !== 'drag' || event.pointerId !== drag?.id) return;
    const max = maxX();
    place(Math.max(0, Math.min(max, drag.origin + (event.clientX - drag.start) * dir())));
    if (x >= max - 1) toBall();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    thumb.addEventListener(name, event => {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      cancel();
    });
  }
  // Keyboard and switch users: hold Enter or Space on the slider instead of sliding.
  thumb.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (event.repeat || phase !== 'idle') return;
    if (!ready()) { refuse(); return; }
    place(maxX());
    toBall();
  });
  thumb.addEventListener('keyup', event => { if (event.key === 'Enter' || event.key === ' ') cancel(); });
  thumb.addEventListener('blur', () => { if (!drag) cancel(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { drag = null; cancel(); } });
  window.addEventListener('resize', () => { if (phase === 'idle') place(0); });
}

// Map-view bottom sheet: tracks the finger 1:1, projects release momentum, snaps, and can be grabbed mid-flight.
function initializeSheet() {
  const sheet = $('sheet');
  const grip = $('sheet-grip');
  const handle = $('sheet-handle');
  const active = () => state.tab === 'map' && window.matchMedia('(max-width: 759px)').matches;
  let snaps = [0, 0, 0];
  let index = 1;
  let drag = null;

  const measure = () => {
    const height = sheet.offsetHeight;
    const peek = Math.max(0, height - 200);
    snaps = [0, Math.max(0, Math.min(peek, height - Math.round(window.innerHeight * 0.42))), peek];
  };
  const currentY = () => new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42;
  const setY = (y, settle) => {
    sheet.classList.toggle('settling', settle);
    sheet.style.setProperty('--sheet-y', `${y}px`);
  };
  const snapTo = next => {
    index = Math.max(0, Math.min(snaps.length - 1, next));
    setY(snaps[index], true);
    handle.setAttribute('aria-label', index === 0 ? t('collapsePanel') : t('expandPanel'));
  };
  const rubberband = (overshoot, dimension) => (overshoot * dimension * 0.55) / (dimension + 0.55 * Math.abs(overshoot));
  const project = velocity => (velocity / 1000) * 0.998 / (1 - 0.998);

  grip.addEventListener('pointerdown', event => {
    if (!active() || event.target.closest('button:not(.handle)')) return;
    measure();
    const y = currentY();
    setY(y, false);
    drag = { id: event.pointerId, startY: event.clientY, origin: y, y, moved: false, history: [{ y: event.clientY, t: performance.now() }] };
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const delta = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(delta) < 8) return;
    drag.moved = true;
    const max = snaps[snaps.length - 1];
    let y = drag.origin + delta;
    if (y < 0) y = -rubberband(-y, sheet.offsetHeight);
    else if (y > max) y = max + rubberband(y - max, sheet.offsetHeight);
    drag.y = y;
    setY(y, false);
    drag.history.push({ y: event.clientY, t: performance.now() });
    if (drag.history.length > 6) drag.history.shift();
  });
  const release = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const { moved, history, y } = drag;
    drag = null;
    if (!moved) {
      if (event.type === 'pointerup' && event.target.closest('.handle')) snapTo(index === 0 ? 1 : index - 1);
      else snapTo(index);
      return;
    }
    const first = history[0];
    const last = history[history.length - 1];
    const velocity = last.t > first.t ? ((last.y - first.y) / (last.t - first.t)) * 1000 : 0;
    const projected = y + project(velocity);
    let nearest = 0;
    snaps.forEach((snap, i) => { if (Math.abs(snap - projected) < Math.abs(snaps[nearest] - projected)) nearest = i; });
    snapTo(nearest);
  };
  grip.addEventListener('pointerup', release);
  grip.addEventListener('pointercancel', release);
  handle.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); snapTo(index === 0 ? 1 : index - 1); }
  });
  window.addEventListener('resize', () => { if (active()) { measure(); setY(snaps[index], false); } });

  return {
    reset() { if (active()) { measure(); index = 1; setY(snaps[index], false); } },
    visibleHeight() { return active() ? Math.max(0, sheet.offsetHeight - currentY()) : 0; },
  };
}

async function loadPositions() {
  if (!state.self || document.hidden) return;
  const ownerIds = [state.self.id, ...state.contacts.filter(contact => contact.status === 'approved').map(contact => contact.id)].slice(0, 50);
  try {
    const [native, sealed] = await Promise.all([
      call('getNativeLocations', { ownerIds }),
      demoMode ? [] : state.deviceReady.then(() => receiveLocations(call, state.self.id)).catch(error => { console.warn('Halo sealed locations', error); return []; }),
    ]);
    // Newest point per person, whether it came from Telegram or was decrypted here; your own point comes from this device.
    const latest = new Map();
    for (const point of [...(native.positions || []), ...sealed, ...(state.ownPoint ? [state.ownPoint] : [])]) {
      const previous = latest.get(point.ownerId);
      if (!previous || point.updatedAt > previous.updatedAt) latest.set(point.ownerId, point);
    }
    state.positions = [...latest.values()];
    renderMarkers();
    renderPeople();
    setStatus(t('mapUpdated'));
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function loadContacts() {
  const result = await call('listNativeContacts');
  state.self = result.self;
  state.contacts = result.contacts || [];
  if (!demoMode) state.locationMode = result.settings?.locationMode === 'halo' ? 'halo' : 'telegram';
  if (!state.inbox.length) state.inbox = JSON.parse(localStorage.getItem(inboxKey()) || '[]');
  renderPrivacy();
  renderContacts();
  renderSignals();
  if (state.locationMode === 'halo') { startSealedSharing(); pushSealedLocation(true); }
  else stopSealedSharing();
  await loadPositions();
  state.inboxLoaded = loadInbox();
}

function renderPrivacy() {
  const halo = state.locationMode === 'halo';
  for (const input of document.querySelectorAll('input[name="location-mode"]')) input.checked = input.value === state.locationMode;
  $('share-title').textContent = t(halo ? 'locationHalo' : 'shareTitle');
  $('share-text').textContent = t(halo ? 'locationEncryptedOn' : 'shareText');
  $('open-bot').classList.toggle('hidden', halo);
  $('map-footnote').textContent = t(halo ? 'locationHaloHint' : 'mapFootnote');
}

// Encrypted location: read on this device, sealed for each contact you allow, only while Halo is visible.
function startSealedSharing() {
  if (demoMode || state.locationWatch !== null || document.hidden) return;
  if (!navigator.geolocation) { setStatus(t('locationNeedsPermission'), true); return; }
  state.locationWatch = navigator.geolocation.watchPosition(position => {
    const { latitude, longitude, accuracy } = position.coords;
    state.ownPoint = { ownerId: state.self.id, latitude, longitude, accuracy: Math.min(accuracy, 1500), updatedAt: Date.now(), sealed: true };
    pushSealedLocation();
  }, () => setStatus(t('locationNeedsPermission'), true), { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 });
}

function stopSealedSharing() {
  if (state.locationWatch !== null) navigator.geolocation.clearWatch(state.locationWatch);
  state.locationWatch = null;
  state.ownPoint = null;
}

async function pushSealedLocation(force = false) {
  if (demoMode || !state.ownPoint || state.locationMode !== 'halo') return;
  if (!force && Date.now() - state.lastLocationPush < 30_000) return;
  state.lastLocationPush = Date.now();
  try {
    const viewers = state.contacts.filter(contact => contact.status === 'approved' && contact.canSeeMe).map(contact => contact.id);
    const { latitude, longitude, accuracy, updatedAt } = state.ownPoint;
    const envelopes = await sealLocation(call, state.self.id, viewers, { latitude, longitude, accuracy, at: updatedAt });
    await call('putSealedLocation', { envelopes });
  } catch (error) {
    console.warn('Halo sealed location', error);
  }
}

async function chooseLocationMode(mode) {
  if (mode === state.locationMode) return;
  const previous = state.locationMode;
  state.locationMode = mode;
  renderPrivacy();
  try {
    if (!demoMode) await call('setLocationMode', { mode });
    setStatus(t(mode === 'halo' ? 'locationHaloOn' : 'locationSaved'));
    haptic('success');
    if (mode === 'halo') { startSealedSharing(); pushSealedLocation(true); }
    else stopSealedSharing();
    loadPositions();
  } catch (error) {
    state.locationMode = previous;
    renderPrivacy();
    setStatus(error.message, true);
  }
}

// ───────────── Settings: language ─────────────
// "Automatic" follows Telegram's language; a choice is kept on this device and applied by reloading the page.
const LANGUAGE_KEY = 'halo.language';
function initializeLanguagePicker() {
  // Each language in its own words (the phone's ICU data does not always know them all).
  const NATIVE = { en: 'English', ar: 'العربية', be: 'Беларуская', ca: 'Català', cs: 'Čeština', de: 'Deutsch', es: 'Español',
    fa: 'فارسی', fi: 'Suomi', fr: 'Français', he: 'עברית', hr: 'Hrvatski', hu: 'Magyar', id: 'Bahasa Indonesia',
    it: 'Italiano', kk: 'Қазақ', ko: '한국어', ms: 'Bahasa Melayu', nb: 'Norsk (bokmål)', nl: 'Nederlands', pl: 'Polski',
    'pt-br': 'Português (Brasil)', ro: 'Română', ru: 'Русский', sk: 'Slovenčina', sr: 'Српски', sv: 'Svenska',
    tr: 'Türkçe', uk: 'Українська', uz: 'Oʻzbek' };
  const name = code => NATIVE[code] || code;
  const chosen = localStorage.getItem(LANGUAGE_KEY) || '';
  const options = [['', t('languageAuto')], ...LANGUAGES.map(code => [code, name(code)])
    .sort((x, y) => x[1].localeCompare(y[1], currentLanguage()))];
  $('language-current').textContent = chosen ? name(chosen) : t('languageAuto');
  const list = $('language-list');
  list.replaceChildren(...options.map(([code, label]) => {
    const option = button('', () => choose(code), 'language-option');
    option.setAttribute('role', 'radio');
    option.setAttribute('aria-checked', String(code === chosen));
    if (code) option.lang = code;
    const text = create('span', '', label);
    // "Same as Telegram" also says which language that is.
    if (!code) text.append(document.createElement('br'), create('small', '', name(currentLanguage())));
    option.append(text, create('span', 'choice-dot'));
    return option;
  }));
  const choose = code => {
    closeDialog('language-modal');
    if (code === chosen) return;
    if (code) localStorage.setItem(LANGUAGE_KEY, code);
    else localStorage.removeItem(LANGUAGE_KEY);
    haptic('step');
    // Come back to Settings after the reload.
    sessionStorage.setItem('halo.tab', 'settings');
    window.location.reload();
  };
  $('language-button').addEventListener('click', () => {
    openDialog('language-modal');
    list.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'center' });
  });
}

// ───────────── Settings: FAQ ─────────────
function openFaq() {
  const list = $('faq-list');
  if (!list.childElementCount) {
    list.replaceChildren(...t('faq').map(([question, answer]) => {
      const item = create('details', 'faq-item');
      const summary = create('summary');
      summary.append(create('span', '', question), icon('chevron'));
      item.append(summary, create('p', '', answer));
      return item;
    }));
  }
  openDialog('faq-modal');
}

function showTab(tab) {
  state.tab = tab;
  const contacts = tab === 'contacts';
  const signals = tab === 'signals';
  const settings = tab === 'settings';
  const map = tab === 'map';
  $('app').classList.remove('view-map', 'view-signals', 'view-contacts', 'view-settings');
  $('app').classList.add(`view-${tab}`);
  for (const [name, id] of [['map', 'tab-map'], ['signals', 'tab-signals'], ['contacts', 'tab-contacts'], ['settings', 'tab-settings']]) {
    $(id).classList.toggle('active', name === tab);
    $(id).setAttribute('aria-selected', String(name === tab));
  }
  $('map-panel').classList.toggle('hidden', !map);
  $('signals-panel').classList.toggle('hidden', !signals);
  $('contacts-panel').classList.toggle('hidden', !contacts);
  $('settings-panel').classList.toggle('hidden', !settings);
  $('sheet-title').textContent = t(settings ? 'tabSettings' : 'yourCircle');
  $('refresh').classList.toggle('hidden', settings);
  $('sheet').scrollTop = 0;
  if (map) {
    requestAnimationFrame(() => {
      state.map?.resize();
      state.sheet?.reset();
      if (!state.focused && state.positions.length) renderMarkers();
    });
  }
}

// Real full screen on phones (Telegram 8.0+): the map runs edge to edge under the status bar,
// and the layout keeps clear of the device notch and of Telegram's floating Close / menu buttons.
function applySafeArea() {
  const device = webApp?.safeAreaInset || {};
  const telegram = webApp?.contentSafeAreaInset || {};
  const root = document.documentElement.style;
  root.setProperty('--halo-safe-top', `${(device.top || 0) + (telegram.top || 0)}px`);
  root.setProperty('--halo-safe-bottom', `${(device.bottom || 0) + (telegram.bottom || 0)}px`);
  state.map?.resize();
}

function enterFullscreen() {
  if (!webApp) return;
  try {
    webApp.expand();
    const atLeast = version => webApp.isVersionAtLeast?.(version);
    // Dragging the sheet or the map must not swipe the Mini App closed.
    if (atLeast('7.7')) webApp.disableVerticalSwipes();
    if (!atLeast('8.0')) return;
    for (const name of ['safeAreaChanged', 'contentSafeAreaChanged', 'fullscreenChanged']) webApp.onEvent(name, applySafeArea);
    webApp.onEvent('fullscreenFailed', event => console.warn('Halo full screen', event?.error));
    applySafeArea();
    // Desktop clients would cover the whole monitor: full screen is for phones only.
    if (['ios', 'android', 'android_x'].includes(webApp.platform) && !webApp.isFullscreen) webApp.requestFullscreen();
  } catch (error) {
    console.warn('Halo full screen', error);
  }
}

async function initialize() {
  await loadLanguage(localStorage.getItem(LANGUAGE_KEY) || webApp?.initDataUnsafe?.user?.language_code || navigator.language);
  translateDocument();
  hydrateIcons();
  if (demoMode) {
    $('demo-badge').classList.remove('hidden');
    $('open-bot').textContent = t('demo');
    // The map credits sit just left of the badge, whose width depends on the language and the font.
    const makeRoom = () => document.documentElement.style.setProperty('--top-right-taken', `${$('demo-badge').offsetWidth + 8}px`);
    makeRoom();
    document.fonts?.ready.then(makeRoom);
  }
  try {
    const page = getComputedStyle(document.documentElement).getPropertyValue('--cream').trim() || '#ffffff';
    webApp?.setHeaderColor?.(page);
    webApp?.setBackgroundColor?.(page);
  } catch { /* Older Telegram clients ignore custom chrome colours. */ }
  state.map = new maplibregl.Map({ container: 'map', style: '/map-style.json', center: [2.3522, 48.8566], zoom: 5.5, attributionControl: false });
  state.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  state.map.on('error', event => { if (event.error) console.error('Map error', event.error); });
  state.map.once('load', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  state.sheet = initializeSheet();
  $('open-bot').addEventListener('click', () => demoMode ? setStatus(t('demoNoLocation')) : openBot());
  $('refresh').addEventListener('click', () => {
    const refresh = $('refresh');
    refresh.classList.remove('spinning');
    void refresh.offsetWidth;
    refresh.classList.add('spinning');
    loadContacts().catch(error => setStatus(error.message, true));
  });
  $('tab-map').addEventListener('click', () => showTab('map'));
  $('tab-signals').addEventListener('click', () => showTab('signals'));
  $('tab-contacts').addEventListener('click', () => showTab('contacts'));
  showTab('signals');
  // Draw the signs screen at once; the circle fills in when the contacts arrive.
  renderSignals();
  // The popout opens on mouse hover and, on a touch screen, as soon as the finger presses the button; the picker
  // then opens once the drawers are out, so the animation is seen. A touch is handled from pointerdown to pointerup
  // here rather than by the click, which Android sends late and cancels when the finger moves a little.
  const emojiButton = $('emoji-button');
  const popout = emojiButton.closest('.popout');
  const openSoon = () => {
    const wait = Math.max(0, POPOUT_SHOW_MS - (performance.now() - popoutPressedAt));
    if (wait && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) window.setTimeout(openEmojiPicker, wait);
    else openEmojiPicker();
  };
  let touchPress = null;
  emojiButton.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') popout.classList.add('is-open'); });
  emojiButton.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') popout.classList.remove('is-open'); });
  emojiButton.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') return;
    touchPress = event.pointerId;
    emojiButton.setPointerCapture?.(event.pointerId);
    popout.classList.add('is-open');
    popoutPressedAt = performance.now();
  });
  emojiButton.addEventListener('pointerup', event => {
    if (event.pointerId !== touchPress) return;
    touchPress = null;
    // Lifted on the button, or close to it: open. Dragged well away: let go without opening.
    const r = emojiButton.getBoundingClientRect();
    const near = event.clientX > r.left - 24 && event.clientX < r.right + 24 && event.clientY > r.top - 24 && event.clientY < r.bottom + 24;
    if (near) openSoon();
    else popout.classList.remove('is-open');
  });
  emojiButton.addEventListener('pointercancel', () => { touchPress = null; popout.classList.remove('is-open'); });
  // Mouse and keyboard (Enter, Space) still open from the click; the click that follows a touch is ignored.
  let lastTouchUp = -Infinity;
  emojiButton.addEventListener('pointerup', event => { if (event.pointerType !== 'mouse') lastTouchUp = performance.now(); }, true);
  emojiButton.addEventListener('click', event => {
    if (event.detail && performance.now() - lastTouchUp < 800) return;
    if (!event.detail) popoutPressedAt = -Infinity;
    openSoon();
  });
  // No image menu or text selection on a long press.
  emojiButton.addEventListener('contextmenu', event => event.preventDefault());
  buildEmojiGrid();
  $('emoji-default').addEventListener('click', () => { state.signalEmoji = null; renderSendState(); closeDialog('emoji-modal'); });
  for (const id of ['emoji-modal', 'story-modal', 'qr-modal', 'language-modal', 'faq-modal']) {
    $(id).addEventListener('click', event => {
      // A sheet that opens under the finger receives the click of the touch that opened it: not a tap on the backdrop.
      if (event.target === $(id) && performance.now() - dialogOpenedAt < 450) return;
      if (event.target === $(id) || event.target.closest('[data-close]')) closeDialog(id);
    });
  }
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeDialog('emoji-modal'); closeDialog('story-modal'); closeDialog('qr-modal'); closeDialog('language-modal'); closeDialog('faq-modal'); } });
  // The same choice from the top bar of the Signs screen and from Settings.
  const setSealed = on => {
    state.signalMode = on ? 'sealed' : 'plain';
    localStorage.setItem('halo.signalMode', state.signalMode);
    $('encrypt-signs').checked = on;
    $('settings-encrypt').checked = on;
    $('signal-note').textContent = defaultNote();
    haptic('step');
  };
  $('encrypt-signs').addEventListener('change', event => setSealed(event.target.checked));
  $('settings-encrypt').addEventListener('change', event => setSealed(event.target.checked));
  $('settings-encrypt').checked = state.signalMode === 'sealed';
  $('settings-faq').addEventListener('click', openFaq);
  $('settings-bot').addEventListener('click', () => (demoMode ? setStatus(t('demoNoLocation')) : openBot()));
  $('tab-settings').addEventListener('click', () => showTab('settings'));
  initializeLanguagePicker();
  const backTo = sessionStorage.getItem('halo.tab');
  if (backTo) { sessionStorage.removeItem('halo.tab'); showTab(backTo); }

  for (const input of document.querySelectorAll('input[name="location-mode"]')) {
    input.addEventListener('change', () => { if (input.checked) chooseLocationMode(input.value); });
  }
  initializeRail();
  $('copy-id').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(haloCode(state.self.id)); setStatus(t('idCopied')); haptic('success'); }
    catch { setStatus(t('copyFailed'), true); }
  });
  $('show-qr').addEventListener('click', openQr);
  $('share-link').addEventListener('click', shareInviteLink);
  $('scan-qr').addEventListener('click', scanCode);
  $('invite-id').addEventListener('input', () => setInviteHelp());
  $('invite-form').addEventListener('submit', event => {
    event.preventDefault();
    const inviteeId = parseHaloCode($('invite-id').value);
    if (!inviteeId) { setInviteHelp(t('badCode')); haptic('error'); $('invite-id').focus(); return; }
    if (inviteeId === state.self?.id) { setInviteHelp(t('ownCode')); haptic('error'); return; }
    mutate('inviteNativeContact', { inviteeId }).then(() => { $('invite-id').value = ''; });
  });
  webApp?.ready();
  enterFullscreen();
  if (demoMode) state.inbox = demoInbox();
  // Publishing this device's public key lets contacts encrypt for it; the private key stays here.
  state.deviceReady = demoMode ? Promise.resolve() : registerDevice(call).catch(error => console.warn('Halo device key', error));
  loadContacts().then(() => state.inboxLoaded).then(() => {
    openInboxFromLink(new URLSearchParams(window.location.search).get('inbox'));
    receiveInviteCode();
  }).catch(error => setStatus(error.message, true));
  window.setInterval(() => { if (!document.hidden) loadPositions(); }, 15_000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopSealedSharing();
    else loadContacts().catch(error => setStatus(error.message, true));
  });
}

initialize().catch(error => console.error('Halo failed to start', error));
