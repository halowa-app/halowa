import en from './locales/en.js';

// Telegram's official app languages. A Telegram client set to any other (community) language gets English.
export const LANGUAGES = ['en', 'ar', 'be', 'ca', 'cs', 'de', 'es', 'fa', 'fi', 'fr', 'he', 'hr', 'hu', 'id', 'it',
  'kk', 'ko', 'ms', 'nb', 'nl', 'pl', 'pt-br', 'ro', 'ru', 'sk', 'sr', 'sv', 'tr', 'uk', 'uz'];
const RTL = new Set(['ar', 'fa', 'he']);
const ALIASES = { no: 'nb', nn: 'nb', pt: 'pt-br', iw: 'he', in: 'id' };
const loaders = import.meta.glob(['./locales/*.js', '!./locales/en.js']);

let messages = en;
let language = 'en';

// Telegram sends an IETF tag such as "fr", "pt-br" or "en-US"; match it exactly, then by its base language.
export function pickLanguage(code) {
  const tag = String(code || '').toLowerCase().replace('_', '-');
  const base = tag.split('-')[0];
  for (const candidate of [tag, ALIASES[tag], base, ALIASES[base]]) {
    if (candidate && LANGUAGES.includes(candidate)) return candidate;
  }
  return 'en';
}

export async function loadLanguage(code) {
  language = pickLanguage(code);
  if (language !== 'en') {
    try {
      messages = { ...en, ...(await loaders[`./locales/${language}.js`]()).default };
    } catch {
      language = 'en';
      messages = en;
    }
  }
  document.documentElement.lang = language;
  document.documentElement.dir = RTL.has(language) ? 'rtl' : 'ltr';
  return language;
}

export function currentLanguage() {
  return language;
}

// Missing keys fall back to English, so a partial translation never shows a raw key.
export function t(key, vars = {}) {
  const value = messages[key] ?? en[key] ?? key;
  if (typeof value !== 'string') return value;
  return value.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

export function translateDocument(root = document) {
  for (const node of root.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  for (const node of root.querySelectorAll('[data-i18n-aria]')) node.setAttribute('aria-label', t(node.dataset.i18nAria));
  for (const node of root.querySelectorAll('[data-i18n-placeholder]')) node.setAttribute('placeholder', t(node.dataset.i18nPlaceholder));
}
