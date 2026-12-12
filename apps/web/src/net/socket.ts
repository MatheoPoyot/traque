import { io, type Socket } from 'socket.io-client';
import type {
  Ack,
  ClientAckData,
  ClientEventName,
  ClientPayload,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@traque/shared';
import { getCurrentGame, getDeviceId, setCurrentGame } from '../lib/device';
import { toast } from '../components/toast';
import { alertFor } from '../lib/alerts';
import { rememberGroup } from '../lib/groups';
import { resendPushSubscription } from '../lib/push';
import { t } from '../i18n';
import { useGameStore } from '../store/gameStore';

type TraqueSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Réponse locale quand le serveur ne répond pas à temps. */
export type CallResult<T> = Ack<T> | { ok: false; error: 'timeout' };

// Une seule connexion pour toute l'application.
// Socket.IO se reconnecte tout seul après une coupure réseau.
export const socket: TraqueSocket = io({
  path: '/socket.io',
  autoConnect: false,
  reconnectionDelay: 500,
  reconnectionDelayMax: 4000,
});

/** Envoie un message au serveur et attend sa réponse (accusé de réception). */
export function call<E extends ClientEventName>(
  event: E,
  payload: ClientPayload<E>,
  timeoutMs = 8000,
): Promise<CallResult<ClientAckData[E]>> {
  return new Promise((resolve) => {
    // `timeout()` de Socket.IO renvoie une erreur si pas de réponse à temps.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (socket.timeout(timeoutMs) as any).emit(event, payload, (err: Error | null, res: Ack<ClientAckData[E]>) => {
      resolve(err ? { ok: false, error: 'timeout' } : res);
    });
  });
}

/**
 * Se présente au serveur, puis revient automatiquement dans la partie en cours
 * (après une coupure réseau ou un rechargement de la page).
 */
async function hello(): Promise<void> {
  const { profile, setSessionReady, setGame } = useGameStore.getState();
  if (!profile) return; // pas encore de profil : on attendra qu'il soit créé
  const res = await call('session:hello', { deviceId: getDeviceId(), profile });
  if (!res.ok) return;
  setSessionReady(true);
  // Le serveur garde les abonnements aux notifications en mémoire : on le lui redonne.
  void resendPushSubscription();

  const code = getCurrentGame();
  if (code) {
    const resumed = await call('game:resume', { code });
    if (resumed.ok) setGame(resumed.data);
    else if (resumed.error === 'game_not_found') {
      // La partie n'existe plus (ou on n'y est plus) : on oublie ce code.
      setCurrentGame(null);
      setGame(null);
    }
  }
}

let started = false;

/** À appeler une seule fois au démarrage de l'application. */
export function startConnection(): void {
  if (started) return;
  started = true;
  const store = useGameStore.getState();

  socket.on('connect', () => {
    store.setConnection('online');
    void hello();
  });
  socket.on('disconnect', () => {
    useGameStore.getState().setConnection('offline');
    useGameStore.getState().setSessionReady(false);
  });
  socket.io.on('reconnect_attempt', () => useGameStore.getState().setConnection('connecting'));
  socket.on('game:state', (state) => {
    useGameStore.getState().setGame(state);
    setCurrentGame(state.code);
    // On retient le groupe d'amis à la fin de la manche (pour retrouver son classement).
    if (state.group && state.phase === 'ended') rememberGroup(state.group);
  });
  socket.on('pos:live', ({ full, positions }) => {
    useGameStore.getState().applyPositions(full, positions);
  });
  // Messages ponctuels : « Rémi a été attrapé par Hugo »…
  socket.on('game:event', (event) => {
    const players = useGameStore.getState().game?.players ?? [];
    const name = (id: string) => players.find((p) => p.id === id)?.name ?? '?';
    if (event.kind === 'caught') {
      toast(
        event.by === 'zone'
          ? t('catch.caughtByZone', { runner: name(event.runnerId) })
          : t('catch.caughtBy', { runner: name(event.runnerId), hunter: name(event.by) }),
      );
    } else {
      toast(t('catch.contested', { runner: name(event.runnerId), hunter: name(event.hunterId) }));
    }
  });
  // Radio d'équipe.
  socket.on('chat:history', (list) => useGameStore.getState().setChatHistory(list));
  socket.on('chat:message', (message) => {
    const { game, chatOpen, addChatMessage } = useGameStore.getState();
    const mine = message.fromId === game?.youId;
    addChatMessage(message, mine);
    if (!mine && !chatOpen) alertFor('radio', game?.players.find((p) => p.id === game.youId)?.team);
  });
  socket.on('ping:snapshot', (ping) => useGameStore.getState().setLastPing(ping));
  socket.on('game:closed', () => {
    setCurrentGame(null);
    useGameStore.getState().setGame(null);
  });

  // Quand le profil change (création ou modification), on se représente au serveur.
  useGameStore.subscribe((state, prev) => {
    if (state.profile !== prev.profile && socket.connected) void hello();
  });

  socket.connect();
}
