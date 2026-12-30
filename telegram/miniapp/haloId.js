// Halo IDs as codes people can read aloud and type, like "K7M-29Q-X4T", instead of a bare number.
// The code is only another spelling of the numeric account ID the server already uses, so nothing changes on the
// server: the Mini App turns the number into a code to show it, and a code (typed, pasted or scanned) back into
// the number to invite. It is not a secret and does not hide the number from someone who knows the scheme.
//
// Letters come from Crockford's base 32 (no I, L, O or U, so 1/I/L and 0/O cannot be confused; typing them still
// works). IDs below 2^40, which covers every Telegram account today, are first mixed by a reversible affine map so
// that neighbouring numbers give unrelated codes: 8 characters. Larger IDs use 11 characters. A last character,
// computed with Luhn mod 32, catches any single wrong character and any swap of two neighbours.

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const BITS = 40n;
const MASK = (1n << BITS) - 1n;
const MUL = 0x9e3779b97fn;
const ADD = 0x5deece66dn & MASK;
// Inverse of MUL modulo 2^40 (Newton's iteration doubles the correct low bits each step).
const INV = (() => {
  let x = MUL;
  for (let i = 0; i < 6; i += 1) x = (x * (2n - MUL * x)) & MASK;
  return x;
})();
const LONG_LENGTH = 11;
const SHORT_LENGTH = 8;

const BOT_LINK = 'https://t.me/halowa_bot?start=add-';

function toBase32(value, length) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out = ALPHABET[Number(value & 31n)] + out;
    value >>= 5n;
  }
  return out;
}

function fromBase32(text) {
  let value = 0n;
  for (const char of text) value = (value << 5n) | BigInt(ALPHABET.indexOf(char));
  return value;
}

// Luhn mod N with N = 32.
function checkChar(body) {
  let factor = 2;
  let sum = 0;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    let addend = factor * ALPHABET.indexOf(body[i]);
    factor = factor === 2 ? 1 : 2;
    addend = Math.floor(addend / 32) + (addend % 32);
    sum += addend;
  }
  return ALPHABET[(32 - (sum % 32)) % 32];
}

function group(code) {
  return code.match(/.{1,3}/g).join('-');
}

// The code for a numeric account ID, grouped by three: "K7M-29Q-X4T".
export function haloCode(id) {
  const n = BigInt(id);
  if (n <= 0n) throw new RangeError('Halo IDs are positive');
  const body = n <= MASK ? toBase32((n * MUL + ADD) & MASK, SHORT_LENGTH) : toBase32(n, LONG_LENGTH);
  return group(body + checkChar(body));
}

// The code without dashes, for links.
export const compactCode = id => haloCode(id).replace(/-/g, '');

// The link a QR code carries: it opens the bot, which opens Halo with the invitation filled in.
export const inviteLink = id => `${BOT_LINK}${compactCode(id)}`;

// The numeric ID for something typed, pasted or scanned: a code with or without dashes or spaces, in any case,
// or an invite link. Returns null for anything else, including a code with a typo.
export function parseHaloCode(input) {
  let text = String(input ?? '').trim();
  const link = text.match(/[?&](?:start|startapp)=add-?([0-9a-z-]+)/i) || text.match(/[?&]add=([0-9a-z-]+)/i);
  if (link) text = link[1];
  text = text.toUpperCase().replace(/[\s.\-_]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (![SHORT_LENGTH + 1, LONG_LENGTH + 1].includes(text.length) || [...text].some(char => !ALPHABET.includes(char))) return null;
  const body = text.slice(0, -1);
  if (checkChar(body) !== text.at(-1)) return null;
  const value = fromBase32(body);
  const n = body.length === SHORT_LENGTH ? ((value - ADD) * INV) & MASK : value;
  if (n <= 0n || n > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  // A long code must not spell an ID that has a short code, so each ID has exactly one code.
  if (body.length === LONG_LENGTH && n <= MASK) return null;
  return Number(n);
}
