import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import {
  DEFAULT_SETTINGS,
  type Ack,
  type ClientAckData,
  type ClientEventName,
  type ClientPayload,
  type ClientToServerEvents,
  type GameStateView,
  type PositionView,
  type ServerToClientEvents,
} from '@traque/shared';
import { buildApp, type AppOptions } from '../src/app';

export type TestClient = Socket<ServerToClientEvents, ClientToServerEvents> & {
  /** Envoie un événement et attend la réponse du serveur. */
  call<E extends ClientEventName>(event: E, payload: ClientPayload<E>): Promise<Ack<ClientAckData[E]>>;
  /** Dernier état de partie reçu. */
  lastState?: GameStateView;
  /** Toutes les positions reçues (pour vérifier ce que le serveur envoie). */
  received: PositionView[];
  /** Positions actuellement connues (id → position). */
  known: Map<string, PositionView>;
  deviceId: string;
};

/** Démarre un serveur sur un port libre et fournit une fonction pour créer des clients. */
export async function startTestServer(extra: Pick<AppOptions, 'push' | 'store' | 'random'> = {}) {
  // Fausse horloge : `clock.advance(5000)` fait « passer » 5 secondes instantanément.
  const clock = {
    t: Date.now(),
    advance(ms: number) {
      this.t += ms;
    },
  };
  const built = await buildApp({ now: () => clock.t, autoTick: false, ...extra });
  await built.app.listen({ port: 0, host: '127.0.0.1' });
  const port = (built.app.server.address() as AddressInfo).port;
  const clients: TestClient[] = [];

  async function connect(name: string, deviceId: string = randomUUID()): Promise<TestClient> {
    const socket = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], forceNew: true }) as TestClient;
    socket.deviceId = deviceId;
    socket.call = (event, payload) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      new Promise((resolve) => (socket as any).emit(event, payload, resolve));
    socket.on('game:state', (s) => (socket.lastState = s));
    socket.received = [];
    socket.known = new Map();
    socket.on('pos:live', ({ full, positions }) => {
      if (full) socket.known.clear();
      for (const p of positions) {
        socket.received.push(p);
        socket.known.set(p.id, p);
      }
    });
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    const hello = await socket.call('session:hello', {
      deviceId,
      profile: { name, color: '#FF2D2D', avatar: '🦊' },
    });
    if (!hello.ok) throw new Error(`hello refusé : ${hello.error}`);
    clients.push(socket);
    return socket;
  }

  async function close() {
    for (const c of clients) c.disconnect();
    await built.app.close();
  }

    /**
   * Prépare une partie lancée avec des chasseurs et des fuyards.
   * Renvoie les clients rangés par équipe (l'hôte est le premier chasseur).
   */
  async function startedGame(nHunters: number, nRunners: number) {
    const host = await connect('H0');
    const { code } = unwrap(await host.call('game:create', { group: { name: 'Potes' }, settings: settingsWithZone, team: 'hunter' }));
    const hunters = [host];
    const runners: TestClient[] = [];
    for (let i = 1; i < nHunters; i++) hunters.push(await connect(`H${i}`));
    for (let i = 0; i < nRunners; i++) runners.push(await connect(`R${i}`));
    for (const c of hunters.slice(1)) unwrap(await c.call('game:join', { code, team: 'hunter' }));
    for (const c of runners) unwrap(await c.call('game:join', { code, team: 'runner' }));
    for (const c of [...hunters.slice(1), ...runners]) unwrap(await c.call('lobby:setReady', { ready: true }));
    unwrap(await host.call('game:start', {}));
    const all = [...hunters, ...runners];
    await waitFor(() => all.every((c) => c.lastState?.phase === 'headstart'));
    return { code, hunters, runners, all, room: built.games.get(code)! };
  }

  return { ...built, port, clock, connect, close, startedGame };
}

export const settingsWithZone = {
  ...DEFAULT_SETTINGS,
  zone: { ...DEFAULT_SETTINGS.zone, center: { lat: 48.8566, lng: 2.3522 } },
};

/** Attend que la condition soit vraie (les messages réseau sont asynchrones). */
export async function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor : délai dépassé');
    await new Promise((r) => setTimeout(r, 10));
  }
}

export function unwrap<T>(ack: Ack<T>): T {
  if (!ack.ok) throw new Error(`Erreur serveur : ${ack.error}`);
  return ack.data;
}
