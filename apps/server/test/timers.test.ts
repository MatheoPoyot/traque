import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type GameSettings, type PingSnapshot } from '@traque/shared';
import { GameRoom } from '../src/game/GameRoom';
import { settingsWithZone, startTestServer, unwrap, waitFor } from './helpers';

const MIN = 60_000;
const T0 = 1_000_000;

/** Partie lancée « à la main » (sans réseau) : 1 chasseur, 2 fuyards. */
function startedRoom(overrides: Partial<GameSettings> = {}) {
  const room = new GameRoom('ABCDEF', { ...settingsWithZone, ...overrides }, T0);
  const profile = { name: 'x', color: '#FF2D2D', avatar: '🦊' };
  const h = room.addPlayer('d-h', profile, 'hunter');
  const r1 = room.addPlayer('d-r1', profile, 'runner');
  const r2 = room.addPlayer('d-r2', profile, 'runner');
  room.setReady(r1.id, true);
  room.setReady(r2.id, true);
  room.start(h.id, T0);
  return { room, h, r1, r2 };
}

describe('minuteries (logique pure)', () => {
  it('avance des fuyards puis chasse, aux heures prévues', () => {
    const { room } = startedRoom(); // avance 3 min, chasse 45 min
    expect(room.phase).toBe('headstart');
    expect(room.phaseEndsAt).toBe(T0 + 3 * MIN);
    expect(room.tick(T0 + 3 * MIN - 1)).toEqual([]);
    expect(room.tick(T0 + 3 * MIN + 400)).toContain('phase');
    expect(room.phase).toBe('hunt');
    // La chasse dure 45 min à partir de l'heure PRÉVUE de fin d'avance (pas du tic en retard).
    expect(room.phaseEndsAt).toBe(T0 + 48 * MIN);
  });

  it('avance de 0 min : la chasse commence au premier tic', () => {
    const { room } = startedRoom({ headStartMin: 0 });
    expect(room.tick(T0)).toContain('phase');
    expect(room.phase).toBe('hunt');
  });

  it('un ping au début de la chasse, puis à chaque intervalle', () => {
    const { room } = startedRoom({ headStartMin: 0, pingIntervalMin: 5, durationMin: 20 });
    expect(room.tick(T0)).toEqual(['phase', 'ping']);
    expect(room.nextPingAt).toBe(T0 + 5 * MIN);
    expect(room.tick(T0 + 4 * MIN)).toEqual([]);
    expect(room.tick(T0 + 5 * MIN)).toEqual(['ping']);
    expect(room.tick(T0 + 10 * MIN)).toEqual(['ping']);
    expect(room.tick(T0 + 15 * MIN)).toEqual(['ping']);
    // Pas de ping à la toute fin de la manche (20 min) : il ne servirait à rien.
    expect(room.nextPingAt).toBeNull();
  });

  it('ne rattrape pas les pings manqués (serveur en retard)', () => {
    const { room } = startedRoom({ headStartMin: 0, pingIntervalMin: 5 });
    room.tick(T0);
    expect(room.tick(T0 + 17 * MIN)).toEqual(['ping']);
    expect(room.nextPingAt).toBe(T0 + 20 * MIN);
  });

  it('pings désactivés : jamais de ping', () => {
    const { room } = startedRoom({ headStartMin: 0, pingIntervalMin: null });
    expect(room.tick(T0)).toEqual(['phase']);
    expect(room.nextPingAt).toBeNull();
  });

  it('le ping contient les positions des fuyards, et seulement elles', () => {
    const { room, h, r1, r2 } = startedRoom({ headStartMin: 0 });
    room.updateLocation(h.id, { lat: 48.85, lng: 2.35, accuracy: 5 }, T0);
    room.updateLocation(r1.id, { lat: 48.851, lng: 2.35, accuracy: 5 }, T0);
    room.tick(T0);
    const ping = room.lastPing as PingSnapshot;
    expect(ping.positions.map((p) => p.id)).toEqual([r1.id]); // r2 n'a pas encore de GPS
    expect(ping.positions.some((p) => p.id === h.id)).toBe(false);
    void r2;
  });

  it('fin du temps : les fuyards encore libres gagnent', () => {
    const { room } = startedRoom({ headStartMin: 0, durationMin: 5, pingIntervalMin: null });
    room.tick(T0);
    expect(room.tick(T0 + 5 * MIN)).toEqual(['ended']);
    expect(room.phase).toBe('ended');
    expect(room.result).toMatchObject({ winner: 'runners', reason: 'time', endedAt: T0 + 5 * MIN });
    expect(room.isRunning()).toBe(false);
  });

  it('plus aucun fuyard en jeu : les chasseurs gagnent', () => {
    const { room, r1, r2 } = startedRoom({ headStartMin: 0 });
    room.tick(T0);
    r1.status = 'spectator';
    r2.status = 'spectator';
    expect(room.tick(T0 + 1000)).toEqual(['ended']);
    expect(room.result?.winner).toBe('hunters');
    expect(room.result?.reason).toBe('all_caught');
  });

  it('une « minute » raccourcie accélère tout (tests et démo)', () => {
    const room = new GameRoom('ABCDEF', settingsWithZone, T0, 1000);
    const profile = { name: 'x', color: '#FF2D2D', avatar: '🦊' };
    const h = room.addPlayer('a', profile, 'hunter');
    for (const d of ['b', 'c']) room.setReady(room.addPlayer(d, profile, 'runner').id, true);
    room.start(h.id, T0);
    expect(room.phaseEndsAt).toBe(T0 + 3000);
    void DEFAULT_SETTINGS;
  });
});

describe('minuteries (via le réseau)', () => {
  let server: Awaited<ReturnType<typeof startTestServer>>;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(async () => {
    await server.close();
  });

  it('les pings partent vers les chasseurs uniquement ; la chasse puis la fin sont annoncées à tous', async () => {
    const { hunters, runners, all } = await server.startedGame(1, 2);
    const pings = new Map<string, PingSnapshot[]>();
    for (const c of all) {
      pings.set(c.deviceId, []);
      c.on('ping:snapshot', (p) => pings.get(c.deviceId)!.push(p));
    }
    unwrap(await runners[0]!.call('loc:update', { lat: 48.8566, lng: 2.3522, accuracy: 5 }));

    // Fin de l'avance (3 min) → chasse + premier ping.
    server.clock.advance(3 * MIN);
    server.tick();
    await waitFor(() => all.every((c) => c.lastState?.phase === 'hunt'));
    await waitFor(() => pings.get(hunters[0]!.deviceId)!.length > 0);
    await new Promise((r) => setTimeout(r, 50));
    expect(pings.get(hunters[0]!.deviceId)).toHaveLength(1); // pas de doublon
    expect(pings.get(hunters[0]!.deviceId)![0]!.positions).toHaveLength(1);
    for (const r of runners) expect(pings.get(r.deviceId)).toEqual([]);
    // Tout le monde sait qu'un ping a eu lieu (sans les positions).
    expect(runners[0]!.lastState!.lastPingAt).not.toBeNull();
    expect(runners[0]!.lastState!.nextPingAt).toBe(runners[0]!.lastState!.lastPingAt! + 5 * MIN);

    // Fin de la manche (45 min).
    server.clock.advance(45 * MIN);
    server.tick();
    await waitFor(() => all.every((c) => c.lastState?.phase === 'ended'));
    expect(hunters[0]!.lastState!.result?.winner).toBe('runners');
  });

  it('un chasseur qui se reconnecte reçoit le dernier ping', async () => {
    const { hunters, code } = await server.startedGame(1, 2);
    server.clock.advance(3 * MIN);
    server.tick();
    await waitFor(() => hunters[0]!.lastState?.phase === 'hunt');
    const again = await server.connect('H0', hunters[0]!.deviceId);
    const got: PingSnapshot[] = [];
    again.on('ping:snapshot', (p) => got.push(p));
    unwrap(await again.call('game:resume', { code }));
    await waitFor(() => got.length === 1);
  });

  it('avance de 0 min : la chasse démarre dès le lancement', async () => {
    const host = await server.connect('H');
    const { code } = unwrap(
      await host.call('game:create', { group: { name: 'Potes' }, settings: { ...settingsWithZone, headStartMin: 0 }, team: 'hunter' }),
    );
    for (const n of ['A', 'B']) {
      const c = await server.connect(n);
      unwrap(await c.call('game:join', { code, team: 'runner' }));
      unwrap(await c.call('lobby:setReady', { ready: true }));
    }
    unwrap(await host.call('game:start', {}));
    await waitFor(() => host.lastState?.phase === 'hunt');
  });
});
