import { randomUUID } from 'node:crypto';
import {
  MAX_PLAYERS,
  pickTeamForRandom,
  teamProblems,
  type GamePhase,
  type GameResult,
  type PingSnapshot,
  type GameSettings,
  type GameStateView,
  CATCH_CONFIRM_MIN,
  CHAT_HISTORY,
  CHAT_MIN_INTERVAL_MS,
  QUICK_MESSAGES,
  type ChatChannel,
  type ChatMessage,
  CATCH_RETRY_COOLDOWN_MIN,
  LOCATION_MIN_INTERVAL_MS,
  computeScores,
  type GameEvent,
  type GroupRef,
  type LatLng,
  type PendingCatchView,
  OUT_OF_ZONE_CATCH_MIN,
  OUT_OF_ZONE_EXPOSE_MIN,
  destinationPoint,
  isInsideCircle,
  shrinkDiameter,
  shrinkOffsets,
  type Circle,
  TRACK_SAMPLE_MS,
  type PlayerStatus,
  type PositionView,
  type Profile,
  type PublicPlayer,
  type Team,
  type TeamChoice,
} from '@traque/shared';
import { GameError } from './errors';
import { INTERVAL_TOLERANCE_MS, checkFix, type Fix, type FixVerdict } from './location';
import { canSeeLive, canSeeSignal, toPositionView } from './visibility';

/** Ce qui peut se passer lors d'un « tic » de l'horloge du serveur. */
export type TickEvent =
  | 'phase' // changement de phase (avance → chasse → fin)
  | 'ping' // nouveau ping
  | 'ended' // fin de manche
  | 'zone' // la zone vient de rétrécir
  | 'visibility' // un fuyard devient (ou n'est plus) visible par les chasseurs
  | 'caught' // un fuyard a été attrapé
  | 'shrink_soon' // la zone va rétrécir dans 30 s
  | 'status'; // changement à afficher (ex. un joueur sort de la zone)

/**
 * Notification à envoyer (Web Push) : le serveur ne l'envoie qu'aux joueurs dont
 * l'appli est fermée ou en arrière-plan (les autres la voient déjà à l'écran).
 */
export interface PushNotice {
  to: string[];
  kind: 'hunt_start' | 'ping' | 'shrink_soon' | 'out_of_zone' | 'exposed' | 'caught' | 'catch_claim' | 'ended';
  /** Noms à insérer dans le texte (ex. qui a été attrapé). */
  vars?: Record<string, string>;
}

/** Trace d'une prise (pour le score et l'historique, étape 5). */
export interface CatchRecord {
  runnerId: string;
  /** Identifiant du chasseur, ou `zone` si attrapé pour être resté hors zone. */
  by: string | 'zone';
  at: number;
}

/** Joueur tel que le SERVEUR le connaît (contient des données privées). */
export interface Player {
  /** Identifiant public (visible par les autres), propre à cette partie. */
  id: string;
  /** Identifiant d'appareil : secret, ne quitte jamais le serveur. */
  deviceId: string;
  profile: Profile;
  team: Team;
  ready: boolean;
  connected: boolean;
  isBot: boolean;
  joinedAt: number;
  status: PlayerStatus;
  /** Appli en arrière-plan : la position n'est plus à jour. */
  signalLost: boolean;
  /** Dernière position acceptée. */
  lastFix?: Fix;
  /** Fuyard visible en direct par les chasseurs (hors zone depuis plus de 30 s, étape 4). */
  exposed: boolean;
  /** Trajet échantillonné (un point toutes les 10 s) pour le replay. */
  track: { lat: number; lng: number; at: number }[];
  /** Équipe au lancement de la manche (pour les points et la revanche). */
  startTeam: Team;
  /** A quitté la partie terminée (« Retour à l'accueil ») : retiré à la revanche. */
  left: boolean;
  /** Depuis quand ce fuyard est hors zone (ms), `null` s'il est dans la zone. */
  outOfZoneSince: number | null;
  /** Dernière position reçue, même refusée (sert seulement au calcul de l'intervalle de 3 s). */
  lastAttemptAt?: number;
}

/**
 * Une partie. Cette classe contient uniquement la logique du jeu (pas de réseau) :
 * elle est donc facile à tester. La couche Socket.IO appelle ses méthodes puis
 * envoie à chaque joueur la vue `viewFor(joueur)` qui lui est destinée.
 */
export class GameRoom {
  readonly id = randomUUID();
  phase: GamePhase = 'lobby';
  hostId = '';
  readonly players = new Map<string, Player>();
  phaseStartedAt: number | null = null;
  phaseEndsAt: number | null = null;
  /** Prochain ping prévu (ms) pendant la chasse. */
  nextPingAt: number | null = null;
  /** Dernier ping pris (positions des fuyards à cet instant). */
  lastPing: PingSnapshot | null = null;
  result: GameResult | null = null;
  /** Zone actuelle (`null` si la zone est désactivée). */
  zone: Circle | null = null;
  /** Prochaine zone, annoncée à l'avance, et heure du rétrécissement. */
  nextZone: Circle | null = null;
  nextShrinkAt: number | null = null;
  /** Heures prévues de tous les rétrécissements, et nombre déjà effectués. */
  private shrinkSchedule: number[] = [];
  private shrinkStep = 0;
  readonly catches: CatchRecord[] = [];
  /** Début réel de la chasse (pour les points de survie). */
  huntStartedAt: number | null = null;
  /** Prises annoncées, en attente de la réponse du fuyard (id → prise). */
  readonly pendingCatches = new Map<string, PendingCatchView>();
  /** Historique des contestations (anti-abus). */
  private readonly contested: { hunterId: string; targetId: string; at: number }[] = [];
  /**
   * Événements ponctuels à annoncer aux joueurs (« Rémi attrapé par Hugo »…).
   * La couche réseau les récupère avec `drainFeed()` après chaque action.
   */
  private feed: GameEvent[] = [];
  /** Groupe d'amis (classement) ; `null` pour une démo. Gardé quand on rejoue. */
  group: GroupRef | null = null;
  /** Partie de démo contre des bots : personne d'autre ne peut la rejoindre, rien n'est enregistré. */
  demo = false;
  /** Zone au fil de la manche (pour le replay). */
  zoneHistory: { at: number; center: LatLng; diameterM: number }[] = [];
  /** Notifications Web Push à envoyer (récupérées par la couche réseau). */
  private pushQueue: PushNotice[] = [];
  /** Radio d'équipe : derniers messages de chaque canal. */
  private readonly chat = new Map<ChatChannel, ChatMessage[]>();
  private readonly lastChatAt = new Map<string, number>();
  /** Heure du rétrécissement déjà annoncé (pour ne prévenir qu'une fois). */
  private shrinkWarnedFor: number | null = null;
  /** Dernière activité (sert au ménage des parties abandonnées). */
  lastActivityAt: number;

  constructor(
    readonly code: string,
    public settings: GameSettings,
    readonly createdAt: number,
    /**
     * Durée d'une « minute » de jeu, en ms. 60 000 en vrai ; on peut la raccourcir
     * pour les tests et le développement (ex. 1 000 = une minute dure une seconde).
     */
    readonly minuteMs = 60_000,
    /** Générateur aléatoire (remplaçable dans les tests pour avoir des résultats prévisibles). */
    private readonly random: () => number = Math.random,
  ) {
    this.lastActivityAt = createdAt;
  }

  // -------------------------------------------------------------------------
  // Joueurs
  // -------------------------------------------------------------------------

  findByDevice(deviceId: string): Player | undefined {
    for (const p of this.players.values()) if (p.deviceId === deviceId) return p;
    return undefined;
  }

  getPlayer(id: string): Player {
    const p = this.players.get(id);
    if (!p) throw new GameError('not_in_game');
    return p;
  }

  teamCounts(): { hunters: number; runners: number } {
    let hunters = 0;
    let runners = 0;
    for (const p of this.players.values()) {
      if (p.team === 'hunter') hunters++;
      else runners++;
    }
    return { hunters, runners };
  }

  /**
   * Ajoute un joueur. Si cet appareil est déjà dans la partie, on renvoie
   * simplement son joueur existant (cas d'un double clic ou d'un rechargement).
   */
  addPlayer(deviceId: string, profile: Profile, choice: TeamChoice, opts: { isBot?: boolean } = {}): Player {
    const existing = this.findByDevice(deviceId);
    if (existing) {
      existing.profile = profile;
      return existing;
    }
    if (this.phase !== 'lobby') throw new GameError('game_already_started');
    if (this.players.size >= MAX_PLAYERS) throw new GameError('game_full');

    const { hunters, runners } = this.teamCounts();
    const team: Team = choice === 'random' ? pickTeamForRandom(hunters, runners) : choice;
    const player: Player = {
      id: randomUUID().slice(0, 8),
      deviceId,
      profile,
      team,
      ready: false,
      connected: true,
      isBot: opts.isBot ?? false,
      joinedAt: Date.now(),
      status: 'active',
      signalLost: false,
      exposed: false,
      outOfZoneSince: null,
      track: [],
      startTeam: team,
      left: false,
    };
    this.players.set(player.id, player);
    // Le premier joueur est l'hôte.
    if (!this.hostId) this.hostId = player.id;
    this.syncHostReady();
    return player;
  }

  /** Retire un joueur (dans le lobby). Si c'était l'hôte, le plus ancien joueur humain prend sa place. */
  removePlayer(id: string): void {
    this.players.delete(id);
    if (this.hostId === id) {
      const humans = [...this.players.values()].filter((p) => !p.isBot).sort((a, b) => a.joinedAt - b.joinedAt);
      this.hostId = humans[0]?.id ?? '';
    }
    this.syncHostReady();
  }

  isEmpty(): boolean {
    return ![...this.players.values()].some((p) => !p.isBot);
  }

  /** L'hôte est toujours considéré comme prêt : c'est lui qui appuie sur « Lancer ». */
  private syncHostReady(): void {
    const host = this.players.get(this.hostId);
    if (host) host.ready = true;
  }

  private assertHost(playerId: string): void {
    if (playerId !== this.hostId) throw new GameError('not_host');
  }

  private assertLobby(): void {
    if (this.phase !== 'lobby') throw new GameError('game_already_started');
  }

  // -------------------------------------------------------------------------
  // Actions du lobby
  // -------------------------------------------------------------------------

  setTeam(playerId: string, team: Team): void {
    this.assertLobby();
    const p = this.getPlayer(playerId);
    if (p.team === team) return;
    p.team = team;
    // Changer d'équipe annule le « Prêt » : le joueur doit reconfirmer.
    p.ready = false;
    this.syncHostReady();
  }

  setReady(playerId: string, ready: boolean): void {
    this.assertLobby();
    this.getPlayer(playerId).ready = ready;
    this.syncHostReady();
  }

  movePlayer(byId: string, targetId: string, team: Team): void {
    this.assertHost(byId);
    this.setTeam(targetId, team);
  }

  updateSettings(byId: string, settings: GameSettings): void {
    this.assertHost(byId);
    this.assertLobby();
    this.settings = settings;
  }

  /** Vérifie que tout est prêt, puis démarre la phase d'avance des fuyards. */
  start(byId: string, now: number): void {
    this.assertHost(byId);
    this.assertLobby();
    const { hunters, runners } = this.teamCounts();
    if (teamProblems(hunters, runners).length > 0) throw new GameError('teams_invalid');
    if ([...this.players.values()].some((p) => !p.ready)) throw new GameError('players_not_ready');
    if (this.settings.zone.enabled && !this.settings.zone.center) throw new GameError('zone_missing');

    this.phase = 'headstart';
    this.phaseStartedAt = now;
    for (const p of this.players.values()) p.startTeam = p.team;
    const z = this.settings.zone;
    this.zone = z.enabled && z.center ? { center: z.center, diameterM: z.diameterM } : null;
    this.zoneHistory = this.zone ? [{ at: now, ...this.zone }] : [];
    this.phaseEndsAt = now + this.settings.headStartMin * this.minuteMs;
    // Remarque : si l'avance est de 0 min, la chasse commence au « tic » suivant,
    // que la couche réseau déclenche juste après le lancement.
  }

  // -------------------------------------------------------------------------
  // Minuteries : appelées par le serveur toutes les secondes (« tic »)
  // -------------------------------------------------------------------------

  /**
   * Fait avancer la partie dans le temps. Renvoie ce qui s'est passé, pour que la
   * couche réseau prévienne les joueurs. Le serveur est le SEUL à décider du temps :
   * les téléphones ne font qu'afficher les heures qu'on leur envoie.
   */
  tick(now: number): TickEvent[] {
    const events: TickEvent[] = [];

    // 1. Fin de l'avance des fuyards → début de la chasse.
    if (this.phase === 'headstart' && this.phaseEndsAt !== null && now >= this.phaseEndsAt) {
      // On part de l'heure PRÉVUE (et non de `now`) pour ne pas accumuler de retard.
      const huntStart = this.phaseEndsAt;
      this.phase = 'hunt';
      this.huntStartedAt = huntStart;
      this.phaseStartedAt = huntStart;
      this.phaseEndsAt = huntStart + this.settings.durationMin * this.minuteMs;
      // Premier ping dès le début de la chasse, pour donner une piste aux chasseurs.
      this.nextPingAt = this.settings.pingIntervalMin !== null ? huntStart : null;
      // Programme les rétrécissements de zone (s'ils sont activés).
      const { shrink } = this.settings;
      if (this.zone && shrink.enabled) {
        this.shrinkSchedule = shrinkOffsets(this.settings.durationMin, shrink.intervalMin, this.minuteMs).map(
          (offset) => huntStart + offset,
        );
        this.shrinkStep = 0;
        this.planNextZone();
      }
      this.notify(this.humanIds(), 'hunt_start');
      events.push('phase');
    }

    if (!this.isRunning()) return events;

    // 2. Rétrécissement de la zone.
    if (this.nextShrinkAt !== null && this.nextZone && now >= this.nextShrinkAt) {
      this.zone = this.nextZone;
      this.shrinkStep++;
      this.planNextZone();
      this.zoneHistory.push({ at: now, ...this.zone! });
      events.push('zone');
    }

    // 2 bis. Préavis : la zone va rétrécir dans 30 s (une seule fois par palier).
    const warnMs = OUT_OF_ZONE_EXPOSE_MIN * this.minuteMs;
    if (this.nextShrinkAt !== null && now >= this.nextShrinkAt - warnMs && this.shrinkWarnedFor !== this.nextShrinkAt) {
      this.shrinkWarnedFor = this.nextShrinkAt;
      this.notify(this.humanIds(), 'shrink_soon');
      events.push('shrink_soon');
    }

    // 3. Fuyards hors zone.
    events.push(...this.checkOutOfZone(now));

    // 3 bis. Prises sans réponse depuis 1 min → validées.
    for (const c of [...this.pendingCatches.values()]) {
      if (now < c.expiresAt) continue;
      const runner = this.players.get(c.targetId);
      this.pendingCatches.delete(c.id);
      if (runner && runner.status === 'active' && runner.team === 'runner') {
        this.catchRunner(runner, now, c.hunterId);
        events.push('caught', 'visibility');
      } else {
        events.push('status');
      }
    }

    if (this.phase !== 'hunt' || this.phaseEndsAt === null) return [...new Set(events)];

    // 4. Pings.
    if (this.nextPingAt !== null && now >= this.nextPingAt && this.nextPingAt < this.phaseEndsAt) {
      this.takePing(now);
      this.notify(this.humanIds(), 'ping');
      const interval = this.settings.pingIntervalMin! * this.minuteMs;
      // Si le serveur a pris du retard (ex. redémarrage), on ne rattrape pas les pings
      // manqués : on passe directement au prochain créneau dans le futur.
      while (this.nextPingAt <= now) this.nextPingAt += interval;
      if (this.nextPingAt >= this.phaseEndsAt) this.nextPingAt = null;
      events.push('ping');
    }

    // 5. Victoire.
    if (this.activeRunners().length === 0) {
      this.end('hunters', 'all_caught', now);
      events.push('ended');
    } else if (now >= this.phaseEndsAt) {
      this.end('runners', 'time', this.phaseEndsAt);
      events.push('ended');
    }
    return [...new Set(events)];
  }

  /**
   * Prépare la prochaine zone : plus petite, et entièrement contenue dans la zone
   * actuelle. Son centre est décalé au hasard pour que les fuyards doivent bouger.
   */
  private planNextZone(): void {
    const total = this.shrinkSchedule.length;
    if (!this.zone || this.shrinkStep >= total) {
      this.nextZone = null;
      this.nextShrinkAt = null;
      return;
    }
    const start = this.settings.zone.diameterM;
    const diameterM = shrinkDiameter(start, this.settings.shrink.finalDiameterM, this.shrinkStep + 1, total);
    // Décalage maximal pour que le petit cercle reste dans le grand.
    const maxShift = (this.zone.diameterM - diameterM) / 2;
    const center = destinationPoint(this.zone.center, this.random() * maxShift, this.random() * 360);
    this.nextZone = { center, diameterM };
    this.nextShrinkAt = this.shrinkSchedule[this.shrinkStep]!;
  }

  /**
   * Règles « hors zone » (fuyards uniquement) :
   *  - hors zone depuis 30 s → visible en direct par les chasseurs (« exposé ») ;
   *  - hors zone depuis 2 min → attrapé automatiquement ;
   *  - de retour dans la zone → le compteur repart de zéro.
   * On se base sur la dernière position connue : couper son GPS ne protège pas.
   */
  private checkOutOfZone(now: number): TickEvent[] {
    const events: TickEvent[] = [];
    if (!this.zone) return events;
    const exposeMs = OUT_OF_ZONE_EXPOSE_MIN * this.minuteMs;
    const catchMs = OUT_OF_ZONE_CATCH_MIN * this.minuteMs;
    for (const p of this.activeRunners()) {
      if (!p.lastFix) continue;
      const inside = isInsideCircle(p.lastFix, this.zone.center, this.zone.diameterM);
      if (inside) {
        if (p.outOfZoneSince !== null) events.push('status');
        if (p.exposed) events.push('visibility');
        p.outOfZoneSince = null;
        p.exposed = false;
        continue;
      }
      if (p.outOfZoneSince === null) {
        p.outOfZoneSince = now;
        this.notify([p.id], 'out_of_zone');
        events.push('status');
      }
      const outFor = now - p.outOfZoneSince;
      if (outFor >= catchMs) {
        this.catchRunner(p, now, 'zone');
        events.push('caught', 'visibility');
      } else if (outFor >= exposeMs && !p.exposed) {
        p.exposed = true;
        this.notify([p.id], 'exposed');
        events.push('visibility');
      }
    }
    return events;
  }

  /** Un fuyard est attrapé : il devient spectateur, ou rejoint les chasseurs (selon le réglage). */
  catchRunner(runner: Player, now: number, by: CatchRecord['by']): void {
    runner.exposed = false;
    runner.outOfZoneSince = null;
    this.catches.push({ runnerId: runner.id, by, at: now });
    this.feed.push({ kind: 'caught', runnerId: runner.id, by, at: now });
    this.notify(this.humanIds(), 'caught', { runner: runner.profile.name });
    // Ses autres prises en attente n'ont plus lieu d'être.
    for (const c of this.pendingCatches.values()) if (c.targetId === runner.id) this.pendingCatches.delete(c.id);
    if (this.settings.caughtMode === 'hunter') runner.team = 'hunter';
    else runner.status = 'spectator';
  }

  activeRunners(): Player[] {
    return [...this.players.values()].filter((p) => p.team === 'runner' && p.status === 'active');
  }

  /** Prend une « photo » des positions des fuyards encore en jeu. */
  takePing(now: number): PingSnapshot {
    const positions: PositionView[] = [];
    for (const runner of this.activeRunners()) {
      const view = toPositionView(runner);
      if (view) positions.push(view);
    }
    this.lastPing = { takenAt: now, positions };
    return this.lastPing;
  }

  private end(winner: GameResult['winner'], reason: GameResult['reason'], at: number): void {
    this.phase = 'ended';
    this.phaseStartedAt = at;
    this.phaseEndsAt = null;
    this.nextPingAt = null;
    this.nextZone = null;
    this.nextShrinkAt = null;
    this.pendingCatches.clear();
    this.notify(this.humanIds(), 'ended');
    const huntStartedAt = this.huntStartedAt ?? at;
    this.result = {
      winner,
      reason,
      endedAt: at,
      catches: this.catches.map((c) => ({ ...c })),
      // Identifiant du résultat enregistré en base (pas de classement pour une démo).
      resultId: this.group && !this.demo ? randomUUID() : null,
      scores: computeScores({
        players: [...this.players.values()].map((p) => ({ id: p.id, startTeam: p.startTeam, endTeam: p.team })),
        catches: this.catches,
        huntStartedAt,
        endedAt: at,
        allRunnersCaught: reason === 'all_caught',
        minuteMs: this.minuteMs,
      }),
    };
  }

  // -------------------------------------------------------------------------
  // Prises annoncées par les chasseurs
  // -------------------------------------------------------------------------

  /**
   * Un chasseur annonce « J'ai attrapé X ». La prise reste EN ATTENTE :
   * le fuyard confirme ou conteste ; sans réponse au bout d'1 min, elle est validée.
   */
  claimCatch(hunterId: string, targetId: string, now: number): PendingCatchView {
    if (this.phase !== 'hunt') throw new GameError('not_playing');
    const hunter = this.getPlayer(hunterId);
    if (hunter.team !== 'hunter' || hunter.status !== 'active') throw new GameError('not_allowed');
    const target = this.players.get(targetId);
    if (!target || target.team !== 'runner' || target.status !== 'active') throw new GameError('invalid_target');
    if ([...this.pendingCatches.values()].some((c) => c.targetId === targetId)) throw new GameError('catch_pending');
    const cooldown = CATCH_RETRY_COOLDOWN_MIN * this.minuteMs;
    if (this.contested.some((c) => c.hunterId === hunterId && c.targetId === targetId && now - c.at < cooldown)) {
      throw new GameError('catch_cooldown');
    }
    const pending: PendingCatchView = {
      id: randomUUID().slice(0, 8),
      hunterId,
      targetId,
      createdAt: now,
      expiresAt: now + CATCH_CONFIRM_MIN * this.minuteMs,
    };
    this.pendingCatches.set(pending.id, pending);
    // Le fuyard DOIT répondre : notification même si son appli est fermée.
    this.notify([targetId], 'catch_claim', { hunter: hunter.profile.name });
    return pending;
  }

  /** Réponse du fuyard visé : `accept` = « oui, je suis attrapé ». */
  respondCatch(playerId: string, catchId: string, accept: boolean, now: number): void {
    const pending = this.pendingCatches.get(catchId);
    if (!pending || pending.targetId !== playerId) throw new GameError('invalid_target');
    this.pendingCatches.delete(catchId);
    if (accept) {
      this.catchRunner(this.getPlayer(playerId), now, pending.hunterId);
    } else {
      this.contested.push({ hunterId: pending.hunterId, targetId: playerId, at: now });
      this.feed.push({ kind: 'catch_contested', runnerId: playerId, hunterId: pending.hunterId, at: now });
    }
  }

  /** Le chasseur annule sa propre annonce (il s'est trompé de personne…). */
  cancelCatch(hunterId: string, catchId: string): void {
    const pending = this.pendingCatches.get(catchId);
    if (!pending || pending.hunterId !== hunterId) throw new GameError('invalid_target');
    this.pendingCatches.delete(catchId);
  }

  // -------------------------------------------------------------------------
  // Radio d'équipe
  // -------------------------------------------------------------------------

  /** Canal d'un joueur : son équipe, ou « spectateur » s'il a été attrapé. */
  channelOf(p: Player): ChatChannel {
    return p.status === 'spectator' ? 'spectator' : p.team;
  }

  /** Envoie un message sur le canal du joueur. Renvoie le message (à diffuser au canal). */
  sendChat(playerId: string, content: { text: string } | { quick: string }, now: number): ChatMessage {
    const p = this.getPlayer(playerId);
    const last = this.lastChatAt.get(playerId);
    if (last !== undefined && now - last < CHAT_MIN_INTERVAL_MS) throw new GameError('rate_limited');
    const channel = this.channelOf(p);
    // Les messages rapides d'une équipe ne peuvent pas être envoyés par l'autre équipe.
    if ('quick' in content && channel !== 'spectator' && !(QUICK_MESSAGES[channel] as readonly string[]).includes(content.quick)) {
      throw new GameError('not_allowed');
    }
    this.lastChatAt.set(playerId, now);
    const message: ChatMessage = { id: randomUUID().slice(0, 8), fromId: p.id, channel, ...content, at: now };
    const list = this.chat.get(channel) ?? [];
    list.push(message);
    if (list.length > CHAT_HISTORY) list.shift();
    this.chat.set(channel, list);
    return message;
  }

  chatHistory(channel: ChatChannel): ChatMessage[] {
    return [...(this.chat.get(channel) ?? [])];
  }

  /** Joueurs (humains) d'un canal : seuls destinataires d'un message. */
  membersOf(channel: ChatChannel): Player[] {
    return [...this.players.values()].filter((p) => !p.isBot && this.channelOf(p) === channel);
  }

  // -------------------------------------------------------------------------
  // Notifications Web Push
  // -------------------------------------------------------------------------

  private humanIds(): string[] {
    return [...this.players.values()].filter((p) => !p.isBot).map((p) => p.id);
  }

  private notify(to: string[], kind: PushNotice['kind'], vars?: Record<string, string>): void {
    if (to.length) this.pushQueue.push({ to, kind, vars });
  }

  /** Récupère (et vide) les notifications à envoyer. */
  drainPush(): PushNotice[] {
    const out = this.pushQueue;
    this.pushQueue = [];
    return out;
  }

  /** Récupère (et vide) la liste des événements à annoncer. */
  drainFeed(): GameEvent[] {
    const out = this.feed;
    this.feed = [];
    return out;
  }

  // -------------------------------------------------------------------------
  // Fin de manche : quitter, rejouer
  // -------------------------------------------------------------------------

  /** Le joueur quitte une partie terminée : il sera retiré si l'hôte relance. */
  markLeft(playerId: string): void {
    const p = this.players.get(playerId);
    if (p) p.left = true;
  }

  /**
   * « Rejouer » : retour au lobby avec les MÊMES paramètres et le même code.
   * Les joueurs partis (ou déconnectés) sont retirés ; chacun retrouve son équipe
   * de départ et doit se remettre « Prêt ».
   */
  rematch(byId: string): void {
    this.assertHost(byId);
    if (this.phase !== 'ended') throw new GameError('not_allowed');
    for (const p of [...this.players.values()]) {
      if (p.id !== byId && !p.isBot && (p.left || !p.connected)) this.players.delete(p.id);
    }
    for (const p of this.players.values()) {
      Object.assign(p, {
        team: p.startTeam,
        status: 'active',
        signalLost: false,
        exposed: false,
        outOfZoneSince: null,
        lastFix: undefined,
        lastAttemptAt: undefined,
        track: [],
        left: false,
        ready: p.isBot, // les bots sont toujours prêts
      } satisfies Partial<Player>);
    }
    this.phase = 'lobby';
    this.phaseStartedAt = this.phaseEndsAt = this.nextPingAt = this.nextShrinkAt = null;
    this.huntStartedAt = null;
    this.lastPing = null;
    this.result = null;
    this.zone = this.nextZone = null;
    this.zoneHistory = [];
    this.catches.length = 0;
    this.contested.length = 0;
    this.pendingCatches.clear();
    this.feed = [];
    this.pushQueue = [];
    this.chat.clear();
    this.shrinkWarnedFor = null;
    this.syncHostReady();
  }

  // -------------------------------------------------------------------------
  // Positions
  // -------------------------------------------------------------------------

  /** La manche est en cours (avance des fuyards ou chasse) : on partage les positions. */
  isRunning(): boolean {
    return this.phase === 'headstart' || this.phase === 'hunt';
  }

  /**
   * Reçoit une position GPS d'un joueur. Renvoie `ok` si elle est acceptée,
   * sinon la raison du refus (trop tôt, imprécise, téléportation).
   */
  updateLocation(playerId: string, pos: { lat: number; lng: number; accuracy: number }, now: number): FixVerdict {
    if (!this.isRunning()) throw new GameError('not_playing');
    const p = this.getPlayer(playerId);
    if (p.status === 'spectator') throw new GameError('not_playing');

    const fix: Fix = { ...pos, at: now };
    // Limite de débit : on compare avec la dernière tentative (acceptée ou refusée
    // pour imprécision), pour qu'un tricheur ne puisse pas « bombarder » le serveur.
    if (p.lastAttemptAt !== undefined && now - p.lastAttemptAt < LOCATION_MIN_INTERVAL_MS - INTERVAL_TOLERANCE_MS) {
      return 'too_soon';
    }
    p.lastAttemptAt = now;
    const verdict = checkFix(fix, p.lastFix);
    if (verdict !== 'ok') return verdict;

    p.lastFix = fix;
    p.signalLost = false;
    const last = p.track[p.track.length - 1];
    if (!last || now - last.at >= TRACK_SAMPLE_MS) p.track.push({ lat: fix.lat, lng: fix.lng, at: now });
    return 'ok';
  }

  /** Déplace un bot (positions calculées par le serveur, sans les contrôles anti-triche). */
  moveBot(playerId: string, lat: number, lng: number, now: number): void {
    const p = this.getPlayer(playerId);
    if (!p.isBot || !this.isRunning() || p.status !== 'active') return;
    p.lastFix = { lat, lng, accuracy: 5, at: now };
    const last = p.track[p.track.length - 1];
    if (!last || now - last.at >= TRACK_SAMPLE_MS) p.track.push({ lat, lng, at: now });
  }

  setBackground(playerId: string, background: boolean): void {
    this.getPlayer(playerId).signalLost = background;
  }

  /** Toutes les positions que `viewerId` a le droit de voir (liste complète). */
  visiblePositionsFor(viewerId: string): PositionView[] {
    const viewer = this.getPlayer(viewerId);
    const out: PositionView[] = [];
    for (const target of this.players.values()) {
      if (!canSeeLive(viewer, target)) continue;
      const view = toPositionView(target);
      if (view) out.push(view);
    }
    return out;
  }

  /** Les joueurs qui ont le droit de voir la position de `targetId` (à qui l'envoyer). */
  viewersOf(targetId: string): Player[] {
    const target = this.getPlayer(targetId);
    return [...this.players.values()].filter((v) => !v.isBot && canSeeLive(v, target));
  }

  // -------------------------------------------------------------------------
  // Vue envoyée à chaque joueur
  // -------------------------------------------------------------------------

  /**
   * Construit l'état de la partie pour UN joueur donné.
   * C'est ici (et seulement ici) qu'on décidera plus tard quelles informations
   * chaque joueur a le droit de recevoir.
   */
  viewFor(playerId: string, now: number): GameStateView {
    const viewer = this.getPlayer(playerId);
    const { hunters, runners } = this.teamCounts();
    return {
      code: this.code,
      phase: this.phase,
      hostId: this.hostId,
      youId: playerId,
      players: [...this.players.values()].map((p) => this.publicPlayer(p, viewer)),
      settings: this.settings,
      teamProblems: teamProblems(hunters, runners),
      serverNow: now,
      phaseStartedAt: this.phaseStartedAt,
      phaseEndsAt: this.phaseEndsAt,
      nextPingAt: this.nextPingAt,
      lastPingAt: this.lastPing?.takenAt ?? null,
      minuteMs: this.minuteMs,
      result: this.result,
      zone: this.zone,
      nextZone: this.nextZone,
      nextShrinkAt: this.nextShrinkAt,
      pendingCatches: [...this.pendingCatches.values()].filter(
        (c) => viewer.team === 'hunter' || viewer.status === 'spectator' || c.targetId === viewer.id,
      ),
      outOfZoneExposeMs: OUT_OF_ZONE_EXPOSE_MIN * this.minuteMs,
      outOfZoneCatchMs: OUT_OF_ZONE_CATCH_MIN * this.minuteMs,
      group: this.group,
      demo: this.demo,
    };
  }

  private publicPlayer(p: Player, viewer: Player): PublicPlayer {
    return {
      id: p.id,
      name: p.profile.name,
      color: p.profile.color,
      avatar: p.profile.avatar,
      team: p.team,
      ready: p.ready,
      isHost: p.id === this.hostId,
      connected: p.connected,
      isBot: p.isBot,
      status: p.status,
      signalLost: canSeeSignal(viewer, p) ? p.signalLost : null,
      outOfZoneSince: canSeeSignal(viewer, p) ? p.outOfZoneSince : null,
    };
  }
}
