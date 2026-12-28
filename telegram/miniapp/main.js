import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import './style.css';
import { demoCall, demoMode } from './demo.js';

maplibregl.setWorkerUrl(mapWorkerUrl);

const webApp = window.Telegram?.WebApp;
const $ = id => document.getElementById(id);
const state = { self: null, contacts: [], positions: [], markers: new Map(), map: null, focused: false,
  signalRecipients: new Set(), signalText: null, demoRecipientsInitialized: false };
const signalPhrases = ['Je suis bien arrivé·e.', 'Je pense à toi.', 'Tu me manques.', 'Tout va bien.', 'Je suis en sécurité.'];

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
    if (!webApp?.initData || !webApp?.Serverless?.call) return reject(new Error('Ouvrez Halo depuis son bouton dans Telegram.'));
    webApp.Serverless.call(name, input, (error, result) => error ? reject(new Error(error.message || 'Erreur de connexion.')) : resolve(result));
  });
}

function initials(name) {
  return (name || '?').trim().slice(0, 1).toUpperCase();
}

function elapsed(when) {
  const minutes = Math.max(0, Math.floor((Date.now() - when) / 60000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  return `il y a ${Math.floor(minutes / 60)} h`;
}

function create(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function button(text, onClick, className = '') {
  const node = create('button', className, text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function openBot() {
  const url = 'https://t.me/halowa_bot';
  if (webApp?.openTelegramLink) webApp.openTelegramLink(url);
  else window.location.href = url;
}

function renderMarkers() {
  if (!state.map) return;
  const next = new Map();
  for (const point of state.positions) {
    const person = point.ownerId === state.self?.id ? state.self : state.contacts.find(contact => contact.id === point.ownerId);
    if (!person) continue;
    const own = point.ownerId === state.self?.id;
    let marker = state.markers.get(point.ownerId);
    if (!marker) {
      const node = create('div', own ? 'marker own' : 'marker');
      if (own) {
        const glow = create('span', 'marker-glow');
        glow.innerHTML = '<svg width="85" height="56" viewBox="0 0 85 56" xmlns="http://www.w3.org/2000/svg"><path d="M0 24.9798C1.6402 30.3832 4.32861 35.4106 7.91174 39.775C11.4949 47.7553 20.8831 50.4163C25.8637 53.0773 31.3196 54.7312 36.9393 55.2836C42.5591 55.8361 48.2326 55.2762 53.636 53.636C59.0394 51.9958 64.0668 49.3074 68.4312 45.7243C72.7956 42.1412 76.4115 37.7335 79.0725 32.7529C81.7335 27.7723 83.3874 22.3164 83.9398 16.6967C84.4923 11.0769 83.9324 5.4034 82.2922 0L41.1461 12.4899L0 24.9798Z" fill="url(#halo-gradient)"/><defs><radialGradient id="halo-gradient" cx="0" cy="0" r="1" gradientTransform="translate(41.1461 12.4899) rotate(90) scale(43)" gradientUnits="userSpaceOnUse"><stop stop-color="#579DFF"/><stop offset="1" stop-color="#57C4FF" stop-opacity="0"/></radialGradient></defs></svg>';
        node.append(glow);
      }
      node.append(create('span', 'marker-avatar', initials(person.name)));
      marker = new maplibregl.Marker({ element: node, anchor: 'center' })
        .setLngLat([point.longitude, point.latitude])
        .setPopup(new maplibregl.Popup({ offset: 20 }).setText(`${person.name} · ${elapsed(point.updatedAt)}`))
        .addTo(state.map);
    } else {
      marker.setLngLat([point.longitude, point.latitude]);
      marker.getPopup()?.setText(`${person.name} · ${elapsed(point.updatedAt)}`);
    }
    next.set(point.ownerId, marker);
  }
  for (const [id, marker] of state.markers) if (!next.has(id)) marker.remove();
  state.markers = next;
  if (!state.focused && state.positions.length) {
    const point = state.positions.find(value => value.ownerId === state.self?.id) || state.positions[0];
    state.map.flyTo({ center: [point.longitude, point.latitude], zoom: 13, duration: 700 });
    state.focused = true;
  }
}

function renderPeople() {
  const container = $('people');
  container.replaceChildren();
  const approved = state.contacts.filter(contact => contact.status === 'approved');
  if (!approved.length) {
    container.append(create('p', 'empty', 'Votre cercle est vide. Invitez une personne depuis l’onglet Contacts.'));
    return;
  }
  for (const person of approved) {
    const point = state.positions.find(position => position.ownerId === person.id);
    const row = create('div', 'person-row');
    row.append(create('span', 'person-avatar', initials(person.name)));
    const copy = create('div', 'person-copy');
    copy.append(create('strong', '', person.name));
    copy.append(create('small', '', point ? `Position partagée ${elapsed(point.updatedAt)}` : person.canSeeThem ? 'Position non partagée' : 'Accès à sa position non autorisé'));
    row.append(copy);
    row.append(create('span', point ? 'live-dot active' : 'live-dot'));
    if (point) row.addEventListener('click', () => state.map?.flyTo({ center: [point.longitude, point.latitude], zoom: 15 }));
    container.append(row);
  }
}

async function mutate(name, input) {
  try {
    setStatus('Mise à jour…');
    await call(name, input);
    await loadContacts();
    setStatus('Votre cercle est à jour.');
  } catch (error) {
    setStatus(error.message, true);
  }
}

function renderContacts() {
  $('my-id').textContent = state.self?.id || '—';
  const container = $('contacts');
  container.replaceChildren();
  if (!state.contacts.length) container.append(create('p', 'empty', 'Aucun contact pour le moment.'));
  for (const person of state.contacts) {
    const card = create('article', 'contact-card');
    const head = create('div', 'contact-head');
    head.append(create('span', 'person-avatar', initials(person.name)));
    const title = create('div', 'contact-title');
    title.append(create('strong', '', person.name));
    title.append(create('small', '', person.username ? `@${person.username}` : `ID ${person.id}`));
    head.append(title);
    card.append(head);
    if (person.status === 'incoming') {
      card.append(create('p', 'contact-note', 'Cette personne souhaite rejoindre votre cercle.'));
      const actions = create('div', 'contact-actions');
      actions.append(button('Accepter', () => mutate('respondNativeContact', { requesterId: person.id, accepted: true }), 'action-primary'));
      actions.append(button('Refuser', () => mutate('respondNativeContact', { requesterId: person.id, accepted: false })));
      card.append(actions);
    } else if (person.status === 'outgoing') {
      card.append(create('p', 'contact-note', 'Invitation en attente de son accord.'));
      card.append(button('Annuler', () => mutate('removeNativeContact', { contactId: person.id }), 'text-action'));
    } else {
      card.append(create('p', 'contact-note', person.canSeeMe ? 'Cette personne peut voir votre position en direct.' : 'Votre position est masquée pour cette personne.'));
      const actions = create('div', 'contact-actions');
      actions.append(button(person.canSeeMe ? 'Masquer ma position' : 'Autoriser ma position', () => mutate('setNativeLocationGrant', { viewerId: person.id, allowed: !person.canSeeMe }), person.canSeeMe ? '' : 'action-primary'));
      actions.append(button('Retirer', () => mutate('removeNativeContact', { contactId: person.id })));
      card.append(actions);
    }
    container.append(card);
  }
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
  if (!people.length) recipients.append(create('p', 'empty', 'Ajoutez un contact approuvé pour préparer un signal.'));
  for (const person of people) {
    const label = create('label', 'signal-recipient');
    const checkbox = create('input');
    checkbox.type = 'checkbox';
    checkbox.checked = state.signalRecipients.has(person.id);
    checkbox.addEventListener('change', () => checkbox.checked ? state.signalRecipients.add(person.id) : state.signalRecipients.delete(person.id));
    label.append(checkbox, create('span', '', person.name));
    recipients.append(label);
  }
  const phrases = $('signal-phrases');
  phrases.replaceChildren();
  for (const phrase of signalPhrases) phrases.append(button(phrase, () => openSignalModal(phrase), 'signal-phrase'));
  $('hold-signal').disabled = !people.length;
  $('signal-note').textContent = demoMode ? 'Démo : maintenez trois secondes. Aucun message réel ne sera envoyé.' : 'Envoi chiffré indisponible pour le moment. Ce bouton ne prévient pas encore vos proches.';
}

function openSignalModal(phrase) {
  state.signalText = phrase;
  $('signal-message').textContent = phrase;
  const choices = $('signal-choices');
  choices.replaceChildren();
  for (const person of state.contacts.filter(contact => contact.status === 'approved')) {
    const label = create('label', 'signal-recipient');
    const checkbox = create('input');
    checkbox.type = 'checkbox';
    checkbox.checked = state.signalRecipients.has(person.id);
    checkbox.addEventListener('change', () => checkbox.checked ? state.signalRecipients.add(person.id) : state.signalRecipients.delete(person.id));
    label.append(checkbox, create('span', '', person.name));
    choices.append(label);
  }
  $('signal-send').disabled = !demoMode;
  $('signal-modal-note').textContent = demoMode ? 'Simulation uniquement : aucun envoi réel.' : 'Les messages chiffrés ne sont pas encore reliés à la Mini App.';
  $('signal-modal').classList.remove('hidden');
}

function closeSignalModal(preserveNote = false) {
  const note = $('signal-note').textContent;
  state.signalText = null;
  $('signal-modal').classList.add('hidden');
  renderSignals();
  if (preserveNote) $('signal-note').textContent = note;
}

function simulateSignal(phrase) {
  const count = state.signalRecipients.size;
  if (!count) {
    $('signal-note').textContent = 'Choisissez au moins un contact.';
    return false;
  }
  $('signal-note').textContent = `Démo : « ${phrase} » confirmé pour ${count} proche${count > 1 ? 's' : ''}. Aucun envoi réel.`;
  setStatus('Signal fictif confirmé.');
  return true;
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
      if (simulateSignal('Je vais bien.')) haptic('success');
      return;
    }
    animation = requestAnimationFrame(tick);
  };
  hold.addEventListener('pointerdown', event => {
    if (hold.disabled || !state.signalRecipients.size) {
      $('signal-note').textContent = 'Choisissez d’abord les contacts qui recevront ce signe.';
      haptic('error');
      return;
    }
    if (!demoMode) {
      $('signal-note').textContent = 'L’envoi chiffré n’est pas encore disponible. Aucun signe ne sera envoyé.';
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

async function loadPositions() {
  if (!state.self || document.hidden) return;
  const ownerIds = [state.self.id, ...state.contacts.filter(contact => contact.status === 'approved').map(contact => contact.id)].slice(0, 50);
  try {
    const result = await call('getNativeLocations', { ownerIds });
    state.positions = result.positions || [];
    renderMarkers();
    renderPeople();
    setStatus('Carte actualisée.');
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function loadContacts() {
  const result = await call('listNativeContacts');
  state.self = result.self;
  state.contacts = result.contacts || [];
  renderContacts();
  renderSignals();
  await loadPositions();
}

function showTab(tab) {
  const contacts = tab === 'contacts';
  const signals = tab === 'signals';
  $('app').classList.remove('view-map', 'view-signals', 'view-contacts');
  $('app').classList.add(`view-${tab}`);
  $('tab-map').classList.toggle('active', !contacts && !signals);
  $('tab-signals').classList.toggle('active', signals);
  $('tab-contacts').classList.toggle('active', contacts);
  $('tab-map').setAttribute('aria-selected', String(!contacts && !signals));
  $('tab-signals').setAttribute('aria-selected', String(signals));
  $('tab-contacts').setAttribute('aria-selected', String(contacts));
  $('map-panel').classList.toggle('hidden', contacts || signals);
  $('signals-panel').classList.toggle('hidden', !signals);
  $('contacts-panel').classList.toggle('hidden', !contacts);
  if (!contacts && !signals) requestAnimationFrame(() => state.map?.resize());
}

function initialize() {
  if (demoMode) {
    $('demo-badge').classList.remove('hidden');
    $('open-bot').textContent = 'Démo';
  }
  state.map = new maplibregl.Map({ container: 'map', style: '/map-style.json', center: [2.3522, 48.8566], zoom: 5.5, attributionControl: false });
  state.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  state.map.on('error', event => { if (event.error) console.error('Map error', event.error); });
  $('locate').addEventListener('click', () => {
    const point = state.positions.find(value => value.ownerId === state.self?.id) || state.positions[0];
    if (point) state.map.flyTo({ center: [point.longitude, point.latitude], zoom: 15 });
    else setStatus('Aucune position disponible pour le moment.');
  });
  $('open-bot').addEventListener('click', () => demoMode ? setStatus('Mode démo : aucune position n’est transmise.') : openBot());
  $('refresh').addEventListener('click', () => loadContacts().catch(error => setStatus(error.message, true)));
  $('tab-map').addEventListener('click', () => showTab('map'));
  $('tab-signals').addEventListener('click', () => showTab('signals'));
  $('tab-contacts').addEventListener('click', () => showTab('contacts'));
  showTab('signals');
  $('signal-close').addEventListener('click', () => closeSignalModal());
  $('signal-modal').addEventListener('click', event => { if (event.target === $('signal-modal')) closeSignalModal(); });
  $('signal-send').addEventListener('click', () => { if (state.signalText && simulateSignal(state.signalText)) closeSignalModal(true); });
  initializeHold();
  $('copy-id').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(String(state.self.id)); setStatus('Identifiant copié.'); }
    catch { setStatus('Copie impossible sur cet appareil.', true); }
  });
  $('invite-form').addEventListener('submit', event => {
    event.preventDefault();
    const inviteeId = Number($('invite-id').value.trim());
    mutate('inviteNativeContact', { inviteeId }).then(() => { $('invite-id').value = ''; });
  });
  webApp?.ready();
  webApp?.expand();
  loadContacts().catch(error => setStatus(error.message, true));
  window.setInterval(() => { if (!document.hidden) loadPositions(); }, 15_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadContacts().catch(error => setStatus(error.message, true)); });
}

initialize();
