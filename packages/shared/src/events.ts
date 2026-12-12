import { z } from 'zod';
import { CODE_ALPHABET, CODE_LENGTH, type Team, type TeamProblem } from './rules';
import { ALL_QUICK_IDS, CHAT_MAX_LENGTH, type ChatMessage } from './chat';
import { GROUP_NAME_MAX, type GroupRef, type LeaderboardView, type ReplayData } from './history';
import type { Circle } from './geo';
import { latLngSchema, gameSettingsSchema, type GameSettings } from './settings';

// ===========================================================================
// CONTRAT DES ÉVÉNEMENTS WEBSOCKET
// ---------------------------------------------------------------------------
// Chaque message envoyé par un client est décrit par un schéma Zod.
// Le serveur valide TOUT ce qu'il reçoit avec ces schémas : un message mal formé
// est rejeté avec l'erreur `invalid_payload`. Le client utilise les mêmes types,
// ce qui garantit que les deux côtés parlent exactement la même langue.
// ===========================================================================

// ---------------------------------------------------------------------------
// Briques de base
// ---------------------------------------------------------------------------

export const gameCodeSchema = z
  .string()
  .length(CODE_LENGTH)
  .refine((c) => [...c].every((ch) => CODE_ALPHABET.includes(ch)), 'Code invalide');

export const teamSchema = z.enum(['hunter', 'runner']);
export const teamChoiceSchema = z.enum(['hunter', 'runner', 'random']);

export const PLAYER_COLORS = [
  '#FF2D2D', '#FF8A00', '#FFD60A', '#7CDB3A', '#1FD1A5',
  '#2EA8FF', '#6C5CFF', '#C04DFF', '#FF4DA6', '#F5F5F5',
] as const;

export const PLAYER_AVATARS = [
  '🦊', '🐺', '🐻', '🐯', '🦁', '🐸', '🐙', '🦅', '🦉', '🐗', '🦝', '🐍',
] as const;

export const profileSchema = z.object({
  name: z.string().trim().min(1).max(20),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  avatar: z.string().min(1).max(8),
});
export type Profile = z.infer<typeof profileSchema>;

// ---------------------------------------------------------------------------
// Ce que le serveur envoie au client
// ---------------------------------------------------------------------------

export type GamePhase = 'lobby' | 'headstart' | 'hunt' | 'ended';

/**
 * Joueur tel que les AUTRES le voient. Attention : `id` est un identifiant public
 * propre à la partie. L'identifiant d'appareil (deviceId) n'est JAMAIS envoyé aux
 * autres joueurs, sinon quelqu'un pourrait se faire passer pour un autre.
 */
export interface PublicPlayer {
  id: string;
  name: string;
  color: string;
  avatar: string;
  team: Team;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  isBot: boolean;
  /** `spectator` : joueur attrapé qui regarde la partie (voit tout le monde). */
  status: PlayerStatus;
  /**
   * L'appli du joueur est passée en arrière-plan (écran verrouillé…) : sa position
   * n'est plus mise à jour. `null` = information réservée à ses coéquipiers.
   */
  signalLost: boolean | null;
  /**
   * Depuis quand ce joueur est hors zone (ms, heure du serveur), `null` s'il est dans
   * la zone… ou si l'information est réservée à ses coéquipiers.
   */
  outOfZoneSince: number | null;
}

export type PlayerStatus = 'active' | 'spectator';

/** Position d'un joueur, envoyée uniquement à ceux qui ont le droit de la voir. */
export interface PositionView {
  id: string;
  lat: number;
  lng: number;
  /** Précision du GPS en mètres. */
  accuracy: number;
  /** Heure de la mesure (ms, heure du serveur). */
  at: number;
  /** Vrai si ce fuyard est visible par les chasseurs parce qu'il est sorti de la zone. */
  exposed?: boolean;
}

/** État de la partie, calculé SPÉCIALEMENT pour le joueur qui le reçoit. */
export interface GameStateView {
  code: string;
  phase: GamePhase;
  hostId: string;
  /** Mon identifiant public dans cette partie. */
  youId: string;
  players: PublicPlayer[];
  settings: GameSettings;
  /** Problèmes qui empêchent de lancer la partie (vide = on peut lancer). */
  teamProblems: TeamProblem[];
  /** Heure du serveur (ms) au moment de l'envoi : sert à caler les comptes à rebours. */
  serverNow: number;
  /** Début de la phase actuelle et fin prévue (ms, heure du serveur). */
  phaseStartedAt: number | null;
  phaseEndsAt: number | null;
  /** Prochain ping (ms, heure du serveur) ; `null` si pings désactivés ou hors chasse. */
  nextPingAt: number | null;
  /** Dernier ping (tout le monde le sait, mais seuls les chasseurs reçoivent les positions). */
  lastPingAt: number | null;
  /** Durée d'une « minute » de jeu en ms (60 000 en vrai ; plus court en test). */
  minuteMs: number;
  /** Résultat, une fois la manche terminée. */
  result: GameResult | null;
  /** Zone ACTUELLE (peut avoir rétréci) ; `null` si la zone est désactivée. */
  zone: Circle | null;
  /** Prochaine zone (affichée en pointillés) et heure du rétrécissement. */
  nextZone: Circle | null;
  nextShrinkAt: number | null;
  /** Prises en attente de confirmation (visibles par les chasseurs et par le fuyard concerné). */
  pendingCatches: PendingCatchView[];
  /** Délais hors zone avant d'être visible / attrapé (ms). */
  outOfZoneExposeMs: number;
  outOfZoneCatchMs: number;
  /** Groupe d'amis (classement) ; `null` pour une partie de démo. */
  group: GroupRef | null;
  /** Partie de démo contre des bots (non comptée au classement). */
  demo: boolean;
}

export interface GameResult {
  winner: 'hunters' | 'runners';
  /** `all_caught` : tous les fuyards attrapés ; `time` : fin du temps. */
  reason: 'all_caught' | 'time';
  endedAt: number;
  /** Points de chaque joueur, du meilleur au moins bon. */
  scores: PlayerScore[];
  /** Toutes les prises de la manche, dans l'ordre. */
  catches: CatchView[];
  /** Identifiant du résultat enregistré (pour le replay) ; `null` pour une démo. */
  resultId: string | null;
}

/** Détail des points d'un joueur (voir packages/shared/src/scoring.ts). */
export interface PlayerScore {
  playerId: string;
  total: number;
  /** Fuyard : +1 toutes les 3 min passées libres. */
  survival: number;
  /** Fuyard : +10 s'il n'a jamais été attrapé. */
  neverCaught: number;
  /** Chasseur : +3 par prise. */
  catches: number;
  /** Chasseur : +10 si tous les fuyards ont été éliminés. */
  teamBonus: number;
}

export interface CatchView {
  runnerId: string;
  /** Identifiant du chasseur, ou `zone` (resté trop longtemps hors zone). */
  by: string;
  at: number;
}

/** Prise annoncée par un chasseur, en attente de la réponse du fuyard. */
export interface PendingCatchView {
  id: string;
  hunterId: string;
  targetId: string;
  createdAt: number;
  /** Sans réponse à cette heure-là, la prise est validée. */
  expiresAt: number;
}

/** Événements ponctuels (pour les messages « Rémi a été attrapé par Hugo »). */
export type GameEvent =
  | { kind: 'caught'; runnerId: string; by: string; at: number }
  | { kind: 'catch_contested'; runnerId: string; hunterId: string; at: number };

/**
 * Un ping : photo des positions des fuyards à un instant donné.
 * Envoyé UNIQUEMENT aux chasseurs (et aux spectateurs).
 */
export interface PingSnapshot {
  takenAt: number;
  positions: PositionView[];
}

export type ErrorCode =
  | 'invalid_payload'
  | 'no_session'
  | 'game_not_found'
  | 'game_full'
  | 'game_already_started'
  | 'not_in_game'
  | 'not_host'
  | 'teams_invalid'
  | 'players_not_ready'
  | 'zone_missing'
  | 'not_playing'
  | 'position_rejected'
  | 'invalid_target'
  | 'catch_pending'
  | 'catch_cooldown'
  | 'not_allowed'
  | 'rate_limited'
  | 'not_found'
  | 'storage_unavailable'
  | 'internal';

/** Réponse (accusé de réception) à chaque message du client. */
export type Ack<T = undefined> = { ok: true; data: T } | { ok: false; error: ErrorCode };

// ---------------------------------------------------------------------------
// Ce que le client envoie au serveur (schémas Zod)
// ---------------------------------------------------------------------------

export const clientSchemas = {
  /** À chaque (re)connexion : qui suis-je ? */
  'session:hello': z.object({
    deviceId: z.uuid(),
    profile: profileSchema,
  }),
  /** L'hôte crée une partie. Réponse : l'état de la partie (avec son code). */
  /**
   * Créer une partie. `group` : groupe d'amis pour le classement (`id` absent = nouveau groupe).
   * Le groupe est gardé quand on rejoue.
   */
  'game:create': z.object({
    settings: gameSettingsSchema,
    team: teamChoiceSchema,
    group: z.object({ id: z.uuid().optional(), name: z.string().trim().min(1).max(GROUP_NAME_MAX) }),
  }),
  /** Partie de démo contre des bots, centrée sur ma position. */
  'demo:start': z.object({ team: teamSchema, center: latLngSchema }),
  /** Classement d'un groupe d'amis. */
  'leaderboard:get': z.object({ groupId: z.uuid(), period: z.enum(['all', 'month']) }),
  /** Replay d'une partie terminée (participants uniquement, pendant 7 jours). */
  'replay:get': z.object({ resultId: z.uuid() }),
  /** Rejoindre une partie avec son code et le choix d'équipe. */
  'game:join': z.object({ code: gameCodeSchema, team: teamChoiceSchema }),
  /** Revenir dans une partie après une coupure réseau ou un rechargement de page. */
  'game:resume': z.object({ code: gameCodeSchema }),
  /** Quitter la partie (dans le lobby, le joueur est retiré). */
  'game:leave': z.object({}),
  'lobby:setTeam': z.object({ team: teamSchema }),
  'lobby:setReady': z.object({ ready: z.boolean() }),
  /** Hôte uniquement : déplacer un joueur dans l'autre équipe. */
  'lobby:movePlayer': z.object({ playerId: z.string().min(1).max(64), team: teamSchema }),
  /** Hôte uniquement : modifier les paramètres. */
  'lobby:updateSettings': z.object({ settings: gameSettingsSchema }),
  /** Hôte uniquement : lancer la partie. */
  'game:start': z.object({}),
  /** Ma position GPS (au maximum une toutes les 3 s). */
  'loc:update': z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(100_000),
  }),
  /** L'appli passe en arrière-plan (`true`) ou revient au premier plan (`false`). */
  'loc:background': z.object({ background: z.boolean() }),
  /** Chasseur : « J'ai attrapé X ». */
  'catch:claim': z.object({ targetId: z.string().min(1).max(64) }),
  /** Fuyard visé : confirme (`accept: true`) ou conteste la prise. */
  'catch:respond': z.object({ catchId: z.string().min(1).max(64), accept: z.boolean() }),
  /** Chasseur : annule sa propre annonce de prise (erreur de personne…). */
  'catch:cancel': z.object({ catchId: z.string().min(1).max(64) }),
  /** Hôte, en fin de manche : rejouer avec les mêmes paramètres. */
  'game:rematch': z.object({}),
  /** Radio d'équipe : texte libre OU message rapide. */
  'chat:send': z.union([
    z.object({ text: z.string().trim().min(1).max(CHAT_MAX_LENGTH) }),
    z.object({ quick: z.enum(ALL_QUICK_IDS) }),
  ]),
  /** Abonnement aux notifications Web Push de ce téléphone. */
  'push:subscribe': z.object({
    endpoint: z.url().max(2000),
    keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  }),
} as const;

export type ClientEventName = keyof typeof clientSchemas;
export type ClientPayload<E extends ClientEventName> = z.infer<(typeof clientSchemas)[E]>;

/** Ce que le serveur renvoie dans l'accusé de réception, pour chaque événement. */
export interface ClientAckData {
  'session:hello': { serverNow: number };
  'game:create': GameStateView;
  'game:join': GameStateView;
  'demo:start': GameStateView;
  'leaderboard:get': LeaderboardView;
  'replay:get': ReplayData;
  'game:resume': GameStateView;
  'game:leave': undefined;
  'lobby:setTeam': undefined;
  'lobby:setReady': undefined;
  'lobby:movePlayer': undefined;
  'lobby:updateSettings': undefined;
  'game:start': undefined;
  'loc:update': undefined;
  'loc:background': undefined;
  'catch:claim': { catchId: string };
  'catch:respond': undefined;
  'catch:cancel': undefined;
  'game:rematch': undefined;
  'chat:send': undefined;
  'push:subscribe': undefined;
}

// ---------------------------------------------------------------------------
// Typage Socket.IO (utilisé des deux côtés)
// ---------------------------------------------------------------------------

export type ClientToServerEvents = {
  [E in ClientEventName]: (payload: ClientPayload<E>, ack: (res: Ack<ClientAckData[E]>) => void) => void;
};

export interface ServerToClientEvents {
  /** Nouvel état de la partie (envoyé à chaque changement). */
  'game:state': (state: GameStateView) => void;
  /**
   * Positions que CE joueur a le droit de voir.
   * `full: true` = liste complète (remplace tout) ; sinon mise à jour partielle.
   */
  'pos:live': (payload: { full: boolean; positions: PositionView[] }) => void;
  /** Message de la radio d'équipe (uniquement aux joueurs du même canal). */
  'chat:message': (message: ChatMessage) => void;
  /** Historique de mon canal (à la connexion, ou quand je change de canal). */
  'chat:history': (messages: ChatMessage[]) => void;
  /** Événement ponctuel de la partie (prise, contestation…). */
  'game:event': (event: GameEvent) => void;
  /** Nouveau ping (chasseurs et spectateurs seulement). */
  'ping:snapshot': (ping: PingSnapshot) => void;
  /** Le joueur a été retiré de la partie (ex. la partie a été supprimée). */
  'game:closed': (reason: 'host_left' | 'expired') => void;
}
