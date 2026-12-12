import { buildApp } from './app';
import { config } from './config';
import { openDatabase } from './db';
import { PushService } from './push/PushService';
import { Store } from './store/Store';

const warnings: string[] = [];
const push = PushService.fromEnv(process.env, (msg) => warnings.push(msg));

// Base de données : crée/met à jour les tables au démarrage.
const database = await openDatabase({ url: config.databaseUrl, dataDir: config.pgliteDir });
const store = new Store(database.db);
push.attachPersistence(
  { save: (id, sub) => store.savePushSubscription(id, sub), remove: (id) => store.deletePushSubscription(id) },
  await store.loadPushSubscriptions(),
);
const { app, games } = await buildApp({
  logger: true,
  corsOrigins: [config.publicUrl],
  minuteMs: config.minuteMs,
  push,
  appName: config.appName,
  store,
});
for (const w of warnings) app.log.warn(w);
app.log.info(`Base de données : ${database.label}`);
app.addHook('onClose', () => database.close());

// Vie privée : les trajets (replays) sont effacés au bout de 7 jours. Vérifié toutes les heures.
const purge = () =>
  store
    .purgeOldReplays(Date.now())
    .then((n) => n && app.log.info(`${n} replay(s) de plus de 7 jours effacé(s)`))
    .catch((err) => app.log.error(err, 'Ménage des replays impossible'));
void purge();
setInterval(purge, 3600_000).unref();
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
