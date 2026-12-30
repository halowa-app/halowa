// The signs a person can send, the emoji each one shows by default, and the emoji they may pick instead.
// The server keeps the same lists (tgcloud/lib/sealed.js) and refuses anything else.
export const SIGNAL_KINDS = ['fine', 'arrived', 'thinking', 'miss', 'allGood', 'safe'];
export const KIND_EMOJI = { fine: '😊', arrived: '🏡', thinking: '💭', miss: '💕', allGood: '☀️', safe: '😌' };
export const SIGN_EMOJI = ['😊', '🏡', '💭', '💕', '☀️', '😌', '❤️', '🥰', '🤗', '✨', '☕', '🌙', '😘', '🥺', '🎉', '😴'];

// Emoji are drawn from Apple's images (the set Telegram uses on every platform) so a sign looks the same
// on iPhone and Android. The files live in public/emoji, named by code point without the variation selector.
export const emojiFile = emoji => `${import.meta.env?.BASE_URL || '/'}emoji/${[...emoji].map(char => char.codePointAt(0).toString(16)).filter(code => code !== 'fe0f').join('-')}.png`;
