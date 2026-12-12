// Configuration lue depuis les variables d'environnement (voir .env.example à la racine).

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  /** Port d'écoute du serveur. */
  port: int('PORT', 3100),
  /** Adresse d'écoute. Dans Docker : 0.0.0.0 (le port n'est publié que sur 127.0.0.1 du VPS). */
  host: process.env.HOST ?? '127.0.0.1',
  /** Adresse publique du site, ex. https://traque.mondomaine.fr (sert aux liens d'invitation, CORS…). */
  publicUrl: process.env.PUBLIC_URL ?? 'http://localhost:5173',
  /** Parties sans aucun joueur connecté supprimées de la mémoire au bout de ce délai. */
  idleGameMs: int('IDLE_GAME_MINUTES', 6 * 60) * 60_000,
  /**
   * DÉVELOPPEMENT UNIQUEMENT : durée d'une « minute » de jeu en ms.
   * Ex. DEV_MINUTE_MS=2000 → une partie de 5 min dure 10 secondes. Ne pas utiliser en production.
   */
  minuteMs: int('DEV_MINUTE_MS', 60_000),
  /**
   * Base PostgreSQL, ex. postgres://traque:motdepasse@host.docker.internal:5432/traque
   * Vide = base PGlite locale dans `PGLITE_DIR` (développement, rien à installer).
   */
  databaseUrl: process.env.DATABASE_URL || undefined,
  /** `memory` = base effacée à l'arrêt (tests de bout en bout). */
  pgliteDir: process.env.PGLITE_DIR === 'memory' ? undefined : (process.env.PGLITE_DIR ?? '.data/pglite'),
  /** Nom de l'appli affiché dans les notifications. */
  appName: process.env.APP_NAME ?? 'TRAQUE',
};
