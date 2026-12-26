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
  'La carte de la Mini App est en cours de raccordement. Envoyer la position ici ne la rend pas encore consultable dans l’interface actuelle.',
].join('\n');

export default async function (message, ctx) {
  const liveLocation = nativeLocationEvent(message, ctx?.update?.update_id, false);
  if (liveLocation) {
    await nativeStore.write(liveLocation);
    return;
  }
  const command = message.text?.trim().split(/\s+/, 1)[0]?.toLowerCase();
  if (!['/start', '/start@halowa_bot', '/help', '/help@halowa_bot'].includes(command)) return;
  await api.sendMessage({ chat_id: message.chat.id, text: welcome });
}
