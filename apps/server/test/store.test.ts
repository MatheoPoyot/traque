import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase, type Database } from '../src/db';
import { GameRoom } from '../src/game/GameRoom';
import { Store, playerKey } from '../src/store/Store';
import { settingsWithZone } from './helpers';

const MIN = 60_000;
const DAY = 24 * 3600 * 1000;
const profile = (name: string) => ({ name, color: '#FF2D2D', avatar: '🦊' });

/** Joue une manche complète (sans réseau) : Hugo attrape Rémi puis Rose. */
function playedRoom(group: { id: string; name: string }, t0: number, devices = ['d-hugo', 'd-remi', 'd-rose']) {
  const room = new GameRoom('ABCDEF', { ...settingsWithZone, headStartMin: 0, pingIntervalMin: null }, t0);
  room.group = group;
  const [dh, dr, ds] = devices as [string, string, string];
  const h = room.addPlayer(dh, profile('Hugo'), 'hunter');
  const r1 = room.addPlayer(dr, profile('Rémi'), 'runner');
  const r2 = room.addPlayer(ds, profile('Rose'), 'runner');
  room.setReady(r1.id, true);
  room.setReady(r2.id, true);
  room.start(h.id, t0);
  room.tick(t0);
  room.updateLocation(r1.id, { lat: 48.8566, lng: 2.3522, accuracy: 5 }, t0 + 1000);
  room.respondCatch(r1.id, room.claimCatch(h.id, r1.id, t0 + 3 * MIN).id, true, t0 + 3 * MIN);
  room.respondCatch(r2.id, room.claimCatch(h.id, r2.id, t0 + 6 * MIN).id, true, t0 + 6 * MIN);
  room.tick(t0 + 6 * MIN);
  return room;
}

describe('base de données : classement, replay, ménage', () => {
  let database: Database;
  let store: Store;
  const group = { id: '11111111-1111-4111-8111-111111111111', name: 'Les potes' };
  const now = new Date(2026, 5, 15).getTime(); // 15 juin

  beforeAll(async () => {
    database = await openDatabase(); // PGlite en mémoire
    store = new Store(database.db);
  });
  afterAll(async () => {
    await database.close();
  });

  it('enregistre une manche et calcule le classement du groupe', async () => {
    const room = playedRoom(group, now - 40 * DAY); // le mois dernier
    expect(room.phase).toBe('ended');
    expect(room.result!.resultId).toBeTruthy();
    await store.saveResult(room);
    await store.saveResult(playedRoom(group, now - 2 * DAY)); // ce mois-ci

    const all = await store.leaderboard(group.id, 'all', playerKey('d-hugo'), now);
    expect(all.group).toEqual(group);
    expect(all.rows[0]).toMatchObject({ name: 'Hugo', games: 2, wins: 2, isYou: true });
    expect(all.rows[0]!.points).toBe(2 * 16); // 2 prises (6) + bonus équipe (10), deux fois
    expect(all.rows.map((r) => r.name).sort()).toEqual(['Hugo', 'Rose', 'Rémi']);
    expect(all.rows.filter((r) => r.isYou)).toHaveLength(1);
    expect(all.recent).toHaveLength(2);
    expect(all.recent[0]).toMatchObject({ winner: 'hunters', playerCount: 3, youPlayed: true, replayAvailable: true });

    const month = await store.leaderboard(group.id, 'month', playerKey('d-hugo'), now);
    expect(month.rows[0]).toMatchObject({ name: 'Hugo', games: 1, points: 16 });
  });

  it('ne stocke jamais l\'identifiant de l\'appareil', async () => {
    const res = await database.db.execute('select player_key from scores');
    const keys = JSON.stringify(res);
    expect(keys).not.toContain('d-hugo');
    expect(keys).toContain(playerKey('d-hugo'));
  });

  it('le replay est réservé aux participants', async () => {
    const room = playedRoom(group, now - DAY);
    await store.saveResult(room);
    const id = room.result!.resultId!;
    const replay = await store.replay(id, playerKey('d-remi'));
    expect(replay.players.map((p) => p.name)).toEqual(['Hugo', 'Rémi', 'Rose']);
    expect(replay.players.find((p) => p.name === 'Rémi')!.track.length).toBeGreaterThan(0);
    expect(replay.catches).toHaveLength(2);
    expect(replay.zones[0]!.diameterM).toBe(settingsWithZone.zone.diameterM);
    await expect(store.replay(id, playerKey('un-inconnu'))).rejects.toThrow('not_allowed');
  });

  it('efface les trajets de plus de 7 jours (mais garde le classement)', async () => {
    const before = await store.leaderboard(group.id, 'all', playerKey('d-hugo'), now);
    const removed = await store.purgeOldReplays(Date.now() + 8 * DAY);
    expect(removed).toBeGreaterThanOrEqual(3);
    const after = await store.leaderboard(group.id, 'all', playerKey('d-hugo'), now);
    expect(after.rows).toEqual(before.rows);
    expect(after.recent.every((r) => !r.replayAvailable)).toBe(true);
    await expect(store.replay(after.recent[0]!.resultId, playerKey('d-hugo'))).rejects.toThrow('not_found');
  });

  it('garde les abonnements aux notifications', async () => {
    const sub = { endpoint: 'https://push.example.com/1', keys: { p256dh: 'p', auth: 'a' } };
    await store.savePushSubscription('d-1', sub);
    await store.savePushSubscription('d-1', { ...sub, endpoint: 'https://push.example.com/2' });
    expect(await store.loadPushSubscriptions()).toEqual([
      { deviceId: 'd-1', subscription: { ...sub, endpoint: 'https://push.example.com/2' } },
    ]);
    await store.deletePushSubscription('d-1');
    expect(await store.loadPushSubscriptions()).toEqual([]);
  });
});
