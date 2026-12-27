import { api } from 'sdk';
import { nativeLocationEvent } from '../lib/nativeLocation.js';
import { nativeStore } from '../lib/nativeStore.js';
import { demoWidgetPoints, mapWidgetHtml } from '../lib/mapWidget.js';

const welcome = [
  'Halo est connecté.',
  '',
  'Pour partager ta position, utilise le bouton de pièce jointe dans cette conversation, puis « Position » → « Partager ma position en direct ». Choisis la durée dans Telegram. Tu peux arrêter le partage ici à tout moment.',
  '',
  'Halo conserve uniquement ta dernière position en direct. Elle sera visible dans la carte Halo uniquement par les contacts que tu auras acceptés et autorisés. Telegram et ce bot reçoivent les coordonnées en clair ; ce partage n’est pas un Secret Chat.',
  '',
  'Ouvre Halo avec le bouton ci-dessous pour voir la carte et choisir les contacts autorisés.',
  'Envoie /widget pour un aperçu de ton cercle dans ce chat, ou /demo pour un widget et une carte fictifs.',
].join('\n');

const miniAppUrl = 'https://app8604796650.tgcloud.ai/';

function miniAppButton(demo) {
  return { inline_keyboard: [[{
    text: demo ? 'Ouvrir la démo Halo' : 'Ouvrir la carte Halo',
    web_app: { url: demo ? `${miniAppUrl}?demo=1` : miniAppUrl },
  }]] };
}

export default async function (message, ctx) {
  const liveLocation = nativeLocationEvent(message, ctx?.update?.update_id, false);
  if (liveLocation) {
    await nativeStore.write(liveLocation);
    return;
  }
  const command = message.text?.trim().split(/\s+/, 1)[0]?.toLowerCase();
  if (message.chat.type === 'private' && ['/status', '/status@halowa_bot'].includes(command)) {
    await api.sendMessage({ chat_id: message.chat.id, text: 'Halo fonctionne. Version widget 2.' });
    return;
  }
  if (message.chat.type === 'private' && ['/demo', '/demo@halowa_bot', '/widget', '/widget@halowa_bot'].includes(command)) {
    const demo = command.startsWith('/demo');
    try {
      await api.sendWidget({
        chat_id: message.chat.id,
        html: mapWidgetHtml(demo),
        height: 224,
        ...(demo ? { chat_data: JSON.stringify(demoWidgetPoints) } : {}),
        allow_queries: !demo,
        caption: demo ? 'Démo Halo : positions fictives, sans enregistrement.' : 'Aperçu de vos positions autorisées.',
      });
    } catch (error) {
      console.error('Halo widget send failed', error);
      await api.sendMessage({
        chat_id: message.chat.id,
        text: 'Le widget ne s’est pas affiché. La carte Halo reste accessible avec le bouton ci-dessous.',
        reply_markup: miniAppButton(demo),
      });
      return;
    }
    await api.sendMessage({
      chat_id: message.chat.id,
      text: demo ? 'Ouvre la démo Halo pour essayer la carte et les signaux fictifs.' : 'Ouvre la carte Halo pour voir ton cercle.',
      reply_markup: miniAppButton(demo),
    });
    return;
  }
  if (!['/start', '/start@halowa_bot', '/help', '/help@halowa_bot'].includes(command)) return;
  await api.sendMessage({
    chat_id: message.chat.id,
    text: welcome,
    reply_markup: { inline_keyboard: [[{
      text: 'Ouvrir Halo',
      web_app: { url: miniAppUrl },
    }]] },
  });
}
