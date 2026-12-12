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
  LOCATION_MIN_INTERVAL_MS,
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
export type TickEvent = 'phase' | 'ping' | 'ended';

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
      track: [],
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
      this.phaseStartedAt = huntStart;
      this.phaseEndsAt = huntStart + this.settings.durationMin * this.minuteMs;
      // Premier ping dès le début de la chasse, pour donner une piste aux chasseurs.
      this.nextPingAt = this.settings.pingIntervalMin !== null ? huntStart : null;
      events.push('phase');
    }

    if (this.phase !== 'hunt' || this.phaseEndsAt === null) return events;

    // 2. Pings.
    if (this.nextPingAt !== null && now >= this.nextPingAt && this.nextPingAt < this.phaseEndsAt) {
      this.takePing(now);
      const interval = this.settings.pingIntervalMin! * this.minuteMs;
      // Si le serveur a pris du retard (ex. redémarrage), on ne rattrape pas les pings
      // manqués : on passe directement au prochain créneau dans le futur.
      while (this.nextPingAt <= now) this.nextPingAt += interval;
      if (this.nextPingAt >= this.phaseEndsAt) this.nextPingAt = null;
      events.push('ping');
    }

    // 3. Victoire.
    if (this.activeRunners().length === 0) {
      this.end('hunters', 'all_caught', now);
      events.push('ended');
    } else if (now >= this.phaseEndsAt) {
      this.end('runners', 'time', this.phaseEndsAt);
      events.push('ended');
    }
    return events;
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
    this.result = { winner, reason, endedAt: at };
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
    };
  }
}
