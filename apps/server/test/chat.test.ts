import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChatMessage } from '@traque/shared';
import { startTestServer, unwrap, waitFor, type TestClient } from './helpers';

/** Garde les messages radio reçus par un client. */
function listen(c: TestClient) {
  const box = { messages: [] as ChatMessage[], history: null as ChatMessage[] | null };
  c.on('chat:message', (m) => box.messages.push(m));
  c.on('chat:history', (h) => (box.history = h));
  return box;
}

describe('radio d\'équipe', () => {
  let server: Awaited<ReturnType<typeof startTestServer>>;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(async () => {
    await server.close();
  });

  it('un message ne part qu\'à son équipe (jamais aux adversaires)', async () => {
    const { hunters, runners } = await server.startedGame(2, 2);
    const [h0, h1] = hunters as [TestClient, TestClient];
    const [r0, r1] = runners as [TestClient, TestClient];
    const boxes = new Map([h0, h1, r0, r1].map((c) => [c, listen(c)]));

    unwrap(await h0.call('chat:send', { quick: 'see_him' }));
    unwrap(await r0.call('chat:send', { text: 'Je suis derrière le kiosque' }));
    await waitFor(() => boxes.get(h1)!.messages.length === 1 && boxes.get(r1)!.messages.length === 1);
    await new Promise((r) => setTimeout(r, 50));

    expect(boxes.get(h0)!.messages.map((m) => m.quick)).toEqual(['see_him']);
    expect(boxes.get(h1)!.messages.map((m) => m.quick)).toEqual(['see_him']);
    expect(boxes.get(r1)!.messages.map((m) => m.text)).toEqual(['Je suis derrière le kiosque']);
    // Les chasseurs ne reçoivent RIEN des fuyards, et inversement.
    expect(boxes.get(h1)!.messages.some((m) => m.channel === 'runner')).toBe(false);
    expect(boxes.get(r1)!.messages.some((m) => m.channel === 'hunter')).toBe(false);
  });

  it('refuse les messages invalides et limite à 1 message par seconde', async () => {
    const { hunters } = await server.startedGame(1, 2);
    const h0 = hunters[0]!;
    expect(await h0.call('chat:send', { text: '' } as never)).toEqual({ ok: false, error: 'invalid_payload' });
    expect(await h0.call('chat:send', { text: 'x'.repeat(201) })).toEqual({ ok: false, error: 'invalid_payload' });
    expect(await h0.call('chat:send', { quick: 'nimporte' } as never)).toEqual({ ok: false, error: 'invalid_payload' });
    // « Je suis caché » est un message de fuyard : refusé pour un chasseur.
    expect(await h0.call('chat:send', { quick: 'hidden' })).toEqual({ ok: false, error: 'not_allowed' });
    unwrap(await h0.call('chat:send', { text: 'un' }));
    expect(await h0.call('chat:send', { text: 'deux' })).toEqual({ ok: false, error: 'rate_limited' });
    server.clock.advance(1000);
    unwrap(await h0.call('chat:send', { text: 'trois' }));
  });

  it('à la reconnexion on récupère l\'historique de son équipe uniquement', async () => {
    const { code, hunters, runners } = await server.startedGame(1, 2);
    unwrap(await hunters[0]!.call('chat:send', { text: 'secret chasseurs' }));
    unwrap(await runners[0]!.call('chat:send', { text: 'secret fuyards' }));

    const again = await server.connect('R0', runners[0]!.deviceId);
    const box = listen(again);
    unwrap(await again.call('game:resume', { code }));
    await waitFor(() => box.history !== null);
    expect(box.history!.map((m) => m.text)).toEqual(['secret fuyards']);
  });

  it('un fuyard attrapé passe sur le canal des spectateurs', async () => {
    const { hunters, runners } = await server.startedGame(1, 2);
    server.clock.advance(3 * 60_000);
    server.tick();
    const [r0, r1] = runners as [TestClient, TestClient];
    const box0 = listen(r0);
    const box1 = listen(r1);
    const { catchId } = unwrap(await hunters[0]!.call('catch:claim', { targetId: r0.lastState!.youId }));
    unwrap(await r0.call('catch:respond', { catchId, accept: true }));
    await waitFor(() => box0.history !== null);
    expect(box0.history).toEqual([]); // canal spectateurs : vide pour l'instant

    server.clock.advance(2000);
    unwrap(await r0.call('chat:send', { text: 'je suis éliminé' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(box0.messages.map((m) => m.channel)).toEqual(['spectator']);
    expect(box1.messages).toEqual([]); // le fuyard encore en jeu ne reçoit rien
  });
});
