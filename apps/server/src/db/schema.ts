import { boolean, index, integer, jsonb, pgTable, serial, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Tables de la base PostgreSQL. Les parties EN COURS restent en mémoire ;
// on n'enregistre ici que ce qui doit durer : résultats, classement, replays, notifications.
// ⚠️ Après une modification : `pnpm --filter @traque/server db:generate` (crée une migration SQL).

/** Groupes d'amis (le classement est calculé par groupe). */
export const groups = pgTable('groups', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Une manche terminée. */
export const results = pgTable(
  'results',
  {
    id: uuid('id').primaryKey(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => groups.id, { onDelete: 'cascade' }),
    gameCode: text('game_code').notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
    winner: text('winner', { enum: ['hunters', 'runners'] }).notNull(),
    reason: text('reason', { enum: ['all_caught', 'time'] }).notNull(),
    playerCount: integer('player_count').notNull(),
  },
  (t) => [index('results_group_idx').on(t.groupId, t.endedAt)],
);

/**
 * Points de chaque joueur pour une manche.
 * `playerKey` : empreinte (hachage) de l'identifiant de l'appareil. Elle permet de
 * reconnaître un joueur d'une partie à l'autre sans jamais stocker son identifiant.
 */
export const scores = pgTable(
  'scores',
  {
    id: serial('id').primaryKey(),
    resultId: uuid('result_id')
      .notNull()
      .references(() => results.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id').notNull(),
    playerKey: text('player_key').notNull(),
    name: text('name').notNull(),
    color: text('color').notNull(),
    avatar: text('avatar').notNull(),
    team: text('team', { enum: ['hunter', 'runner'] }).notNull(),
    points: integer('points').notNull(),
    won: boolean('won').notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('scores_group_idx').on(t.groupId, t.endedAt), index('scores_result_idx').on(t.resultId)],
);

/** Trajets pour le replay. Effacés automatiquement au bout de 7 jours (vie privée). */
export const replays = pgTable(
  'replays',
  {
    resultId: uuid('result_id')
      .primaryKey()
      .references(() => results.id, { onDelete: 'cascade' }),
    data: jsonb('data').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('replays_created_idx').on(t.createdAt)],
);

/** Abonnements aux notifications Web Push (un par téléphone). */
export const pushSubscriptions = pgTable('push_subscriptions', {
  deviceId: text('device_id').primaryKey(),
  subscription: jsonb('subscription').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
