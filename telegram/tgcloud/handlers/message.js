import { api } from 'sdk';
import { nativeLocationEvent } from '../lib/nativeLocation.js';
import { nativeStore } from '../lib/nativeStore.js';

const welcome = [
  'Halo est connecté.',
  '',
  'Pour partager ta position, utilise le bouton de pièce jointe dans cette conversation, puis « Position » → « Partager ma position en direct ». Choisis la durée dans Telegram. Tu peux arrêter le partage ici à tout moment.',
  '',
  'Halo conserve uniquement ta dernière position en direct. Elle sera visible dans la carte Halo uniquement par les contacts que tu auras acceptés et autorisés. Telegram et ce bot reçoivent les coordonnées en clair ; ce partage n’est pas un Secret Chat.',
  '',
  'Ouvre Halo avec le bouton ci-dessous pour voir la carte et choisir les contacts autorisés.',
  'Pour essayer sans partager ta position, envoie /demo.',
].join('\n');

export default async function (message, ctx) {
  const liveLocation = nativeLocationEvent(message, ctx?.update?.update_id, false);
  if (liveLocation) {
    await nativeStore.write(liveLocation);
    return;
  }
  const command = message.text?.trim().split(/\s+/, 1)[0]?.toLowerCase();
  if (message.chat.type === 'private' && ['/demo', '/demo@halowa_bot'].includes(command)) {
    await api.sendMessage({
      chat_id: message.chat.id,
      text: 'Démo Halo : les personnes et positions sont fictives. Rien n’est enregistré dans la base.',
      reply_markup: { inline_keyboard: [[{
        text: 'Ouvrir la démo',
        web_app: { url: 'https://app8604796650.tgcloud.ai/?demo=1' },
      }]] },
    });
    return;
  }
  if (!['/start', '/start@halowa_bot', '/help', '/help@halowa_bot'].includes(command)) return;
  await api.sendMessage({
    chat_id: message.chat.id,
    text: welcome,
    reply_markup: { inline_keyboard: [[{
      text: 'Ouvrir Halo',
      web_app: { url: 'https://app8604796650.tgcloud.ai/' },
    }]] },
  });
}
