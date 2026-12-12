import { buildApp } from './app';
import { config } from './config';

const { app, games } = await buildApp({ logger: true, corsOrigins: [config.publicUrl], minuteMs: config.minuteMs });
if (config.minuteMs !== 60_000) app.log.warn(`⚠️ Temps accéléré : 1 minute de jeu = ${config.minuteMs} ms`);

// Ménage régulier des parties abandonnées (toutes les 10 minutes).
setInterval(() => {
  const removed = games.sweep(Date.now(), config.idleGameMs);
  if (removed.length) app.log.info(`Parties supprimées (inactives) : ${removed.join(', ')}`);
}, 10 * 60_000).unref();

// Arrêt propre (Docker envoie SIGTERM lors d'un redémarrage).
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    app.log.info(`Signal ${signal} reçu, arrêt du serveur…`);
    void app.close().then(() => process.exit(0));
  });
}

await app.listen({ port: config.port, host: config.host });
