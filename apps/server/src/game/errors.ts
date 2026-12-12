import type { ErrorCode } from '@traque/shared';

/**
 * Erreur « normale » du jeu (ex. partie introuvable). Elle est renvoyée telle quelle
 * au client, qui affiche le message français correspondant à son code.
 */
export class GameError extends Error {
  constructor(public readonly code: ErrorCode) {
    super(code);
    this.name = 'GameError';
  }
}
