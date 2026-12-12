import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PushService, type PushSender } from '../src/push/PushService';
import type { PushPayload } from '../src/push/messages';
import { startTestServer, unwrap, waitFor, type TestClient } from './helpers';

const fakeSub = (n: string) => ({ endpoint: `https://push.example.com/${n}`, keys: { p256dh: 'p', auth: 'a' } });

describe('notifications Web Push', () => {
  let sent: { endpoint: string; payload: PushPayload }[];
  let failWith: number | null;
  let push: PushService;
  let server: Awaited<ReturnType<typeof startTestServer>>;

  beforeEach(async () => {
    sent = [];
    failWith = null;
    const sender: PushSender = async (sub, body) => {
      if (failWith) throw Object.assign(new Error('échec'), { statusCode: failWith });
      sent.push({ endpoint: sub.endpoint, payload: JSON.parse(body) as PushPayload });
    };
    push = new PushService({ publicKey: 'PUB', privateKey: 'PRIV', subject: 'mailto:test@example.com' }, sender);
    server = await startTestServer({ push });
  });
  afterEach(async () => {
    await server.close();
  });

  const subscribeAll = async (clients: TestClient[]) => {
    for (const [i, c] of clients.entries()) unwrap(await c.call('push:subscribe', fakeSub(String(i))));
  };

  it('donne la clé publique au navigateur', async () => {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/push/key`);
    expect(await res.json()).toEqual({ publicKey: 'PUB' });
  });

  it('refuse un abonnement mal formé', async () => {
    const c = await server.connect('A');
    expect(await c.call('push:subscribe', { endpoint: 'pas une url', keys: { p256dh: 'p', auth: 'a' } })).toEqual({
      ok: false,
      error: 'invalid_payload',
    });
  });

  it('seuls les joueurs dont l\'appli est en arrière-plan sont notifiés', async () => {
    const { hunters, runners } = await server.startedGame(1, 2);
    await subscribeAll([hunters[0]!, runners[0]!, runners[1]!]);
    // R0 met l'appli en arrière-plan ; les autres l'ont à l'écran.
    unwrap(await runners[0]!.call('loc:background', { background: true }));

    server.clock.advance(3 * 60_000); // fin de l'avance → la chasse commence
    server.tick();
    await waitFor(() => sent.length > 0);
    expect(sent.map((s) => s.endpoint)).toEqual(['https://push.example.com/1']);
    expect(sent[0]!.payload.body).toContain('chasseurs sont lâchés');
    expect(sent[0]!.payload.url).toMatch(/^\/partie\/[A-Z0-9]{6}$/);
  });

  it('le fuyard visé par une prise est notifié même déconnecté, sans aucune position', async () => {
    const { hunters, runners } = await server.startedGame(1, 2);
    await subscribeAll([hunters[0]!, runners[0]!]);
    server.clock.advance(3 * 60_000);
    server.tick();
    const targetId = runners[0]!.lastState!.youId;
    runners[0]!.disconnect();
    await waitFor(() => hunters[0]!.lastState!.players.find((p) => p.id === targetId)?.connected === false);
    sent = [];

    unwrap(await hunters[0]!.call('catch:claim', { targetId }));
    await waitFor(() => sent.length > 0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.payload.tag).toBe('catch');
    expect(sent[0]!.payload.body).toContain('H0');
    expect(JSON.stringify(sent[0]!.payload)).not.toMatch(/lat|lng|48\.85/);
  });

  it('un abonnement expiré (410) est oublié', async () => {
    const c = await server.connect('A');
    unwrap(await c.call('push:subscribe', fakeSub('x')));
    expect(push.has(c.deviceId)).toBe(true);
    failWith = 410;
    push.send([c.deviceId], { title: 't', body: 'b', tag: 't', url: '/' });
    await waitFor(() => !push.has(c.deviceId));
  });
});
