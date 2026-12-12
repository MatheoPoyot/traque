import Fastify from 'fastify';
import { Server } from 'socket.io';
import { GameManager } from './game/GameManager';
import { registerSocket, type TraqueServer } from './socket/registerSocket';

export interface AppOptions {
  /** Origines autorisées pour Socket.IO (utile seulement en développement). */
  corsOrigins?: string[];
  logger?: boolean;
  /** Horloge (remplaçable dans les tests pour simuler le temps qui passe). */
  now?: () => number;
}

/** Construit le serveur HTTP (Fastify) + WebSocket (Socket.IO), sans le démarrer. */
export async function buildApp(opts: AppOptions = {}) {
  const app = Fastify({ logger: opts.logger ?? false });
  const games = new GameManager();

  app.get('/api/health', async () => ({ ok: true, games: games.size }));

  const io: TraqueServer = new Server(app.server, {
    path: '/socket.io',
    cors: opts.corsOrigins ? { origin: opts.corsOrigins } : undefined,
    // Petits messages seulement (positions, chat). On limite la taille pour éviter les abus.
    maxHttpBufferSize: 200_000,
  });
  registerSocket(io, games, opts.now);

  app.addHook('onClose', async () => {
    await io.close();
  });

  return { app, io, games };
}
