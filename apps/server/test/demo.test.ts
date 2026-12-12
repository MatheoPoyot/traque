import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PingSnapshot } from '@traque/shared';
import { openDatabase, type Database } from '../src/db';
import { Store } from '../src/store/Store';
import { startTestServer, unwrap, waitFor, type TestClient } from './helpers';

const CENTER = { lat: 48.8566, lng: 2.3522 };

describe('démo contre des bots', () => {
  let server: Awaited<ReturnType<typeof startTestServer>>;
  let database: Database;
  beforeEach(async () => {
    database = await openDatabase();
    // Hasard fixe : les bots se comportent toujours pareil.
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    server = await startTestServer({ store: new Store(database.db), random });
  });
  afterEach(async () => {
    await server.close();
    await database.close();
  });

  /** Avance le temps seconde par seconde (les bots marchent à chaque tic). */
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      server.clock.advance(1000);
      server.tick();
    }
  };

  it('en chasseur : 3 bots fuyards, la partie démarre tout de suite, pas de classement', async () => {
    const me = await server.connect('Nina');
    const pings: PingSnapshot[] = [];
    me.on('ping:snapshot', (p) => pings.push(p));
    const state = unwrap(await me.call('demo:start', { team: 'hunter', center: CENTER }));
    expect(state.demo).toBe(true);
    expect(state.group).toBeNull();
    expect(state.phase).toBe('headstart');
    expect(state.players.filter((p) => p.isBot && p.team === 'runner')).toHaveLength(3);

    // Personne d'autre ne peut rejoindre une démo.
    const other = await server.connect('Intrus');
    expect(await other.call('game:join', { code: state.code, team: 'runner' })).toEqual({
      ok: false,
      error: 'game_not_found',
    });

    // Pendant l'avance, le chasseur ne voit pas les bots fuyards ; au début de la chasse, il reçoit un ping.
    run(30);
    expect(me.known.size).toBe(0);
    run(31);
    await waitFor(() => pings.length > 0);
    expect(pings[0]!.positions).toHaveLength(3);
    // Les bots se sont cachés (ils ne sont plus tous au centre).
    expect(pings[0]!.positions.some((p) => Math.abs(p.lat - CENTER.lat) > 0.0005)).toBe(true);
  });

  it('un bot fuyard conteste une prise si le chasseur est loin', async () => {
    const me = await server.connect('Nina');
    const state = unwrap(await me.call('demo:start', { team: 'hunter', center: CENTER }));
    run(61);
    const bot = state.players.find((p) => p.isBot)!;
    unwrap(await me.call('loc:update', { lat: CENTER.lat + 0.01, lng: CENTER.lng, accuracy: 5 })); // 1 km plus loin
    unwrap(await me.call('catch:claim', { targetId: bot.id }));
    const events: string[] = [];
    me.on('game:event', (e) => events.push(e.kind));
    run(3);
    await waitFor(() => events.includes('catch_contested'));
  });

  it('en fuyard : le bot chasseur suit le ping, me trouve et annonce la prise', async () => {
    const me = await server.connect('Nina');
    unwrap(await me.call('demo:start', { team: 'runner', center: CENTER }));
    const hunters = me.lastState!.players.filter((p) => p.team === 'hunter');
    expect(hunters).toHaveLength(1);
    expect(hunters[0]!.isBot).toBe(true);
    // Je reste caché à 150 m du centre.
    const spot = { lat: CENTER.lat + 0.00135, lng: CENTER.lng };
    for (let i = 0; i < 60 && !me.lastState!.pendingCatches.length; i++) {
      await me.call('loc:update', { ...spot, accuracy: 5 });
      run(5);
      await new Promise((r) => setTimeout(r, 5));
    }
    await waitFor(() => me.lastState!.pendingCatches.some((c) => c.targetId === me.lastState!.youId));
    const claim = me.lastState!.pendingCatches[0]!;
    unwrap(await me.call('catch:respond', { catchId: claim.id, accept: true }));
    await waitFor(() => me.lastState!.players.find((p) => p.id === me.lastState!.youId)!.status === 'spectator');
  });

  it('quitter la démo la supprime', async () => {
    const me = await server.connect('Nina');
    const { code } = unwrap(await me.call('demo:start', { team: 'hunter', center: CENTER }));
    unwrap(await me.call('game:leave', {}));
    expect(server.games.get(code)).toBeUndefined();
  });
});

describe('classement et replay par le réseau', () => {
  let server: Awaited<ReturnType<typeof startTestServer>>;
  let database: Database;
  beforeEach(async () => {
    database = await openDatabase();
    server = await startTestServer({ store: new Store(database.db) });
  });
  afterEach(async () => {
    await server.close();
    await database.close();
  });

  it('une manche terminée apparaît au classement du groupe ; le replay est réservé aux joueurs', async () => {
    const { hunters, runners, all } = await server.startedGame(1, 2);
    const groupId = hunters[0]!.lastState!.group!.id;
    expect(all.every((c) => c.lastState!.group?.id === groupId)).toBe(true);
    server.clock.advance(3 * 60_000);
    server.tick();
    for (const r of runners as TestClient[]) {
      const { catchId } = unwrap(await hunters[0]!.call('catch:claim', { targetId: r.lastState!.youId }));
      unwrap(await r.call('catch:respond', { catchId, accept: true }));
    }
    await waitFor(() => hunters[0]!.lastState!.phase === 'ended');
    const resultId = hunters[0]!.lastState!.result!.resultId!;
    expect(resultId).toBeTruthy();

    let board = unwrap(await runners[0]!.call('leaderboard:get', { groupId, period: 'all' }));
    for (let i = 0; i < 50 && board.rows.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 20)); // l'enregistrement se fait en arrière-plan
      board = unwrap(await runners[0]!.call('leaderboard:get', { groupId, period: 'all' }));
    }
    expect(board.group.name).toBe('Potes');
    expect(board.rows[0]).toMatchObject({ name: 'H0', points: 16, isYou: false });
    expect(board.rows.find((r) => r.isYou)?.name).toBe('R0');

    const replay = unwrap(await runners[1]!.call('replay:get', { resultId }));
    expect(replay.players).toHaveLength(3);
    const stranger = await server.connect('Inconnu');
    expect(await stranger.call('replay:get', { resultId })).toEqual({ ok: false, error: 'not_allowed' });
    expect(await stranger.call('leaderboard:get', { groupId: crypto.randomUUID(), period: 'all' })).toEqual({
      ok: false,
      error: 'not_found',
    });
  });
});
