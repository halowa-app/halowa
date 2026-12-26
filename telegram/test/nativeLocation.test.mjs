import test from 'node:test';
import assert from 'node:assert/strict';
import { isVisibleNativeLocation, maxLocationAgeMs, nativeLocationEvent } from '../tgcloud/lib/nativeLocation.js';

const now = 1_798_000_000_000;
const base = {
  message_id: 8,
  date: now / 1000,
  from: { id: 101 },
  chat: { id: 101, type: 'private' },
  location: { latitude: 48.8566, longitude: 2.3522, live_period: 3600, horizontal_accuracy: 12 },
};

test('only an original private live-location message is accepted', () => {
  const event = nativeLocationEvent(base, 0, false, now);
  assert.equal(event.ownerId, 101);
  assert.equal(event.active, true);
  assert.equal(event.expiresAt, now + 3_600_000);
  assert.equal(event.accuracy, 12);
  assert.equal(nativeLocationEvent({ ...base, location: { latitude: 48, longitude: 2 } }, 1, false, now), null);
  assert.equal(nativeLocationEvent({ ...base, chat: { id: -10, type: 'group' } }, 1, false, now), null);
  assert.equal(nativeLocationEvent({ ...base, forward_origin: { type: 'user' } }, 1, false, now), null);
  assert.equal(nativeLocationEvent({ ...base, from: { id: 202 } }, 1, false, now), null);
});

test('an edit can update or stop the native live location', () => {
  const edited = { ...base, edit_date: now / 1000 + 15,
    location: { ...base.location, latitude: 48.86, longitude: 2.36 } };
  const update = nativeLocationEvent(edited, 2, true, now + 15_000);
  assert.equal(update.latitude, 48.86);
  assert.equal(update.eventAt, now + 15_000);
  const stopped = nativeLocationEvent({ ...edited, location: { latitude: 48.86, longitude: 2.36 } }, 3, true, now + 15_000);
  assert.equal(stopped.active, false);
  assert.equal(stopped.latitude, null);
  assert.equal(isVisibleNativeLocation(stopped, now + 15_000), false);
});

test('expired and stale points are never returned as live', () => {
  const event = nativeLocationEvent(base, 1, false, now);
  assert.equal(isVisibleNativeLocation(event, now + 3_599_000), true);
  assert.equal(isVisibleNativeLocation(event, now + 3_600_000), false);
  const indefinite = nativeLocationEvent({ ...base, location: { ...base.location, live_period: 0x7fffffff } }, 1, false, now);
  assert.equal(indefinite.expiresAt, null);
  assert.equal(isVisibleNativeLocation(indefinite, now + maxLocationAgeMs), false);
});
