import { tdlib, type TdObject } from './tdlib';

const botUsername = 'halowa_bot';

function positiveId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error('Telegram returned an invalid account or chat ID.');
  }
  return value;
}

export async function queryHaloBot(query: string): Promise<string> {
  if (!/^H1:[A-Za-z0-9:_-]+$/.test(query) || query.length > 256) {
    throw new Error('Invalid Halo bot query.');
  }
  const state = await tdlib.authorizationState();
  if (state['@type'] !== 'authorizationStateReady') {
    throw new Error('Connect your Telegram account before querying Halo.');
  }

  const botChat = await tdlib.send({ '@type': 'searchPublicChat', username: botUsername });
  const botType = botChat.type as TdObject | undefined;
  if (botType?.['@type'] !== 'chatTypePrivate') {
    throw new Error('Halo bot could not be resolved.');
  }
  const botId = positiveId(botType.user_id);
  const self = await tdlib.getMe();
  const selfChat = await tdlib.send({ '@type': 'createPrivateChat', user_id: positiveId(self.id), force: false });
  const answer = await tdlib.send({
    '@type': 'getInlineQueryResults',
    bot_user_id: botId,
    chat_id: positiveId(selfChat.id),
    user_location: null,
    query,
    offset: '',
  });
  const result = Array.isArray(answer.results) ? answer.results[0] as TdObject | undefined : undefined;
  if (result?.['@type'] !== 'inlineQueryResultArticle' || typeof result.description !== 'string' || !/^H1:/.test(result.description)) {
    throw new Error('Halo bot returned no usable inline result.');
  }
  return result.description;
}

export async function pingHaloBot(): Promise<boolean> {
  return await queryHaloBot('H1:ping') === 'H1:ok:pong';
}
