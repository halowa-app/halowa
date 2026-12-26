export const maxLocationAgeMs = 24 * 60 * 60 * 1000;
const indefiniteLivePeriod = 0x7fffffff;

const positiveId = value => Number.isSafeInteger(value) && value > 0;

export function nativeLocationEvent(message, updateId, edited, now = Date.now()) {
  if (!Number.isSafeInteger(updateId) || updateId < 0 || !positiveId(message?.from?.id) ||
      message?.chat?.type !== 'private' || message.chat.id !== message.from.id ||
      !positiveId(message.message_id) || !positiveId(message.date) || message.forward_origin) return null;

  const location = message.location;
  const livePeriod = location?.live_period;
  if (!edited && (!Number.isSafeInteger(livePeriod) || livePeriod <= 0)) return null;
  if (edited && !location) return null;
  if (edited && livePeriod !== undefined && (!Number.isSafeInteger(livePeriod) || livePeriod < 0)) return null;
  if (location && (!Number.isFinite(location.latitude) || Math.abs(location.latitude) > 90 ||
      !Number.isFinite(location.longitude) || Math.abs(location.longitude) > 180)) return null;

  const startedAt = message.date * 1000;
  const eventAt = (message.edit_date || message.date) * 1000;
  if (startedAt > now + 5 * 60_000 || eventAt > now + 5 * 60_000) return null;
  const expiresAt = livePeriod === indefiniteLivePeriod ? null : Number.isSafeInteger(livePeriod) && livePeriod > 0
    ? startedAt + livePeriod * 1000 : eventAt;
  const active = Boolean(location && livePeriod > 0 && (expiresAt === null || expiresAt > now) && eventAt + maxLocationAgeMs > now);
  return {
    ownerId: message.from.id,
    messageId: message.message_id,
    startedAt,
    eventAt,
    updateId,
    latitude: active ? location.latitude : null,
    longitude: active ? location.longitude : null,
    accuracy: active && Number.isFinite(location.horizontal_accuracy) && location.horizontal_accuracy >= 0 && location.horizontal_accuracy <= 1500 ? location.horizontal_accuracy : null,
    expiresAt: active ? expiresAt : eventAt,
    active,
  };
}

export function isVisibleNativeLocation(position, now = Date.now()) {
  return Boolean(position?.active && Number.isFinite(position.latitude) && Number.isFinite(position.longitude) &&
    position.eventAt + maxLocationAgeMs > now && (position.expiresAt === null || position.expiresAt > now));
}
