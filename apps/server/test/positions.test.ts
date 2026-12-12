import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startTestServer, unwrap, waitFor, type TestClient } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeEach(async () => {
  server = await startTestServer();
});
afterEach(async () => {
  await server.close();
});

const PARIS = { lat: 48.8566, lng: 2.3522, accuracy: 8 };
const near = (i: number) => ({ ...PARIS, lat: PARIS.lat + i * 0.0002 });
/** Laisse le temps aux messages réseau d'arriver. */
const settle = () => new Promise((r) => setTimeout(r, 80));

describe('partage des positions (filtrage côté serveur)', () => {
  it('chacun reçoit seulement les positions qu\'il a le droit de voir', async () => {
    const { hunters, runners, all } = await server.startedGame(2, 2);
    const [h0, h1] = hunters;
    const [r0, r1] = runners;
    for (const [i, c] of all.entries()) unwrap(await c.call('loc:update', near(i)));
    await settle();

    const id = (c: TestClient | undefined) => c!.lastState!.youId;
    // Chasseurs : voient les chasseurs, aucun fuyard.
    expect([...h0!.known.keys()].sort()).toEqual([id(h0!), id(h1!)].sort());
    // Fuyards : voient les fuyards, aucun chasseur.
    expect([...r0!.known.keys()].sort()).toEqual([id(r0!), id(r1!)].sort());

    // Vérification stricte : AUCUN message reçu par un fuyard ne contient un chasseur, et inversement.
    const hunterIds = new Set(hunters.map(id));
    const runnerIds = new Set(runners.map(id));
    for (const r of runners) expect(r.received.some((p) => hunterIds.has(p.id))).toBe(false);
    for (const h of hunters) expect(h.received.some((p) => runnerIds.has(p.id))).toBe(false);
  });

  it('un fuyard exposé devient visible en direct par les chasseurs', async () => {
    const { hunters, runners, room } = await server.startedGame(1, 2);
    const runnerId = runners[0]!.lastState!.youId;
    room.players.get(runnerId)!.exposed = true; // (la règle hors zone arrive à l'étape 4)
    unwrap(await runners[0]!.call('loc:update', near(1)));
    await waitFor(() => hunters[0]!.known.has(runnerId));
    expect(hunters[0]!.known.get(runnerId)!.exposed).toBe(true);
  });

  it('refuse les positions trop fréquentes, imprécises ou téléportées', async () => {
    const { runners } = await server.startedGame(1, 2);
    const r = runners[0]!;
    unwrap(await r.call('loc:update', near(0)));
    expect(await r.call('loc:update', near(0))).toEqual({ ok: false, error: 'rate_limited' });
    server.clock.advance(3000);
    expect(await r.call('loc:update', { ...near(0), accuracy: 500 })).toEqual({ ok: false, error: 'position_rejected' });
    server.clock.advance(3000);
    expect(await r.call('loc:update', { ...PARIS, lat: PARIS.lat + 0.05 })).toEqual({ ok: false, error: 'position_rejected' });
    server.clock.advance(3000);
    unwrap(await r.call('loc:update', near(1)));
  });

  it('refuse les positions en dehors d\'une manche', async () => {
    const host = await server.connect('Hôte');
    const { DEFAULT_SETTINGS } = await import('@traque/shared');
    unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings: DEFAULT_SETTINGS, team: 'hunter' }));
    expect(await host.call('loc:update', PARIS)).toEqual({ ok: false, error: 'not_playing' });
  });

  it('« signal perdu » : visible par les coéquipiers seulement', async () => {
    const { hunters, runners } = await server.startedGame(1, 2);
    const [r0, r1] = runners;
    const r0Id = r0!.lastState!.youId;
    unwrap(await r0!.call('loc:background', { background: true }));
    await waitFor(() => r1!.lastState!.players.find((p) => p.id === r0Id)?.signalLost === true);
    expect(hunters[0]!.lastState!.players.find((p) => p.id === r0Id)?.signalLost).toBeNull();
    // Retour au premier plan + nouvelle position : le signal revient.
    unwrap(await r0!.call('loc:background', { background: false }));
    await waitFor(() => r1!.lastState!.players.find((p) => p.id === r0Id)?.signalLost === false);
  });

  it('à la reconnexion, le joueur reçoit les positions de ses coéquipiers', async () => {
    const { runners } = await server.startedGame(1, 2);
    const [r0, r1] = runners;
    unwrap(await r1!.call('loc:update', near(3)));
    const again = await server.connect('R0', r0!.deviceId);
    unwrap(await again.call('game:resume', { code: r0!.lastState!.code }));
    await waitFor(() => again.known.has(r1!.lastState!.youId));
  });

  it('enregistre le trajet (un point toutes les 10 s) pour le replay', async () => {
    const { runners, room } = await server.startedGame(1, 2);
    const r = runners[0]!;
    for (let i = 0; i < 10; i++) {
      unwrap(await r.call('loc:update', near(i)));
      server.clock.advance(3000);
    }
    // 10 positions, une toutes les 3 s (de 0 à 27 s) → points gardés à 0, 12 et 24 s.
    expect(room.players.get(r.lastState!.youId)!.track.length).toBe(3);
  });
});
