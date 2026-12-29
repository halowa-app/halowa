import { EndpointError } from 'sdk';
import { messages } from './messages.js';

// Same rules as the Mini App: Telegram's official languages, with English for any other language.
const ALIASES = { no: 'nb', nn: 'nb', pt: 'pt-br', iw: 'he', in: 'id' };

export function pickLanguage(code) {
  const tag = String(code || '').toLowerCase().replace('_', '-');
  const base = tag.split('-')[0];
  for (const candidate of [tag, ALIASES[tag], base, ALIASES[base]]) {
    if (candidate && Object.hasOwn(messages, candidate)) return candidate;
  }
  return 'en';
}

// `user` is a Telegram user object (initData.user or message.from); its language_code picks the language.
export function tr(user, key) {
  return messages[pickLanguage(user?.language_code)][key] ?? messages.en[key];
}

export function fail(ctx, key, code) {
  return new EndpointError(tr(ctx?.initData?.user, key), { code });
}
