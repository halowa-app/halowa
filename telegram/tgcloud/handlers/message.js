import { api } from 'sdk';

const welcome = [
  'Halo est connecté à Telegram Serverless.',
  '',
  'Ce bot sert de relais à l’application Halo. La carte et les messages privés ne sont pas disponibles dans cette conversation.',
  '',
  'Pour vérifier le relais : ouvre « Messages enregistrés », écris @halowa_bot H1:ping, puis attends le résultat Halo. Sa description doit afficher H1:ok:pong. Ne sélectionne pas le résultat et n’envoie pas le message.',
].join('\n');

export default async function (message) {
  const command = message.text?.trim().split(/\s+/, 1)[0]?.toLowerCase();
  if (!['/start', '/start@halowa_bot', '/help', '/help@halowa_bot'].includes(command)) return;
  await api.sendMessage({ chat_id: message.chat.id, text: welcome });
}
