import type { Team } from './rules';

// Messages rapides de la radio d'équipe : un appui suffit, même en courant.
// Seul l'identifiant circule sur le réseau ; le texte vient du fichier de langue
// (clé `radio.quick.<id>` dans fr.json), ce qui facilite la traduction.

export const QUICK_MESSAGES = {
  hunter: ['see_him', 'going_north', 'going_south', 'going_east', 'going_west', 'need_help', 'coming', 'searching_here'],
  runner: ['hunter_spotted', 'moving', 'hidden', 'need_help', 'stay_hidden', 'all_clear'],
} as const satisfies Record<Team, readonly string[]>;

export const ALL_QUICK_IDS = [...new Set([...QUICK_MESSAGES.hunter, ...QUICK_MESSAGES.runner])] as [string, ...string[]];

/** Canal de discussion : chaque équipe a le sien, les spectateurs aussi. */
export type ChatChannel = Team | 'spectator';

export interface ChatMessage {
  id: string;
  fromId: string;
  channel: ChatChannel;
  /** Texte libre… */
  text?: string;
  /** …ou message rapide (identifiant). */
  quick?: string;
  at: number;
}

/** Un message au maximum par seconde et par joueur. */
export const CHAT_MIN_INTERVAL_MS = 1000;
/** Nombre de messages gardés par canal (historique à la reconnexion). */
export const CHAT_HISTORY = 50;
export const CHAT_MAX_LENGTH = 200;
