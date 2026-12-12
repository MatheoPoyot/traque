import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GameEvent, GameSettings } from '@traque/shared';
import { GameRoom } from '../src/game/GameRoom';
import { settingsWithZone, startTestServer, unwrap, waitFor } from './helpers';

const MIN = 60_000;
const T0 = 1_000_000;

function huntRoom(overrides: Partial<GameSettings> = {}) {
  const room = new GameRoom('ABCDEF', { ...settingsWithZone, headStartMin: 0, pingIntervalMin: null, ...overrides }, T0);
  const profile = { name: 'x', color: '#FF2D2D', avatar: '🦊' };
  const h = room.addPlayer('d-h', profile, 'hunter');
  const r1 = room.addPlayer('d-r1', profile, 'runner');
  const r2 = room.addPlayer('d-r2', profile, 'runner');
  room.setReady(r1.id, true);
  room.setReady(r2.id, true);
  room.start(h.id, T0);
  room.tick(T0);
  return { room, h, r1, r2 };
}

describe('prises (logique pure)', () => {
  it('le fuyard confirme : il est attrapé, le chasseur marque', () => {
    const { room, h, r1 } = huntRoom();
    const c = room.claimCatch(h.id, r1.id, T0 + 1000);
    expect(c.expiresAt).toBe(T0 + 1000 + MIN);
    room.respondCatch(r1.id, c.id, true, T0 + 2000);
    expect(r1.status).toBe('spectator');
    expect(room.catches).toEqual([{ runnerId: r1.id, by: h.id, at: T0 + 2000 }]);
    expect(room.pendingCatches.size).toBe(0);
  });

  it('le fuyard conteste : rien ne se passe, et le chasseur doit patienter avant de réessayer', () => {
    const { room, h, r1 } = huntRoom();
    const c = room.claimCatch(h.id, r1.id, T0);
    room.respondCatch(r1.id, c.id, false, T0 + 1000);
    expect(r1.status).toBe('active');
    expect(room.drainFeed()).toEqual([{ kind: 'catch_contested', runnerId: r1.id, hunterId: h.id, at: T0 + 1000 }]);
    expect(() => room.claimCatch(h.id, r1.id, T0 + 5000)).toThrow('catch_cooldown');
    expect(() => room.claimCatch(h.id, r1.id, T0 + 25_000)).not.toThrow();
  });

  it('sans réponse au bout d\'1 min, la prise est validée', () => {
    const { room, h, r1 } = huntRoom();
    room.claimCatch(h.id, r1.id, T0);
    expect(room.tick(T0 + 59_000)).not.toContain('caught');
    expect(room.tick(T0 + 60_000)).toContain('caught');
    expect(r1.status).toBe('spectator');
  });

  it('refuse les annonces impossibles', () => {
    const { room, h, r1, r2 } = huntRoom();
    expect(() => room.claimCatch(r1.id, r2.id, T0)).toThrow('not_allowed'); // un fuyard n'attrape pas
    expect(() => room.claimCatch(h.id, h.id, T0)).toThrow('invalid_target');
    room.claimCatch(h.id, r1.id, T0);
    expect(() => room.claimCatch(h.id, r1.id, T0)).toThrow('catch_pending'); // déjà en attente
    // Seul le fuyard visé peut répondre.
    const [pending] = [...room.pendingCatches.values()];
    expect(() => room.respondCatch(r2.id, pending!.id, true, T0)).toThrow('invalid_target');
  });

  it('pas de prise pendant l\'avance des fuyards', () => {
    const room = new GameRoom('ABCDEF', settingsWithZone, T0);
    const profile = { name: 'x', color: '#FF2D2D', avatar: '🦊' };
    const h = room.addPlayer('a', profile, 'hunter');
    const r = room.addPlayer('b', profile, 'runner');
    room.setReady(room.addPlayer('c', profile, 'runner').id, true);
    room.setReady(r.id, true);
    room.start(h.id, T0);
    expect(() => room.claimCatch(h.id, r.id, T0)).toThrow('not_playing');
  });

  it('dernier fuyard attrapé : victoire des chasseurs avec les points', () => {
    const { room, h, r1, r2 } = huntRoom();
    room.respondCatch(r1.id, room.claimCatch(h.id, r1.id, T0 + 4 * MIN).id, true, T0 + 4 * MIN);
    room.respondCatch(r2.id, room.claimCatch(h.id, r2.id, T0 + 7 * MIN).id, true, T0 + 7 * MIN);
    expect(room.tick(T0 + 7 * MIN)).toContain('ended');
    const scores = Object.fromEntries(room.result!.scores.map((s) => [s.playerId, s.total]));
    expect(scores[h.id]).toBe(3 + 3 + 10);
    expect(scores[r1.id]).toBe(1); // 4 min libre → 1 point
    expect(scores[r2.id]).toBe(2); // 7 min libre → 2 points
  });

  it('« Rejouer » : retour au lobby, mêmes réglages, équipes de départ, joueurs partis retirés', () => {
    const { room, h, r1, r2 } = huntRoom({ caughtMode: 'hunter' });
    room.respondCatch(r1.id, room.claimCatch(h.id, r1.id, T0).id, true, T0);
    expect(r1.team).toBe('hunter');
    room.tick(T0 + 45 * MIN);
    expect(room.phase).toBe('ended');
    room.markLeft(r2.id);
    expect(() => room.rematch(r1.id)).toThrow('not_host');
    room.rematch(h.id);
    expect(room.phase).toBe('lobby');
    expect(room.players.has(r2.id)).toBe(false);
    expect(r1.team).toBe('runner');
    expect(r1.status).toBe('active');
    expect(r1.ready).toBe(false);
    expect(room.catches).toEqual([]);
    expect(room.settings.caughtMode).toBe('hunter');
  });
});

describe('prises (via le réseau)', () => {
  let server: Awaited<ReturnType<typeof startTestServer>>;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(async () => {
    await server.close();
  });

  async function hunting() {
    const g = await server.startedGame(2, 2);
    server.clock.advance(3 * MIN);
    server.tick();
    await waitFor(() => g.all.every((c) => c.lastState?.phase === 'hunt'));
    return g;
  }

  it('annonce → le fuyard voit la demande (pas son coéquipier) → confirmation → tout le monde est prévenu', async () => {
    const { hunters, runners, all } = await hunting();
    const [h0, h1] = hunters;
    const [r0, r1] = runners;
    const events = new Map<string, GameEvent[]>();
    for (const c of all) {
      events.set(c.deviceId, []);
      c.on('game:event', (e) => events.get(c.deviceId)!.push(e));
    }
    const r0Id = r0!.lastState!.youId;
    const { catchId } = unwrap(await h0!.call('catch:claim', { targetId: r0Id }));

    await waitFor(() => r0!.lastState!.pendingCatches.length === 1);
    expect(h1!.lastState!.pendingCatches).toHaveLength(1); // l'autre chasseur suit la prise
    expect(r1!.lastState!.pendingCatches).toHaveLength(0); // le coéquipier ne voit rien

    unwrap(await r0!.call('catch:respond', { catchId, accept: true }));
    await waitFor(() => all.every((c) => events.get(c.deviceId)!.some((e) => e.kind === 'caught')));
    expect(r0!.lastState!.players.find((p) => p.id === r0Id)?.status).toBe('spectator');
  });

  it('contestation : seuls les chasseurs et le fuyard visé sont prévenus', async () => {
    const { hunters, runners } = await hunting();
    const got = { h: [] as GameEvent[], r1: [] as GameEvent[] };
    hunters[1]!.on('game:event', (e) => got.h.push(e));
    runners[1]!.on('game:event', (e) => got.r1.push(e));
    const { catchId } = unwrap(await hunters[0]!.call('catch:claim', { targetId: runners[0]!.lastState!.youId }));
    unwrap(await runners[0]!.call('catch:respond', { catchId, accept: false }));
    await waitFor(() => got.h.length === 1);
    expect(got.h[0]!.kind).toBe('catch_contested');
    expect(got.r1).toEqual([]);
  });

  it('tous attrapés → fin de manche avec les scores → l\'hôte relance', async () => {
    const { hunters, runners, all } = await hunting();
    for (const r of runners) {
      const { catchId } = unwrap(await hunters[0]!.call('catch:claim', { targetId: r.lastState!.youId }));
      unwrap(await r.call('catch:respond', { catchId, accept: true }));
    }
    await waitFor(() => all.every((c) => c.lastState?.phase === 'ended'));
    const result = hunters[1]!.lastState!.result!;
    expect(result.winner).toBe('hunters');
    expect(result.reason).toBe('all_caught');
    expect(result.scores[0]).toMatchObject({ playerId: hunters[0]!.lastState!.youId, total: 16 });

    unwrap(await hunters[0]!.call('game:rematch', {}));
    await waitFor(() => all.every((c) => c.lastState?.phase === 'lobby'));
    expect(runners[0]!.lastState!.players).toHaveLength(4);
  });
});
