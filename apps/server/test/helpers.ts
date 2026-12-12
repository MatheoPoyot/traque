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
  type ServerToClientEvents,
} from '@traque/shared';
import { buildApp } from '../src/app';

export type TestClient = Socket<ServerToClientEvents, ClientToServerEvents> & {
  /** Envoie un événement et attend la réponse du serveur. */
  call<E extends ClientEventName>(event: E, payload: ClientPayload<E>): Promise<Ack<ClientAckData[E]>>;
  /** Dernier état de partie reçu. */
  lastState?: GameStateView;
  deviceId: string;
};

/** Démarre un serveur sur un port libre et fournit une fonction pour créer des clients. */
export async function startTestServer() {
  const built = await buildApp();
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

  return { ...built, port, connect, close };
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
