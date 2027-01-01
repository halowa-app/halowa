import { boolean, integer, real, text, table } from 'sdk/db';

// A contact must accept an invitation before either side can use it in Halo.
export const contacts = table('contacts', {
  id: text('id').primaryKey(),
  requesterId: integer('requester_id').notNull(),
  inviteeId: integer('invitee_id').notNull(),
  approved: boolean('approved').notNull().default(false),
});

export const permissions = table('permissions', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  viewerId: integer('viewer_id').notNull(),
  epoch: text('epoch').notNull(),
});

// One row per owner. Updates replace the previous encrypted position.
export const latestPositions = table('latest_positions', {
  ownerId: integer('owner_id').primaryKey(),
  epoch: text('epoch').notNull(),
  generation: integer('generation').notNull(),
  sequence: integer('sequence').notNull(),
  intervalSeconds: integer('interval_seconds').notNull(),
  ciphertext: text('ciphertext'),
  updatedAt: integer('updated_at').notNull(),
  active: boolean('active').notNull().default(false),
});

// Telegram native live locations are separate from client-encrypted positions.
export const nativeLivePositions = table('native_live_positions', {
  ownerId: integer('owner_id').primaryKey(),
  messageId: integer('message_id').notNull(),
  startedAt: integer('started_at').notNull(),
  eventAt: integer('event_at').notNull(),
  updateId: integer('update_id').notNull(),
  latitude: real('latitude'),
  longitude: real('longitude'),
  accuracy: real('accuracy'),
  expiresAt: integer('expires_at'),
  active: boolean('active').notNull().default(false),
});

export const nativeLocationGrants = table('native_location_grants', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  viewerId: integer('viewer_id').notNull(),
});

export const nativeProfiles = table('native_profiles', {
  userId: integer('user_id').primaryKey(),
  name: text('name').notNull(),
  username: text('username'),
  photoUrl: text('photo_url'),
  // Telegram language of the person, so signs sent to them arrive in their language.
  languageCode: text('language_code'),
  updatedAt: integer('updated_at').notNull(),
});

// Directional cool-down after a refusal: requester_id cannot invite invitee_id again before blocked_until.
export const contactBlocks = table('contact_blocks', {
  id: text('id').primaryKey(),
  blockedUntil: integer('blocked_until').notNull(),
});

// One row per sent invitation, kept for a day, to cap how many invitations one account can send.
export const inviteEvents = table('invite_events', {
  id: text('id').primaryKey(),
  requesterId: integer('requester_id').notNull(),
  createdAt: integer('created_at').notNull(),
});

// One row per sent sign, kept for an hour, to cap how many signs one account can send.
export const signalEvents = table('signal_events', {
  id: text('id').primaryKey(),
  senderId: integer('sender_id').notNull(),
  createdAt: integer('created_at').notNull(),
});

// Public keys of each person's devices (at most five). Private keys never leave the device.
export const deviceKeys = table('device_keys', {
  id: text('id').primaryKey(),
  userId: integer('user_id').notNull(),
  deviceId: text('device_id').notNull(),
  publicKey: text('public_key').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

// End-to-end encrypted signs waiting for one device of the recipient. The server cannot read them.
export const sealedSignals = table('sealed_signals', {
  id: text('id').primaryKey(),
  recipientId: integer('recipient_id').notNull(),
  deviceId: text('device_id').notNull(),
  senderId: integer('sender_id').notNull(),
  envelope: text('envelope').notNull(),
  createdAt: integer('created_at').notNull(),
});

// A copy of each plain (unencrypted) sign, so the Mini App can show it too, not only the bot's message.
// The bot already wrote it in clear to the recipient: this keeps who, which preset sign and when, for 48 hours.
export const plainSignals = table('plain_signals', {
  id: text('id').primaryKey(),
  recipientId: integer('recipient_id').notNull(),
  senderId: integer('sender_id').notNull(),
  kind: text('kind').notNull(),
  emoji: text('emoji'),
  createdAt: integer('created_at').notNull(),
});

// 'telegram': live location shared in the bot chat (works in the background, readable by Telegram and the server).
// 'halo': position encrypted by the Mini App for each allowed contact (only while Halo is open).
export const userSettings = table('user_settings', {
  userId: integer('user_id').primaryKey(),
  locationMode: text('location_mode').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

// Latest encrypted position of an owner, one copy per allowed viewer device.
export const sealedLocations = table('sealed_locations', {
  id: text('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  viewerId: integer('viewer_id').notNull(),
  deviceId: text('device_id').notNull(),
  envelope: text('envelope').notNull(),
  updatedAt: integer('updated_at').notNull(),
});
