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
