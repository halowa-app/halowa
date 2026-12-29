export const miniAppUrl = 'https://app8604796650.tgcloud.ai/';

export function openHaloButton(text, query = '') {
  return { inline_keyboard: [[{ text, web_app: { url: `${miniAppUrl}${query}` } }]] };
}
