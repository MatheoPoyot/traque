import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { settingsWithZone, startTestServer, unwrap, waitFor } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeEach(async () => {
  server = await startTestServer();
});
afterEach(async () => {
  await server.close();
});

describe('lobby', () => {
  it('crée une partie, d\'autres joueurs la rejoignent par son code', async () => {
    const host = await server.connect('Hôte');
    const created = unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings: settingsWithZone, team: 'hunter' }));
    expect(created.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(created.hostId).toBe(created.youId);

    const alice = await server.connect('Alice');
    const joined = unwrap(await alice.call('game:join', { code: created.code, team: 'runner' }));
    expect(joined.players).toHaveLength(2);

    // L'hôte est prévenu de l'arrivée d'Alice.
    await waitFor(() => host.lastState?.players.length === 2);
    expect(host.lastState?.players.find((p) => p.name === 'Alice')?.team).toBe('runner');
  });

  it('refuse un code inconnu ou mal formé', async () => {
    const c = await server.connect('Bob');
    expect(await c.call('game:join', { code: 'ZZZZZZ', team: 'random' })).toEqual({ ok: false, error: 'game_not_found' });
    // « O » et « 0 » n'existent pas dans les codes : le message est rejeté par le schéma.
    expect(await c.call('game:join', { code: 'ABC0O1', team: 'random' })).toEqual({ ok: false, error: 'invalid_payload' });
  });

  it('refuse les actions sans session', async () => {
    const built = server;
    const { io: ioClient } = await import('socket.io-client');
    const raw = ioClient(`http://127.0.0.1:${built.port}`, { transports: ['websocket'], forceNew: true });
    const res = await new Promise((r) => raw.emit('game:create', { group: { name: 'Potes' }, settings: settingsWithZone, team: 'hunter' }, r));
    expect(res).toEqual({ ok: false, error: 'no_session' });
    raw.disconnect();
  });

  it('« Aléatoire » équilibre les équipes', async () => {
    const host = await server.connect('Hôte');
    const { code } = unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings: settingsWithZone, team: 'hunter' }));
    for (let i = 0; i < 5; i++) {
      const c = await server.connect(`J${i}`);
      unwrap(await c.call('game:join', { code, team: 'random' }));
    }
    await waitFor(() => host.lastState?.players.length === 6);
    const hunters = host.lastState!.players.filter((p) => p.team === 'hunter').length;
    expect(hunters).toBe(2); // 6 joueurs → 2 chasseurs
    expect(host.lastState!.teamProblems).toEqual([]);
  });

  it('seul l\'hôte peut déplacer un joueur, régler la partie et la lancer', async () => {
    const host = await server.connect('Hôte');
    const { code } = unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings: settingsWithZone, team: 'hunter' }));
    const a = await server.connect('A');
    const b = await server.connect('B');
    const aState = unwrap(await a.call('game:join', { code, team: 'runner' }));
    unwrap(await b.call('game:join', { code, team: 'runner' }));

    expect(await a.call('game:start', {})).toEqual({ ok: false, error: 'not_host' });
    expect(await a.call('lobby:movePlayer', { playerId: aState.youId, team: 'hunter' })).toEqual({ ok: false, error: 'not_host' });
    expect(await a.call('lobby:updateSettings', { settings: settingsWithZone })).toEqual({ ok: false, error: 'not_host' });

    // Personne n'est prêt → impossible de lancer.
    expect(await host.call('game:start', {})).toEqual({ ok: false, error: 'players_not_ready' });
    unwrap(await a.call('lobby:setReady', { ready: true }));
    unwrap(await b.call('lobby:setReady', { ready: true }));
    unwrap(await host.call('game:start', {}));
    await waitFor(() => a.lastState?.phase === 'headstart');
    expect(a.lastState!.phaseEndsAt! - a.lastState!.phaseStartedAt!).toBe(3 * 60_000);

    // Partie lancée : plus personne ne peut rejoindre.
    const late = await server.connect('Retard');
    expect(await late.call('game:join', { code, team: 'random' })).toEqual({ ok: false, error: 'game_already_started' });
  });

  it('refuse de lancer avec des équipes invalides ou sans zone', async () => {
    const host = await server.connect('Hôte');
    const { code } = unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings: settingsWithZone, team: 'hunter' }));
    const a = await server.connect('A');
    const b = await server.connect('B');
    unwrap(await a.call('game:join', { code, team: 'hunter' }));
    unwrap(await b.call('game:join', { code, team: 'runner' }));
    unwrap(await a.call('lobby:setReady', { ready: true }));
    unwrap(await b.call('lobby:setReady', { ready: true }));
    // 2 chasseurs pour 1 fuyard : interdit.
    expect(await host.call('game:start', {})).toEqual({ ok: false, error: 'teams_invalid' });

    // L'hôte déplace A chez les fuyards… ce qui annule son « Prêt ».
    const aId = host.lastState!.players.find((p) => p.name === 'A')!.id;
    unwrap(await host.call('lobby:movePlayer', { playerId: aId, team: 'runner' }));
    expect(await host.call('game:start', {})).toEqual({ ok: false, error: 'players_not_ready' });
    unwrap(await a.call('lobby:setReady', { ready: true }));

    // Zone activée mais pas placée sur la carte.
    const noZone = { ...settingsWithZone, zone: { ...settingsWithZone.zone, center: null } };
    unwrap(await host.call('lobby:updateSettings', { settings: noZone }));
    expect(await host.call('game:start', {})).toEqual({ ok: false, error: 'zone_missing' });
  });

  it('reconnexion : le joueur retrouve sa place avec le même appareil', async () => {
    const host = await server.connect('Hôte');
    const { code } = unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings: settingsWithZone, team: 'hunter' }));
    const a = await server.connect('A');
    const first = unwrap(await a.call('game:join', { code, team: 'runner' }));

    a.disconnect();
    await waitFor(() => host.lastState?.players.find((p) => p.id === first.youId)?.connected === false);

    const again = await server.connect('A', a.deviceId);
    const resumed = unwrap(await again.call('game:resume', { code }));
    expect(resumed.youId).toBe(first.youId);
    await waitFor(() => host.lastState?.players.find((p) => p.id === first.youId)?.connected === true);

    // Un autre appareil ne peut pas « reprendre » la place de quelqu'un.
    const intruder = await server.connect('Intrus');
    expect(await intruder.call('game:resume', { code })).toEqual({ ok: false, error: 'game_not_found' });
  });

  it('si l\'hôte quitte le lobby, un autre joueur devient hôte', async () => {
    const host = await server.connect('Hôte');
    const { code } = unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings: settingsWithZone, team: 'hunter' }));
    const a = await server.connect('A');
    const aState = unwrap(await a.call('game:join', { code, team: 'runner' }));
    unwrap(await host.call('game:leave', {}));
    await waitFor(() => a.lastState?.hostId === aState.youId);
    expect(a.lastState!.players).toHaveLength(1);
    // Le dernier joueur part : la partie est supprimée.
    unwrap(await a.call('game:leave', {}));
    expect(server.games.get(code)).toBeUndefined();
  });

  it('n\'envoie jamais l\'identifiant d\'appareil aux autres joueurs', async () => {
    const host = await server.connect('Hôte');
    const { code } = unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings: settingsWithZone, team: 'hunter' }));
    const a = await server.connect('A');
    unwrap(await a.call('game:join', { code, team: 'runner' }));
    await waitFor(() => host.lastState?.players.length === 2);
    expect(JSON.stringify(host.lastState)).not.toContain(a.deviceId);
  });
});
