// Règles du jeu partagées entre le client et le serveur.
// Le serveur reste la seule autorité : le client utilise ces fonctions
// uniquement pour afficher des indications (ex. « il manque un chasseur »).

export type Team = 'hunter' | 'runner';
export type TeamChoice = Team | 'random';

/** Nombre de joueurs autorisés dans une partie. */
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 50;

// ---------------------------------------------------------------------------
// Codes de partie
// ---------------------------------------------------------------------------

/**
 * Alphabet des codes de partie : on retire les caractères qui se confondent
 * à l'oral ou à l'écrit (0/O, 1/I/L). 31 caractères → ~887 millions de codes.
 */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export function generateGameCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Nettoie ce que tape l'utilisateur : passe en majuscules et retire tout caractère
 * qui ne peut pas faire partie d'un code (espaces, tirets, 0, O, 1, I, L…).
 */
export function normalizeGameCode(input: string): string {
  return input
    .toUpperCase()
    .split('')
    .filter((c) => CODE_ALPHABET.includes(c))
    .join('')
    .slice(0, CODE_LENGTH);
}

export function isValidGameCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}

// ---------------------------------------------------------------------------
// Équilibre des équipes
// ---------------------------------------------------------------------------

/** Au moins 1 chasseur par tranche de 10 joueurs (3 joueurs → 1, 11 joueurs → 2). */
export function minHunters(totalPlayers: number): number {
  return Math.max(1, Math.ceil(totalPlayers / 10));
}

/** Jamais plus de chasseurs que de fuyards → au maximum la moitié (arrondie en dessous). */
export function maxHunters(totalPlayers: number): number {
  return Math.floor(totalPlayers / 2);
}

/**
 * Nombre « idéal » de chasseurs, utilisé pour le choix « Aléatoire ».
 * On vise environ 1 chasseur pour 3 joueurs, en respectant les limites ci-dessus.
 */
export function idealHunters(totalPlayers: number): number {
  const target = Math.round(totalPlayers / 3);
  return Math.min(maxHunters(totalPlayers), Math.max(minHunters(totalPlayers), target));
}

/**
 * Choix « Aléatoire » : le serveur place le joueur dans l'équipe qui manque de monde.
 * `hunters` et `runners` = effectifs AVANT l'arrivée du joueur.
 */
export function pickTeamForRandom(hunters: number, runners: number): Team {
  const totalAfter = hunters + runners + 1;
  return hunters < idealHunters(totalAfter) ? 'hunter' : 'runner';
}

export type TeamProblem =
  | 'not_enough_players'
  | 'too_many_players'
  | 'not_enough_hunters'
  | 'too_many_hunters';

/** Liste des problèmes qui empêchent de lancer la partie (tableau vide = OK). */
export function teamProblems(hunters: number, runners: number): TeamProblem[] {
  const total = hunters + runners;
  const problems: TeamProblem[] = [];
  if (total < MIN_PLAYERS) problems.push('not_enough_players');
  if (total > MAX_PLAYERS) problems.push('too_many_players');
  if (hunters < minHunters(total)) problems.push('not_enough_hunters');
  if (hunters > runners) problems.push('too_many_hunters');
  return problems;
}

// ---------------------------------------------------------------------------
// Positions GPS : limites anti-triche et anti-erreurs
// ---------------------------------------------------------------------------

/** Une position au maximum toutes les 3 secondes par joueur. */
export const LOCATION_MIN_INTERVAL_MS = 3000;
/** Une position moins précise que 100 m est ignorée (GPS pas encore calé, intérieur…). */
export const LOCATION_MAX_ACCURACY_M = 100;
/**
 * « Téléportation » : un déplacement de plus de 150 m à plus de 12 m/s (~43 km/h,
 * plus vite qu'un sprinteur) est considéré comme une erreur GPS ou une triche.
 */
export const LOCATION_MAX_SPEED_MS = 12;
export const LOCATION_TELEPORT_MIN_JUMP_M = 150;
/** Pour le replay : on garde un point du trajet toutes les 10 secondes. */
export const TRACK_SAMPLE_MS = 10_000;

// ---------------------------------------------------------------------------
// Hors zone (en « minutes de jeu », pour suivre le temps accéléré des tests)
// ---------------------------------------------------------------------------

/** Un fuyard hors zone depuis 30 s devient visible en direct par les chasseurs. */
export const OUT_OF_ZONE_EXPOSE_MIN = 0.5;
/** Un fuyard hors zone depuis 2 min est attrapé automatiquement. */
export const OUT_OF_ZONE_CATCH_MIN = 2;

/**
 * Heures des rétrécissements de zone (en ms depuis le début de la chasse).
 * Un palier toutes les `intervalMin`, en s'arrêtant AVANT la fin de la manche.
 * Ex. : 45 min, un palier toutes les 10 min → à 10, 20, 30 et 40 min.
 */
export function shrinkOffsets(durationMin: number, intervalMin: number, minuteMs = 60_000): number[] {
  const out: number[] = [];
  for (let t = intervalMin; t < durationMin; t += intervalMin) out.push(t * minuteMs);
  return out;
}

/** Diamètre après le palier n°`step` (1 = premier), en réduisant d'autant à chaque palier. */
export function shrinkDiameter(startM: number, finalM: number, step: number, totalSteps: number): number {
  if (totalSteps <= 0) return startM;
  return Math.round(startM - ((startM - finalM) * step) / totalSteps);
}

// ---------------------------------------------------------------------------
// Prises
// ---------------------------------------------------------------------------

/** Sans réponse du fuyard au bout d'1 min, la prise annoncée est validée. */
export const CATCH_CONFIRM_MIN = 1;
/**
 * Après une contestation, le même chasseur doit attendre 20 s avant de
 * ré-annoncer la même personne (évite de « spammer » un fuyard).
 */
export const CATCH_RETRY_COOLDOWN_MIN = 1 / 3;
