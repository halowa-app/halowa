// Halo end-to-end encryption, built only on the platform Web Crypto API (no custom primitives).
//
// Each device has a P-256 ECDH key pair; the private key is created non-extractable and never leaves the device.
// To seal a message for one device: a fresh ephemeral key pair, ECDH with the device's public key,
// HKDF-SHA-256 (salt = ephemeral ‖ recipient public keys, info = context) → AES-256-GCM key,
// and the context is also the GCM associated data. The context names the kind of message, the sender,
// the recipient and the device, so the server cannot re-label a sealed message as coming from someone else.
//
// Limits (documented in the README): the server distributes the public keys and is trusted not to swap them;
// there are no safety numbers yet, and no forward secrecy beyond the per-message ephemeral key.

const subtle = globalThis.crypto.subtle;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

const concat = (a, b) => { const out = new Uint8Array(a.length + b.length); out.set(a); out.set(b, a.length); return out; };

export function context(kind, fromId, toId, deviceId) {
  return `halo/v1/${kind}/${fromId}/${toId}/${deviceId}`;
}

export function randomDeviceId() {
  return toBase64Url(globalThis.crypto.getRandomValues(new Uint8Array(16)));
}

// `extractable` is only for the fallback where the key must be saved as JWK (no IndexedDB).
export async function generateIdentity(extractable = false) {
  const pair = await subtle.generateKey(CURVE, extractable, ['deriveBits']);
  const raw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  return { privateKey: pair.privateKey, publicKey: toBase64Url(raw) };
}

async function messageKey(privateKey, peerRaw, salt, info) {
  const peer = await subtle.importKey('raw', peerRaw, CURVE, false, []);
  const secret = await subtle.deriveBits({ name: 'ECDH', public: peer }, privateKey, 256);
  const hkdf = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: encoder.encode(info) }, hkdf,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function seal(recipientPublicKey, message, info) {
  const recipientRaw = fromBase64Url(recipientPublicKey);
  const ephemeral = await subtle.generateKey(CURVE, false, ['deriveBits']);
  const ephemeralRaw = new Uint8Array(await subtle.exportKey('raw', ephemeral.publicKey));
  const key = await messageKey(ephemeral.privateKey, recipientRaw, concat(ephemeralRaw, recipientRaw), info);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(info) }, key,
    encoder.encode(JSON.stringify(message)));
  return { e: toBase64Url(ephemeralRaw), n: toBase64Url(iv), c: toBase64Url(new Uint8Array(ciphertext)) };
}

// Throws if the envelope was not made for this identity and context, or was altered.
export async function open(identity, envelope, info) {
  const ephemeralRaw = fromBase64Url(envelope.e);
  const key = await messageKey(identity.privateKey, ephemeralRaw, concat(ephemeralRaw, fromBase64Url(identity.publicKey)), info);
  const plaintext = await subtle.decrypt({ name: 'AES-GCM', iv: fromBase64Url(envelope.n), additionalData: encoder.encode(info) },
    key, fromBase64Url(envelope.c));
  return JSON.parse(decoder.decode(plaintext));
}
