// The signs a person can send, the emoji each one shows by default, and the emoji they may pick instead.
// The server keeps the same lists (tgcloud/lib/sealed.js) and refuses anything else.
export const SIGNAL_KINDS = ['fine', 'arrived', 'thinking', 'miss', 'allGood', 'safe'];
export const KIND_EMOJI = { fine: '😊', arrived: '🏡', thinking: '💭', miss: '💕', allGood: '☀️', safe: '😌' };
export const SIGN_EMOJI = ['😊', '🏡', '💭', '💕', '☀️', '😌', '❤️', '🥰', '🤗', '✨', '☕', '🌙', '😘', '🥺', '🎉', '😴'];
