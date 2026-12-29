import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import '@fontsource-variable/nunito';
import './style.css';
import { demoCall, demoInbox, demoMode } from './demo.js';
import { currentLanguage, loadLanguage, t, translateDocument } from './i18n.js';
import { SIGNAL_KINDS, receiveLocations, receiveSigns, registerDevice, sealLocation, sealSign } from './secure.js';

maplibregl.setWorkerUrl(mapWorkerUrl);

const webApp = window.Telegram?.WebApp;
const $ = id => document.getElementById(id);
const state = { self: null, contacts: [], positions: [], markers: new Map(), map: null, focused: false, tab: 'signals',
  signalRecipients: new Set(), signalKind: null, demoRecipientsInitialized: false, sheet: null, sending: false,
  // 'plain': a Telegram message from the bot. 'sealed': end-to-end encrypted, read in Halo. Chosen per device.
  signalMode: localStorage.getItem('halo.signalMode') === 'sealed' ? 'sealed' : 'plain',
  // 'telegram': live location in the bot chat. 'halo': encrypted by this app, only while it is open. Stored on the server.
  locationMode: 'telegram', inbox: [], ownPoint: null, locationWatch: null, lastLocationPush: 0, deviceReady: null };

// Preset signs: the hold button is "fine", the phrase list follows t('phrases') in this order.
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

function setStatus(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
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
    const person = own ? state.self : state.contacts.find(contact => contact.id === point.ownerId);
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
  const container = $('people');
  container.replaceChildren();
  const approved = state.contacts.filter(contact => contact.status === 'approved');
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

function renderContacts() {
  $('my-id').textContent = state.self?.id || '—';
  const container = $('contacts');
  container.replaceChildren();
  const incoming = state.contacts.filter(contact => contact.status === 'incoming').length;
  $('contacts-badge').textContent = incoming ? String(incoming) : '';
  $('contacts-badge').classList.toggle('hidden', !incoming);
  $('tab-contacts').setAttribute('aria-label', incoming ? t('pendingInvites', { n: incoming }) : t('tabContacts'));
  if (!state.contacts.length) container.append(create('p', 'empty', t('noContacts')));
  const sorted = [...state.contacts].sort((a, b) => (contactOrder[a.status] ?? 3) - (contactOrder[b.status] ?? 3));
  for (const person of sorted) {
    const card = create('article', `contact-card ${person.status}`);
    const head = create('div', 'contact-head');
    head.append(avatar(person));
    const title = create('div', 'contact-title');
    // An invitee stays anonymous until they accept, so only their ID is known.
    title.append(create('strong', '', person.name || `ID ${person.id}`));
    const handle = create('small', '', person.status === 'outgoing' ? t('invitationSent') : person.username ? `@${person.username}` : `ID ${person.id}`);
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
      card.append(create('p', 'contact-note', person.canSeeMe ? t('canSeeYou') : t('hiddenFromThem')));
      const actions = create('div', 'contact-actions');
      actions.append(button(person.canSeeMe ? t('hideMyLocation') : t('allowMyLocation'),
        () => mutate('setNativeLocationGrant', { viewerId: person.id, allowed: !person.canSeeMe }),
        person.canSeeMe ? '' : 'action-primary', person.canSeeMe ? 'eyeOff' : 'eye'));
      actions.append(button(t('remove'), () => mutate('removeNativeContact', { contactId: person.id }), 'action-danger'));
      card.append(actions);
    }
    container.append(card);
  }
}

function recipientChoice(person) {
  const label = create('label', 'recipient');
  const checkbox = create('input');
  checkbox.type = 'checkbox';
  checkbox.checked = state.signalRecipients.has(person.id);
  checkbox.addEventListener('change', () => {
    if (checkbox.checked) state.signalRecipients.add(person.id);
    else state.signalRecipients.delete(person.id);
    haptic('step');
  });
  const check = create('span', 'recipient-check');
  check.append(icon('check'));
  label.append(checkbox, avatar(person), create('span', 'recipient-name', person.name), check);
  return label;
}

function renderSignals() {
  const people = state.contacts.filter(contact => contact.status === 'approved');
  const ids = new Set(people.map(person => person.id));
  for (const id of state.signalRecipients) if (!ids.has(id)) state.signalRecipients.delete(id);
  if (demoMode && people.length && !state.demoRecipientsInitialized) {
    for (const person of people.slice(0, 2)) state.signalRecipients.add(person.id);
    state.demoRecipientsInitialized = true;
  }
  const recipients = $('signal-recipients');
  recipients.replaceChildren();
  if (!people.length) recipients.append(create('p', 'empty', t('addApprovedFirst')));
  for (const person of people) recipients.append(recipientChoice(person));
  const phrases = $('signal-phrases');
  phrases.replaceChildren();
  for (const kind of PHRASE_KINDS) {
    const node = button('', () => openSignalModal(kind), 'signal-phrase');
    node.dataset.kind = kind;
    node.append(create('span', '', phraseOf(kind)), icon('send'));
    phrases.append(node);
  }
  $('hold-signal').disabled = !people.length;
  $('encrypt-signs').checked = state.signalMode === 'sealed';
  $('signal-note').textContent = demoMode ? t('demoHold') : signalModeNote();
  renderInbox();
}

const signalModeNote = () => t(state.signalMode === 'sealed' ? 'signNoteSealed' : 'signNotePlain');

function renderInbox() {
  const list = $('inbox-list');
  list.replaceChildren();
  $('inbox').classList.toggle('hidden', !state.inbox.length);
  for (const item of state.inbox) {
    const person = state.contacts.find(contact => contact.id === item.senderId) || { id: item.senderId, name: nameOf(item.senderId) };
    const row = create('div', 'inbox-item');
    const copy = create('span', 'inbox-copy');
    copy.append(create('strong', '', person.name), create('span', '', phraseOf(item.kind)));
    const meta = create('span', 'inbox-meta');
    const lock = icon('lock');
    lock.setAttribute('role', 'img');
    lock.setAttribute('aria-label', t('inboxEncrypted'));
    meta.append(lock, create('small', '', elapsed(item.at)));
    row.append(avatar(person), copy, meta);
    list.append(row);
  }
}

const inboxKey = () => `halo.inbox.${state.self?.id}`;

async function loadInbox() {
  if (demoMode || !state.self) return;
  try {
    await state.deviceReady;
    const { opened, unreadable } = await receiveSigns(call, state.self.id);
    if (opened.length) {
      const known = new Set(state.inbox.map(item => item.id));
      state.inbox = [...opened.filter(item => !known.has(item.id)), ...state.inbox].sort((a, b) => b.at - a.at).slice(0, 30);
      localStorage.setItem(inboxKey(), JSON.stringify(state.inbox));
      haptic('success');
    }
    renderInbox();
    if (unreadable) $('signal-note').textContent = t('inboxUnreadable');
  } catch (error) {
    console.warn('Halo inbox', error);
  }
}

function openSignalModal(kind) {
  state.signalKind = kind;
  state.modalReturnFocus = document.activeElement;
  $('signal-message').textContent = phraseOf(kind);
  const choices = $('signal-choices');
  choices.replaceChildren();
  for (const person of state.contacts.filter(contact => contact.status === 'approved')) choices.append(recipientChoice(person));
  $('signal-send').disabled = false;
  $('signal-modal-note').textContent = demoMode ? t('simulationOnly') : signalModeNote();
  $('signal-modal').classList.remove('hidden');
  $('signal-close').focus();
}

function closeSignalModal(preserveNote = false) {
  const note = $('signal-note').textContent;
  state.signalKind = null;
  $('signal-modal').classList.add('hidden');
  renderSignals();
  if (preserveNote) $('signal-note').textContent = note;
  const phrase = [...document.querySelectorAll('.signal-phrase')].find(node => node.dataset.kind === state.modalReturnFocus?.dataset?.kind);
  (phrase || $('hold-signal')).focus({ preventScroll: true });
  state.modalReturnFocus = null;
}

function simulateSignal(phrase) {
  const count = state.signalRecipients.size;
  if (!count) {
    $('signal-note').textContent = t('pickAtLeastOne');
    return false;
  }
  $('signal-note').textContent = t('demoConfirmed', { phrase, n: count });
  setStatus(t('fakeSignalConfirmed'));
  return true;
}

// Sends for real outside the demo. Resolves to true when at least one person got the sign.
async function sendSign(kind) {
  const recipientIds = [...state.signalRecipients];
  const note = $('signal-note');
  if (!recipientIds.length) { note.textContent = t('pickAtLeastOne'); return false; }
  if (demoMode) return simulateSignal(phraseOf(kind));
  if (state.sending) return false;
  state.sending = true;
  note.textContent = t('signSending');
  try {
    const sealed = state.signalMode === 'sealed';
    const result = sealed
      ? await call('sendSignal', { mode: 'sealed', recipientIds,
        envelopes: await sealSign(call, state.self.id, recipientIds, { kind, at: Date.now() }) })
      : await call('sendSignal', { mode: 'plain', kind, recipientIds });
    const reached = sealed ? recipientIds.filter(id => !result.noKey.includes(id)) : result.delivered;
    const parts = [];
    if (reached.length) parts.push(t('signSent', { n: reached.length }));
    if (result.unreachable.length) parts.push(t(sealed ? 'sealedNoNotice' : 'signUnreachable', { names: listOf(result.unreachable) }));
    if (result.noKey.length) parts.push(t('signNoKey', { names: listOf(result.noKey) }));
    note.textContent = parts.join(' ');
    if (!reached.length) haptic('error');
    return reached.length > 0;
  } catch (error) {
    note.textContent = error.message;
    haptic('error');
    return false;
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

function celebrate() {
  const stage = document.querySelector('.hold-stage');
  const hold = $('hold-signal');
  stage.classList.remove('done');
  hold.classList.remove('done');
  void stage.offsetWidth;
  stage.classList.add('done');
  hold.classList.add('done');
  window.setTimeout(() => { stage.classList.remove('done'); hold.classList.remove('done'); }, 800);
}

function initializeHold() {
  const hold = $('hold-signal');
  let startedAt = 0;
  let animation = 0;
  let lastStep = 0;
  const reset = () => {
    startedAt = 0;
    lastStep = 0;
    cancelAnimationFrame(animation);
    hold.style.setProperty('--hold-progress', '0%');
    hold.classList.remove('holding');
  };
  const tick = () => {
    if (!startedAt) return;
    const progress = Math.min(1, (performance.now() - startedAt) / 3000);
    hold.style.setProperty('--hold-progress', `${progress * 100}%`);
    const step = Math.min(3, Math.floor(progress * 4));
    if (step > lastStep) {
      lastStep = step;
      haptic('step');
    }
    if (progress === 1) {
      reset();
      sendSign('fine').then(sent => {
        if (!sent) return;
        haptic('success');
        celebrate();
      });
      return;
    }
    animation = requestAnimationFrame(tick);
  };
  hold.addEventListener('pointerdown', event => {
    if (hold.disabled || !state.signalRecipients.size) {
      $('signal-note').textContent = t('pickFirst');
      haptic('error');
      return;
    }
    event.preventDefault();
    hold.setPointerCapture(event.pointerId);
    startedAt = performance.now();
    hold.classList.add('holding');
    haptic('start');
    animation = requestAnimationFrame(tick);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) hold.addEventListener(name, reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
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
  loadInbox();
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

function showTab(tab) {
  state.tab = tab;
  const contacts = tab === 'contacts';
  const signals = tab === 'signals';
  const map = !contacts && !signals;
  $('app').classList.remove('view-map', 'view-signals', 'view-contacts');
  $('app').classList.add(`view-${tab}`);
  for (const [name, id] of [['map', 'tab-map'], ['signals', 'tab-signals'], ['contacts', 'tab-contacts']]) {
    $(id).classList.toggle('active', name === tab);
    $(id).setAttribute('aria-selected', String(name === tab));
  }
  $('map-panel').classList.toggle('hidden', !map);
  $('signals-panel').classList.toggle('hidden', !signals);
  $('contacts-panel').classList.toggle('hidden', !contacts);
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
  await loadLanguage(webApp?.initDataUnsafe?.user?.language_code || navigator.language);
  translateDocument();
  hydrateIcons();
  if (demoMode) {
    $('demo-badge').classList.remove('hidden');
    $('open-bot').textContent = t('demo');
  }
  try {
    webApp?.setHeaderColor?.('#fff6ea');
    webApp?.setBackgroundColor?.('#fff6ea');
  } catch { /* Older Telegram clients ignore custom chrome colours. */ }
  state.map = new maplibregl.Map({ container: 'map', style: '/map-style.json', center: [2.3522, 48.8566], zoom: 5.5, attributionControl: false });
  state.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  state.map.on('error', event => { if (event.error) console.error('Map error', event.error); });
  state.map.once('load', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  state.sheet = initializeSheet();
  $('locate').addEventListener('click', () => {
    const point = state.positions.find(value => value.ownerId === state.self?.id) || state.positions[0];
    if (point) focusPoint(point);
    else setStatus(t('noPosition'));
  });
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
  $('signal-close').addEventListener('click', () => closeSignalModal());
  $('signal-modal').addEventListener('click', event => { if (event.target === $('signal-modal')) closeSignalModal(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('signal-modal').classList.contains('hidden')) closeSignalModal(); });
  $('signal-send').addEventListener('click', async () => {
    if (!state.signalKind || state.sending) return;
    $('signal-send').disabled = true;
    const sent = await sendSign(state.signalKind);
    $('signal-send').disabled = false;
    if (sent) { haptic('success'); closeSignalModal(true); }
    else $('signal-modal-note').textContent = $('signal-note').textContent;
  });
  $('encrypt-signs').addEventListener('change', event => {
    state.signalMode = event.target.checked ? 'sealed' : 'plain';
    localStorage.setItem('halo.signalMode', state.signalMode);
    $('signal-note').textContent = demoMode ? t('demoHold') : signalModeNote();
    haptic('step');
  });
  for (const input of document.querySelectorAll('input[name="location-mode"]')) {
    input.addEventListener('change', () => { if (input.checked) chooseLocationMode(input.value); });
  }
  initializeHold();
  $('copy-id').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(String(state.self.id)); setStatus(t('idCopied')); haptic('success'); }
    catch { setStatus(t('copyFailed'), true); }
  });
  $('invite-form').addEventListener('submit', event => {
    event.preventDefault();
    const inviteeId = Number($('invite-id').value.trim());
    mutate('inviteNativeContact', { inviteeId }).then(() => { $('invite-id').value = ''; });
  });
  webApp?.ready();
  enterFullscreen();
  if (demoMode) state.inbox = demoInbox();
  // Publishing this device's public key lets contacts encrypt for it; the private key stays here.
  state.deviceReady = demoMode ? Promise.resolve() : registerDevice(call).catch(error => console.warn('Halo device key', error));
  loadContacts().then(() => {
    if (new URLSearchParams(window.location.search).get('inbox') === '1') $('inbox').scrollIntoView({ block: 'start' });
  }).catch(error => setStatus(error.message, true));
  window.setInterval(() => { if (!document.hidden) loadPositions(); }, 15_000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopSealedSharing();
    else loadContacts().catch(error => setStatus(error.message, true));
  });
}

initialize().catch(error => console.error('Halo failed to start', error));
