import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import pg from 'pg';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface Database {
  db: Db;
  /** Description lisible (pour les journaux), sans mot de passe. */
  label: string;
  close(): Promise<void>;
}

/**
 * Dossier des migrations SQL (drizzle/). On le cherche en remontant depuis ce fichier :
 * ça marche aussi bien en développement (src/db) qu'une fois compilé (dist/).
 */
function migrationsFolder(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 4; i++) {
    const candidate = join(dir, 'drizzle');
    if (existsSync(join(candidate, 'meta', '_journal.json'))) return candidate;
    dir = dirname(dir);
  }
  throw new Error('Dossier des migrations « drizzle » introuvable');
}

/**
 * Ouvre la base de données et applique les migrations (création/mise à jour des tables).
 *  - `url` (DATABASE_URL) : vrai PostgreSQL (production sur le VPS).
 *  - sinon : PGlite, un PostgreSQL embarqué (développement et tests, rien à installer).
 *    `dataDir` absent = base en mémoire, effacée à l'arrêt.
 */
export async function openDatabase(opts: { url?: string; dataDir?: string } = {}): Promise<Database> {
  if (opts.url) {
    const pool = new pg.Pool({ connectionString: opts.url, max: 5 });
    const db = drizzlePg(pool, { schema });
    await migratePg(db, { migrationsFolder: migrationsFolder() });
    const host = new URL(opts.url).host;
    return { db: db as unknown as Db, label: `PostgreSQL (${host})`, close: () => pool.end() };
  }
  // Premier lancement : le dossier de la base locale n'existe pas encore.
  if (opts.dataDir) mkdirSync(opts.dataDir, { recursive: true });
  const client = new PGlite(opts.dataDir);
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder: migrationsFolder() });
  return {
    db: db as unknown as Db,
    label: opts.dataDir ? `PGlite (${opts.dataDir})` : 'PGlite (en mémoire)',
    close: () => client.close(),
  };
}
