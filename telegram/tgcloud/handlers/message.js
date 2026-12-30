import { api } from 'sdk';
import { nativeLocationEvent } from '../lib/nativeLocation.js';
import { nativeStore } from '../lib/nativeStore.js';
import { tr } from '../lib/i18n.js';
import { miniAppUrl } from '../lib/links.js';
import { settings } from '../lib/sealed.js';

// The bot answers in the sender's Telegram language.
function welcome(user) {
  return ['botConnected', 'botShareHowTo', 'botPrivacy', 'botOpenHint', 'botCommands'].map(key => tr(user, key)).join('\n\n');
}

function miniAppButton(user, demo) {
  return { inline_keyboard: [[{
    text: tr(user, demo ? 'btnDemo' : 'btnMap'),
    web_app: { url: demo ? `${miniAppUrl}?demo=1` : miniAppUrl },
  }]] };
}

export default async function (message, ctx) {
  const liveLocation = nativeLocationEvent(message, ctx?.update?.update_id, false);
  if (liveLocation) {
    // Someone who chose encrypted positions in Halo is never stored from Telegram's readable live location.
    if (await settings.locationMode(liveLocation.ownerId) !== 'halo') await nativeStore.write(liveLocation);
    return;
  }
  const command = message.text?.trim().split(/\s+/, 1)[0]?.toLowerCase();
  if (message.chat.type === 'private' && ['/status', '/status@halowa_bot'].includes(command)) {
    await api.sendMessage({ chat_id: message.chat.id, text: tr(message.from, 'botStatus') });
    return;
  }
  if (message.chat.type === 'private' && ['/demo', '/demo@halowa_bot', '/widget', '/widget@halowa_bot'].includes(command)) {
    const demo = command.startsWith('/demo');
    await api.sendMessage({
      chat_id: message.chat.id,
      text: tr(message.from, demo ? 'botDemo' : 'botWidget'),
      reply_markup: miniAppButton(message.from, demo),
    });
    return;
  }
  if (!['/start', '/start@halowa_bot', '/help', '/help@halowa_bot'].includes(command)) return;
  // A Halo QR code links to t.me/halowa_bot?start=add-<code>: Telegram sends "/start add-<code>", and the button
  // opens Halo on the Contacts tab with that code filled in. Only the code's own characters are passed on.
  const payload = message.text.trim().split(/\s+/)[1] || '';
  const add = command.startsWith('/start') ? payload.match(/^add-([0-9A-Za-z]{9,12})$/)?.[1] : null;
  await api.sendMessage({
    chat_id: message.chat.id,
    text: welcome(message.from),
    reply_markup: { inline_keyboard: [[{
      text: tr(message.from, 'btnOpen'),
      web_app: { url: add ? `${miniAppUrl}?add=${add}` : miniAppUrl },
    }]] },
  });
}
