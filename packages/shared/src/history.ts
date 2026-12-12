import type { LatLng } from './settings';
import type { Team } from './rules';

// Groupes d'amis, classement et replay (données enregistrées en base).

/** Groupe d'amis : le classement est calculé par groupe. */
export interface GroupRef {
  id: string;
  name: string;
}

export const GROUP_NAME_MAX = 30;

export type LeaderboardPeriod = 'all' | 'month';

export interface LeaderboardRow {
  name: string;
  color: string;
  avatar: string;
  points: number;
  games: number;
  wins: number;
  /** Vrai pour la ligne du joueur qui regarde. */
  isYou: boolean;
}

export interface RecentGame {
  resultId: string;
  endedAt: number;
  winner: 'hunters' | 'runners';
  playerCount: number;
  /** Le joueur qui regarde a participé (seuls les participants peuvent revoir la partie). */
  youPlayed: boolean;
  /** Le replay existe encore (il est effacé après 7 jours). */
  replayAvailable: boolean;
}

export interface LeaderboardView {
  group: GroupRef;
  period: LeaderboardPeriod;
  rows: LeaderboardRow[];
  recent: RecentGame[];
}

/** Durée de conservation des trajets (replay), en jours. */
export const REPLAY_KEEP_DAYS = 7;

export interface ReplayPlayer {
  id: string;
  name: string;
  color: string;
  avatar: string;
  /** Équipe au début de la manche. */
  team: Team;
  /** Heure de sa prise (ms), `null` s'il n'a pas été attrapé. */
  caughtAt: number | null;
  /** Un point toutes les ~10 s. */
  track: { lat: number; lng: number; at: number }[];
}

export interface ReplayData {
  resultId: string;
  groupName: string;
  startedAt: number;
  endedAt: number;
  winner: 'hunters' | 'runners';
  players: ReplayPlayer[];
  catches: { runnerId: string; by: string | 'zone'; at: number }[];
  /** Zone au fil du temps (une entrée à chaque rétrécissement). */
  zones: { at: number; center: LatLng; diameterM: number }[];
}
