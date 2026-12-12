import Fastify from 'fastify';
import { Server } from 'socket.io';
import { GameManager } from './game/GameManager';
import { PushService } from './push/PushService';
import type { Store } from './store/Store';
import { registerSocket, type TraqueServer } from './socket/registerSocket';

export interface AppOptions {
  /** Origines autorisées pour Socket.IO (utile seulement en développement). */
  corsOrigins?: string[];
  logger?: boolean;
  /** Horloge (remplaçable dans les tests pour simuler le temps qui passe). */
  now?: () => number;
  /** Durée d'une « minute » de jeu en ms (par défaut 60 000). */
  minuteMs?: number;
  /** Faux = pas de tic automatique (les tests appellent `tick()` eux-mêmes). */
  autoTick?: boolean;
  /** Service de notifications Web Push (absent = pas de notifications). */
  push?: PushService;
  appName?: string;
  /** Base de données (classement, replays). */
  store?: Store;
  /** Hasard (tests). */
  random?: () => number;
}

/** Construit le serveur HTTP (Fastify) + WebSocket (Socket.IO), sans le démarrer. */
export async function buildApp(opts: AppOptions = {}) {
  const app = Fastify({ logger: opts.logger ?? false });
  const games = new GameManager(opts.minuteMs);

  app.get('/api/health', async () => ({ ok: true, games: games.size }));

  // Clé publique VAPID : le navigateur en a besoin pour s'abonner aux notifications.
  app.get('/api/push/key', async (_req, reply) => {
    if (!opts.push) return reply.code(404).send({ error: 'push_disabled' });
    return { publicKey: opts.push.vapid.publicKey };
  });

  const io: TraqueServer = new Server(app.server, {
    path: '/socket.io',
    cors: opts.corsOrigins ? { origin: opts.corsOrigins } : undefined,
    // Petits messages seulement (positions, chat). On limite la taille pour éviter les abus.
    maxHttpBufferSize: 200_000,
  });
  const { tick } = registerSocket(io, games, {
    now: opts.now,
    push: opts.push,
    appName: opts.appName,
    store: opts.store,
    random: opts.random,
  });

  // Le « tic » : toutes les secondes, le serveur fait avancer les parties en cours.
  const ticker = opts.autoTick === false ? null : setInterval(tick, 1000);
  ticker?.unref();

  app.addHook('onClose', async () => {
    if (ticker) clearInterval(ticker);
    await io.close();
  });

  return { app, io, games, tick };
}
