import type { Server, Socket } from 'socket.io';
import {
  clientSchemas,
  type Ack,
  type ClientAckData,
  type ClientEventName,
  type ClientPayload,
  type ClientToServerEvents,
  type Profile,
  type ServerToClientEvents,
} from '@traque/shared';
import { randomUUID } from 'node:crypto';
import { BotBrain, demoBots, demoSettings } from '../game/bots';
import { GameError } from '../game/errors';
import type { GameManager } from '../game/GameManager';
import type { GameRoom, Player } from '../game/GameRoom';
import { receivesPings, toPositionView } from '../game/visibility';
import { pushText } from '../push/messages';
import type { PushService } from '../push/PushService';
import { playerKey, type Store } from '../store/Store';

/** Données gardées sur chaque connexion WebSocket. */
interface SocketData {
  deviceId?: string;
  profile?: Profile;
  /** Partie et joueur auxquels cette connexion est rattachée. */
  gameCode?: string;
  playerId?: string;
}

export type TraqueServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type TraqueSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

/** Nombre maximum de messages par seconde et par connexion (anti-abus). */
const MAX_EVENTS_PER_SECOND = 20;

/**
 * Chaque joueur a sa propre « room » Socket.IO. Cela permet d'envoyer à chacun
 * un message personnalisé (filtré selon ce qu'il a le droit de voir),
 * même s'il a plusieurs onglets ouverts.
 */
export const playerRoom = (code: string, playerId: string) => `p:${code}:${playerId}`;

export interface SocketOptions {
  now?: () => number;
  push?: PushService;
  appName?: string;
  /** Base de données (classement, replays). Absente = rien n'est enregistré. */
  store?: Store;
  /** Hasard (remplaçable dans les tests pour des bots prévisibles). */
  random?: () => number;
}

/** Les bots envoient leur position au même rythme que les humains : toutes les 3 s. */
const BOT_SEND_MS = 3000;

export function registerSocket(io: TraqueServer, games: GameManager, opts: SocketOptions = {}): { tick: () => void } {
  const now = opts.now ?? Date.now;
  const appName = opts.appName ?? 'TRAQUE';
  /** « Cerveau » des bots de chaque partie de démo. */
  const brains = new WeakMap<GameRoom, { brain: BotBrain; lastSentAt: number }>();
  /** Manches déjà enregistrées en base (pour ne jamais enregistrer deux fois). */
  const saved = new Set<string>();

  /** Enregistre une manche terminée (en arrière-plan : une erreur de base ne bloque pas le jeu). */
  const persistResult = (room: GameRoom) => {
    const id = room.result?.resultId;
    if (!opts.store || !id || saved.has(id)) return;
    saved.add(id);
    opts.store.saveResult(room).catch((err) => console.error('[base] enregistrement du résultat impossible', err));
  };

  /**
   * Envoie les notifications Web Push en attente. Seuls les joueurs ABSENTS
   * (appli fermée, écran verrouillé, plus de connexion) les reçoivent :
   * les autres voient déjà l'alerte dans l'appli.
   */
  const flushPush = (room: GameRoom) => {
    const notices = room.drainPush();
    if (!opts.push) return;
    // Au plus UNE notification par joueur et par envoi (ex. début de chasse + premier ping
    // arrivent à la même seconde : on ne garde que la première, plus importante).
    const done = new Set<string>();
    for (const notice of notices) {
      for (const id of notice.to) {
        const p = room.players.get(id);
        if (!p || p.isBot || p.left || done.has(id)) continue;
        done.add(id);
        if (p.connected && !p.signalLost) continue;
        opts.push.send([p.deviceId], pushText(notice, p.team, room.code, appName));
      }
    }
  };

  /** Envoie à un joueur l'historique de SON canal de radio (équipe ou spectateurs). */
  const sendChatHistory = (room: GameRoom, player: Player) => {
    io.to(playerRoom(room.code, player.id)).emit('chat:history', room.chatHistory(room.channelOf(player)));
  };
  /** Envoie à chaque joueur connecté SA vue de la partie, puis les événements ponctuels. */
  const broadcastState = (room: GameRoom) => {
    room.lastActivityAt = now();
    for (const p of room.players.values()) {
      if (p.isBot) continue;
      io.to(playerRoom(room.code, p.id)).emit('game:state', room.viewFor(p.id, now()));
    }
    for (const event of room.drainFeed()) {
      for (const p of room.players.values()) {
        if (p.isBot) continue;
        // Une contestation ne concerne que les chasseurs (et spectateurs) et le fuyard visé.
        const audience =
          event.kind === 'caught' || p.team === 'hunter' || p.status === 'spectator' || p.id === event.runnerId;
        if (audience) io.to(playerRoom(room.code, p.id)).emit('game:event', event);
      }
    }
    flushPush(room);
  };

  /** Envoie à un joueur la liste complète des positions qu'il a le droit de voir (+ le dernier ping). */
  const sendFullPositions = (room: GameRoom, playerId: string) => {
    if (!room.isRunning()) return;
    const target = io.to(playerRoom(room.code, playerId));
    target.emit('pos:live', { full: true, positions: room.visiblePositionsFor(playerId) });
    const player = room.players.get(playerId);
    if (player && room.lastPing && receivesPings(player)) target.emit('ping:snapshot', room.lastPing);
  };

  /** Fait avancer une partie dans le temps et prévient les joueurs de ce qui a changé. */
  const tickRoom = (room: GameRoom) => {
    const events = room.tick(now());
    if (events.length === 0) return;
    if (events.includes('ended')) persistResult(room);
    broadcastState(room);
    // Ces changements modifient QUI voit QUI : chacun reçoit sa liste complète à jour
    // (ex. un fuyard exposé apparaît chez les chasseurs, puis disparaît s'il revient dans la zone).
    if (events.includes('phase') || events.includes('visibility') || events.includes('caught')) {
      for (const p of room.players.values()) if (!p.isBot) sendFullPositions(room, p.id);
      // Un fuyard attrapé change de canal radio (spectateurs, ou chasseurs) : on lui renvoie l'historique.
      if (events.includes('caught')) for (const p of room.players.values()) if (!p.isBot) sendChatHistory(room, p);
    } else if (events.includes('ping') && room.lastPing) {
      // Le ping (positions des fuyards) part UNIQUEMENT vers les chasseurs et spectateurs.
      for (const p of room.players.values()) {
        if (!p.isBot && receivesPings(p)) io.to(playerRoom(room.code, p.id)).emit('ping:snapshot', room.lastPing);
      }
    }
  };

  /**
   * Après une action sur une prise : tout le monde reçoit le nouvel état ; si quelqu'un
   * a été attrapé, la visibilité change (positions complètes) et la partie peut être finie.
   */
  const afterCatch = (room: GameRoom, caught: boolean) => {
    broadcastState(room);
    if (!caught) return;
    for (const p of room.players.values()) {
      if (p.isBot) continue;
      sendFullPositions(room, p.id);
      sendChatHistory(room, p);
    }
    tickRoom(room); // vérifie la victoire (plus aucun fuyard ?)
  };

  /** Fait bouger les bots d'une démo, et envoie leurs positions toutes les 3 s. */
  const stepBots = (room: GameRoom) => {
    const entry = brains.get(room);
    if (!entry || !room.isRunning()) return;
    const t = now();
    const { moved, catchChanged, caught } = entry.brain.step(room, t);
    if (t - entry.lastSentAt >= BOT_SEND_MS) {
      entry.lastSentAt = t;
      for (const bot of moved) sendPositionUpdate(room, bot);
    }
    if (catchChanged) afterCatch(room, caught);
  };

  /** « Tic » global : appelé toutes les secondes pour toutes les parties en cours. */
  const tick = () => {
    for (const room of games.all()) {
      if (!room.isRunning()) continue;
      stepBots(room);
      tickRoom(room);
    }
  };

  /** Lance une partie (et ses bots s'il y en a). */
  const startRoom = (room: GameRoom, byId: string) => {
    room.start(byId, now());
    if (room.demo) {
      const entry = brains.get(room) ?? { brain: new BotBrain(opts.random), lastSentAt: 0 };
      brains.set(room, entry);
      entry.brain.placeBots(room, now());
    }
    broadcastState(room);
    tickRoom(room); // avance de 0 min : la chasse commence immédiatement
    if (room.demo) for (const p of room.players.values()) if (p.isBot) sendPositionUpdate(room, p);
  };

  /** Envoie la nouvelle position de `mover` UNIQUEMENT aux joueurs autorisés à la voir. */
  const sendPositionUpdate = (room: GameRoom, mover: Player) => {
    const view = toPositionView(mover);
    if (!view) return;
    for (const viewer of room.viewersOf(mover.id)) {
      io.to(playerRoom(room.code, viewer.id)).emit('pos:live', { full: false, positions: [view] });
    }
  };

  io.on('connection', (socket: TraqueSocket) => {
    // --- Limitation de débit très simple : fenêtre glissante d'une seconde.
    let windowStart = now();
    let count = 0;
    const allow = () => {
      const t = now();
      if (t - windowStart > 1000) {
        windowStart = t;
        count = 0;
      }
      return ++count <= MAX_EVENTS_PER_SECOND;
    };

    /**
     * Enregistre un gestionnaire d'événement avec :
     *  1. validation du contenu par le schéma Zod partagé ;
     *  2. limitation de débit ;
     *  3. conversion des erreurs en réponse `{ ok: false, error }`.
     */
    const on = <E extends ClientEventName>(
      event: E,
      handler: (payload: ClientPayload<E>) => ClientAckData[E] | Promise<ClientAckData[E]>,
    ) => {
      // Socket.IO a un typage très strict des écouteurs ; on passe par `any` ici
      // car la validation réelle est faite juste en dessous par Zod.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (socket as any).on(event, (raw: unknown, ack: unknown) => {
        const reply = typeof ack === 'function' ? (ack as (r: Ack<ClientAckData[E]>) => void) : () => {};
        if (!allow()) return reply({ ok: false, error: 'rate_limited' });
        const parsed = clientSchemas[event].safeParse(raw);
        if (!parsed.success) return reply({ ok: false, error: 'invalid_payload' });
        const fail = (err: unknown) => {
          if (err instanceof GameError) return reply({ ok: false, error: err.code });
          console.error(`[socket] erreur sur ${event}`, err);
          reply({ ok: false, error: 'internal' });
        };
        try {
          const result = handler(parsed.data as ClientPayload<E>);
          // Certains gestionnaires lisent la base de données : ils renvoient une promesse.
          if (result instanceof Promise) result.then((data) => reply({ ok: true, data }), fail);
          else reply({ ok: true, data: result });
        } catch (err) {
          fail(err);
        }
      });
    };

    // --- Fonctions utilitaires liées à cette connexion -----------------------

    const requireSession = (): { deviceId: string; profile: Profile } => {
      const { deviceId, profile } = socket.data;
      if (!deviceId || !profile) throw new GameError('no_session');
      return { deviceId, profile };
    };

    /** Partie + joueur de cette connexion (erreur si on n'est dans aucune partie). */
    const requireGame = (): { room: GameRoom; player: Player } => {
      const { gameCode, playerId } = socket.data;
      const room = gameCode ? games.get(gameCode) : undefined;
      const player = room && playerId ? room.players.get(playerId) : undefined;
      if (!room || !player) throw new GameError('not_in_game');
      return { room, player };
    };

    /** Rattache cette connexion à un joueur d'une partie. */
    const attach = (room: GameRoom, player: Player) => {
      if (socket.data.gameCode && socket.data.playerId) {
        socket.leave(playerRoom(socket.data.gameCode, socket.data.playerId));
      }
      socket.data.gameCode = room.code;
      socket.data.playerId = player.id;
      socket.join(playerRoom(room.code, player.id));
      player.connected = true;
    };

    /** Un appareil ne peut être que dans une partie à la fois : on quitte l'ancienne (si elle n'a pas commencé). */
    const leaveOtherLobby = (deviceId: string, keepCode?: string) => {
      const other = games.findByDevice(deviceId);
      if (!other || other.code === keepCode) return;
      // Une démo abandonnée est simplement supprimée.
      if (other.demo) return games.delete(other.code);
      if (other.phase !== 'lobby') return;
      const p = other.findByDevice(deviceId);
      if (!p) return;
      other.removePlayer(p.id);
      io.in(playerRoom(other.code, p.id)).socketsLeave(playerRoom(other.code, p.id));
      if (other.isEmpty()) games.delete(other.code);
      else broadcastState(other);
    };

    // --- Événements ----------------------------------------------------------

    on('session:hello', ({ deviceId, profile }) => {
      socket.data.deviceId = deviceId;
      socket.data.profile = profile;
      // Si le joueur a changé de pseudo/couleur, on met à jour sa partie en cours.
      const room = games.findByDevice(deviceId);
      const player = room?.findByDevice(deviceId);
      if (room && player && room.phase === 'lobby') {
        player.profile = profile;
        broadcastState(room);
      }
      return { serverNow: now() };
    });

    on('game:create', ({ settings, team, group }) => {
      const { deviceId, profile } = requireSession();
      leaveOtherLobby(deviceId);
      const room = games.create(settings, now());
      // Groupe d'amis existant (id connu du téléphone) ou nouveau groupe.
      room.group = { id: group.id ?? randomUUID(), name: group.name };
      const player = room.addPlayer(deviceId, profile, team);
      attach(room, player);
      broadcastState(room);
      sendChatHistory(room, player);
      return room.viewFor(player.id, now());
    });

    on('game:join', ({ code, team }) => {
      const { deviceId, profile } = requireSession();
      const room = games.get(code);
      // On ne rejoint pas la démo de quelqu'un d'autre.
      if (!room || room.demo) throw new GameError('game_not_found');
      leaveOtherLobby(deviceId, code);
      const player = room.addPlayer(deviceId, profile, team);
      attach(room, player);
      broadcastState(room);
      sendChatHistory(room, player);
      return room.viewFor(player.id, now());
    });

    on('demo:start', ({ team, center }) => {
      const { deviceId, profile } = requireSession();
      leaveOtherLobby(deviceId);
      const room = games.create(demoSettings(center), now());
      room.demo = true;
      const player = room.addPlayer(deviceId, profile, team);
      for (const bot of demoBots(team)) {
        const p = room.addPlayer(`bot:${randomUUID()}`, bot.profile, bot.team, { isBot: true });
        p.ready = true;
      }
      attach(room, player);
      startRoom(room, player.id);
      sendChatHistory(room, player);
      return room.viewFor(player.id, now());
    });

    on('leaderboard:get', ({ groupId, period }) => {
      const { deviceId } = requireSession();
      if (!opts.store) throw new GameError('storage_unavailable');
      return opts.store.leaderboard(groupId, period, playerKey(deviceId), now());
    });

    on('replay:get', ({ resultId }) => {
      const { deviceId } = requireSession();
      if (!opts.store) throw new GameError('storage_unavailable');
      return opts.store.replay(resultId, playerKey(deviceId));
    });

    on('game:resume', ({ code }) => {
      const { deviceId } = requireSession();
      const room = games.get(code);
      const player = room?.findByDevice(deviceId);
      if (!room || !player) throw new GameError('game_not_found');
      attach(room, player);
      broadcastState(room);
      // Après l'accusé de réception, on renvoie les positions visibles (reconnexion).
      setImmediate(() => {
        sendFullPositions(room, player.id);
        sendChatHistory(room, player);
      });
      return room.viewFor(player.id, now());
    });

    on('game:leave', () => {
      const { room, player } = requireGame();
      socket.leave(playerRoom(room.code, player.id));
      socket.data.gameCode = undefined;
      socket.data.playerId = undefined;
      if (room.demo) {
        games.delete(room.code); // une démo n'a qu'un seul humain : on la supprime
        return undefined;
      }
      if (room.phase === 'ended') room.markLeft(player.id);
      if (room.phase === 'lobby') {
        // Dans le lobby : le joueur est vraiment retiré (ses autres onglets aussi).
        room.removePlayer(player.id);
        io.in(playerRoom(room.code, player.id)).socketsLeave(playerRoom(room.code, player.id));
        if (room.isEmpty()) games.delete(room.code);
        else broadcastState(room);
      }
      return undefined;
    });

    on('lobby:setTeam', ({ team }) => {
      const { room, player } = requireGame();
      room.setTeam(player.id, team);
      broadcastState(room);
      return undefined;
    });

    on('lobby:setReady', ({ ready }) => {
      const { room, player } = requireGame();
      room.setReady(player.id, ready);
      broadcastState(room);
      return undefined;
    });

    on('lobby:movePlayer', ({ playerId, team }) => {
      const { room, player } = requireGame();
      room.movePlayer(player.id, playerId, team);
      broadcastState(room);
      return undefined;
    });

    on('lobby:updateSettings', ({ settings }) => {
      const { room, player } = requireGame();
      room.updateSettings(player.id, settings);
      broadcastState(room);
      return undefined;
    });

    on('game:start', () => {
      const { room, player } = requireGame();
      startRoom(room, player.id);
      return undefined;
    });

    on('loc:update', (pos) => {
      const { room, player } = requireGame();
      const verdict = room.updateLocation(player.id, pos, now());
      if (verdict === 'too_soon') throw new GameError('rate_limited');
      if (verdict !== 'ok') throw new GameError('position_rejected');
      sendPositionUpdate(room, player);
      return undefined;
    });

    on('catch:claim', ({ targetId }) => {
      const { room, player } = requireGame();
      const pending = room.claimCatch(player.id, targetId, now());
      afterCatch(room, false);
      return { catchId: pending.id };
    });

    on('catch:respond', ({ catchId, accept }) => {
      const { room, player } = requireGame();
      room.respondCatch(player.id, catchId, accept, now());
      afterCatch(room, accept);
      return undefined;
    });

    on('catch:cancel', ({ catchId }) => {
      const { room, player } = requireGame();
      room.cancelCatch(player.id, catchId);
      afterCatch(room, false);
      return undefined;
    });

    on('game:rematch', () => {
      const { room, player } = requireGame();
      room.rematch(player.id);
      broadcastState(room);
      for (const p of room.players.values()) if (!p.isBot) sendChatHistory(room, p); // radio remise à zéro
      return undefined;
    });

    on('loc:background', ({ background }) => {
      const { room, player } = requireGame();
      if (player.signalLost === background) return undefined;
      room.setBackground(player.id, background);
      // Les coéquipiers voient « signal perdu » (filtré dans viewFor).
      broadcastState(room);
      return undefined;
    });

    on('chat:send', (content) => {
      const { room, player } = requireGame();
      const message = room.sendChat(player.id, content, now());
      // Le message part UNIQUEMENT aux membres du même canal (jamais à l'équipe adverse).
      for (const member of room.membersOf(message.channel)) {
        io.to(playerRoom(room.code, member.id)).emit('chat:message', message);
      }
      return undefined;
    });

    on('push:subscribe', (subscription) => {
      const { deviceId } = requireSession();
      if (!opts.push) throw new GameError('not_allowed');
      opts.push.subscribe(deviceId, subscription);
      return undefined;
    });

    socket.on('disconnect', () => {
      const { gameCode, playerId } = socket.data;
      if (!gameCode || !playerId) return;
      const room = games.get(gameCode);
      const player = room?.players.get(playerId);
      if (!room || !player) return;
      // Le joueur reste dans la partie (il pourra revenir). On le marque seulement
      // « déconnecté » s'il n'a plus aucun onglet ouvert.
      const stillOpen = io.sockets.adapter.rooms.get(playerRoom(gameCode, playerId))?.size ?? 0;
      if (stillOpen === 0) {
        player.connected = false;
        broadcastState(room);
      }
    });
  });

  return { tick };
}
