import { generateIdentity, randomDeviceId } from './crypto.js';

// Keeps this device's identity: { deviceId, publicKey, privateKey }.
// IndexedDB stores the private key as a non-extractable CryptoKey, so page scripts can use it but never read it out.
// If IndexedDB is unavailable, an extractable key is kept as JWK in localStorage (weaker, but still on this device only).
const DB = 'halo-keys';
const STORE = 'identity';
const FALLBACK = 'halo.identity';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run(db, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
  });
}

async function fromIndexedDb() {
  const db = await openDb();
  let identity = await run(db, 'readonly', store => store.get('device'));
  if (!identity?.privateKey) {
    identity = { deviceId: randomDeviceId(), ...await generateIdentity(false) };
    await run(db, 'readwrite', store => store.put(identity, 'device'));
  }
  return identity;
}

async function fromLocalStorage() {
  const saved = JSON.parse(localStorage.getItem(FALLBACK) || 'null');
  if (saved?.jwk) {
    const privateKey = await crypto.subtle.importKey('jwk', saved.jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    return { deviceId: saved.deviceId, publicKey: saved.publicKey, privateKey };
  }
  const identity = { deviceId: randomDeviceId(), ...await generateIdentity(true) };
  const jwk = await crypto.subtle.exportKey('jwk', identity.privateKey);
  localStorage.setItem(FALLBACK, JSON.stringify({ deviceId: identity.deviceId, publicKey: identity.publicKey, jwk }));
  return identity;
}

let pending = null;
export function deviceIdentity() {
  pending ||= (async () => {
    try { return await fromIndexedDb(); }
    catch (error) {
      console.warn('Halo key store: IndexedDB unavailable, using local storage', error);
      return await fromLocalStorage();
    }
  })();
  return pending;
}
