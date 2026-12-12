import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { destinationPoint, distanceMeters, type GameSettings } from '@traque/shared';
import { GameRoom } from '../src/game/GameRoom';
import { settingsWithZone, startTestServer, unwrap, waitFor } from './helpers';

const MIN = 60_000;
const T0 = 1_000_000;
const CENTER = settingsWithZone.zone.center!;
const INSIDE = { ...CENTER, accuracy: 5 };
/** 600 m au nord : hors de la zone de 840 m de diamètre (rayon 420 m). */
const OUTSIDE = { ...destinationPoint(CENTER, 600, 0), accuracy: 5 };

function startedRoom(overrides: Partial<GameSettings> = {}, random = () => 0.5) {
  const room = new GameRoom('ABCDEF', { ...settingsWithZone, headStartMin: 0, ...overrides }, T0, 60_000, random);
  const profile = { name: 'x', color: '#FF2D2D', avatar: '🦊' };
  const h = room.addPlayer('d-h', profile, 'hunter');
  const r1 = room.addPlayer('d-r1', profile, 'runner');
  const r2 = room.addPlayer('d-r2', profile, 'runner');
  room.setReady(r1.id, true);
  room.setReady(r2.id, true);
  room.start(h.id, T0);
  room.tick(T0); // début de la chasse
  return { room, h, r1, r2 };
}

describe('hors zone (logique pure)', () => {
  it('visible après 30 s, attrapé après 2 min', () => {
    const { room, r1 } = startedRoom({ pingIntervalMin: null });
    room.updateLocation(r1.id, OUTSIDE, T0);
    expect(room.tick(T0 + 1000)).toContain('status');
    expect(r1.outOfZoneSince).toBe(T0 + 1000);
    expect(r1.exposed).toBe(false);

    expect(room.tick(T0 + 31_000)).toContain('visibility');
    expect(r1.exposed).toBe(true);

    expect(room.tick(T0 + 121_000)).toContain('caught');
    expect(r1.status).toBe('spectator');
    expect(r1.exposed).toBe(false);
    expect(room.catches).toEqual([{ runnerId: r1.id, by: 'zone', at: T0 + 121_000 }]);
  });

  it('revenir dans la zone remet le compteur à zéro', () => {
    const { room, r1 } = startedRoom({ pingIntervalMin: null });
    room.updateLocation(r1.id, OUTSIDE, T0);
    room.tick(T0 + 1000);
    room.tick(T0 + 40_000);
    expect(r1.exposed).toBe(true);
    room.updateLocation(r1.id, INSIDE, T0 + 50_000); // ~600 m en 50 s : vitesse OK
    expect(room.tick(T0 + 50_500)).toEqual(expect.arrayContaining(['status', 'visibility']));
    expect(r1.outOfZoneSince).toBeNull();
    expect(r1.exposed).toBe(false);
  });

  it('les chasseurs hors zone ne sont pas sanctionnés', () => {
    const { room, h } = startedRoom({ pingIntervalMin: null });
    room.updateLocation(h.id, OUTSIDE, T0);
    room.tick(T0 + 5 * MIN);
    expect(h.outOfZoneSince).toBeNull();
    expect(h.status).toBe('active');
  });

  it('mode « rejoint les chasseurs » : le fuyard attrapé change d\'équipe', () => {
    const { room, r1 } = startedRoom({ pingIntervalMin: null, caughtMode: 'hunter' });
    room.updateLocation(r1.id, OUTSIDE, T0);
    room.tick(T0 + 1000);
    room.tick(T0 + 121_000);
    expect(r1.team).toBe('hunter');
    expect(r1.status).toBe('active');
  });

  it('dernier fuyard attrapé par la zone : les chasseurs gagnent', () => {
    const { room, r1, r2 } = startedRoom({ pingIntervalMin: null });
    room.updateLocation(r1.id, OUTSIDE, T0);
    room.updateLocation(r2.id, OUTSIDE, T0);
    room.tick(T0 + 1000);
    expect(room.tick(T0 + 121_000)).toContain('ended');
    expect(room.result?.winner).toBe('hunters');
  });

  it('zone désactivée : aucune règle hors zone', () => {
    const { room, r1 } = startedRoom({ zone: { ...settingsWithZone.zone, enabled: false } });
    room.updateLocation(r1.id, OUTSIDE, T0);
    room.tick(T0 + 5 * MIN);
    expect(room.zone).toBeNull();
    expect(r1.status).toBe('active');
  });
});

describe('rétrécissement de la zone (logique pure)', () => {
  const shrink = { enabled: true, finalDiameterM: 300, intervalMin: 10 };

  it('paliers aux heures prévues jusqu\'à la taille finale, prochaine zone annoncée à l\'avance', () => {
    const { room } = startedRoom({ shrink, durationMin: 45, pingIntervalMin: null });
    // 45 min, un palier toutes les 10 min → 4 paliers : 705, 570, 435, 300 m.
    expect(room.zone!.diameterM).toBe(840);
    expect(room.nextZone!.diameterM).toBe(705);
    expect(room.nextShrinkAt).toBe(T0 + 10 * MIN);

    const sizes: number[] = [];
    for (const m of [10, 20, 30, 40]) {
      expect(room.tick(T0 + m * MIN)).toContain('zone');
      sizes.push(room.zone!.diameterM);
    }
    expect(sizes).toEqual([705, 570, 435, 300]);
    expect(room.nextZone).toBeNull();
    expect(room.nextShrinkAt).toBeNull();
  });

  it('chaque nouvelle zone est entièrement contenue dans la précédente', () => {
    // Aléatoire « extrême » : décalage maximal.
    const { room } = startedRoom({ shrink, durationMin: 45, pingIntervalMin: null }, () => 0.999);
    for (const m of [10, 20, 30, 40]) {
      const before = room.zone!;
      const next = room.nextZone!;
      const gap = distanceMeters(before.center, next.center) + next.diameterM / 2;
      expect(gap).toBeLessThanOrEqual(before.diameterM / 2 + 0.5);
      room.tick(T0 + m * MIN);
    }
  });

  it('un fuyard laissé dehors par le rétrécissement devient hors zone', () => {
    const { room, r1 } = startedRoom({ shrink, durationMin: 45, pingIntervalMin: null });
    // 350 m du centre : dans la zone de départ (rayon 420), hors de la 1re réduction (rayon ~352 max, centre décalé).
    room.updateLocation(r1.id, { ...destinationPoint(CENTER, 410, 180), accuracy: 5 }, T0);
    room.tick(T0 + 1000);
    expect(r1.outOfZoneSince).toBeNull();
    room.tick(T0 + 10 * MIN);
    expect(r1.outOfZoneSince).toBe(T0 + 10 * MIN);
  });
});

describe('hors zone (via le réseau)', () => {
  let server: Awaited<ReturnType<typeof startTestServer>>;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(async () => {
    await server.close();
  });

  it('le fuyard exposé apparaît chez les chasseurs, puis disparaît quand il revient', async () => {
    const { hunters, runners } = await server.startedGame(1, 2);
    const [h] = hunters;
    const [r0, r1] = runners;
    const r0Id = r0!.lastState!.youId;
    unwrap(await r0!.call('loc:update', OUTSIDE));
    server.tick();
    // Ses coéquipiers voient depuis quand il est sorti ; pas les chasseurs.
    await waitFor(() => r1!.lastState!.players.find((p) => p.id === r0Id)?.outOfZoneSince != null);
    expect(h!.lastState!.players.find((p) => p.id === r0Id)?.outOfZoneSince).toBeNull();
    expect(h!.known.has(r0Id)).toBe(false);

    server.clock.advance(31_000);
    server.tick();
    await waitFor(() => h!.known.get(r0Id)?.exposed === true);

    // Retour dans la zone 30 s plus tard (500 m en 61 s : vitesse réaliste).
    server.clock.advance(30_000);
    unwrap(await r0!.call('loc:update', { ...destinationPoint(CENTER, 100, 0), accuracy: 5 }));
    server.tick();
    await waitFor(() => !h!.known.has(r0Id));
  });

  it('attrapé par la zone : devient spectateur et voit tout le monde', async () => {
    const { hunters, runners } = await server.startedGame(1, 2);
    unwrap(await hunters[0]!.call('loc:update', INSIDE));
    const r0 = runners[0]!;
    unwrap(await r0.call('loc:update', OUTSIDE));
    server.tick();
    server.clock.advance(121_000);
    server.tick();
    await waitFor(() => r0.lastState!.players.find((p) => p.id === r0.lastState!.youId)?.status === 'spectator');
    await waitFor(() => r0.known.has(hunters[0]!.lastState!.youId));
  });

  it('la zone actuelle et la prochaine sont envoyées à tous', async () => {
    const host = await server.connect('H');
    const settings = { ...settingsWithZone, headStartMin: 0, shrink: { enabled: true, finalDiameterM: 300, intervalMin: 10 } };
    const { code } = unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings, team: 'hunter' }));
    for (const n of ['A', 'B']) {
      const c = await server.connect(n);
      unwrap(await c.call('game:join', { code, team: 'runner' }));
      unwrap(await c.call('lobby:setReady', { ready: true }));
    }
    unwrap(await host.call('game:start', {}));
    await waitFor(() => host.lastState?.phase === 'hunt');
    expect(host.lastState!.zone!.diameterM).toBe(840);
    expect(host.lastState!.nextZone!.diameterM).toBe(705);
    expect(host.lastState!.nextShrinkAt).toBe(host.lastState!.phaseStartedAt! + 10 * MIN);
  });
});
