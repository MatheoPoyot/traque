import type { PlayerScore } from './events';
import type { Team } from './rules';

// ===========================================================================
// CALCUL DES POINTS
// ---------------------------------------------------------------------------
//  Fuyards  : +1 toutes les 3 min passées libres (pendant la chasse),
//             +10 s'ils n'ont jamais été attrapés.
//  Chasseurs: +3 par prise,
//             +10 (pour chaque chasseur) si toute l'équipe des fuyards est éliminée.
// Un fuyard attrapé qui rejoint les chasseurs garde ses points de fuyard et peut
// ensuite marquer des points de chasseur.
// ===========================================================================

export const POINTS = {
  survivalEveryMin: 3,
  survival: 1,
  neverCaught: 10,
  perCatch: 3,
  allCaughtBonus: 10,
} as const;

export interface ScoringPlayer {
  id: string;
  /** Équipe au début de la manche. */
  startTeam: Team;
  /** Équipe à la fin (différente si attrapé en mode « rejoint les chasseurs »). */
  endTeam: Team;
}

export interface ScoringInput {
  players: ScoringPlayer[];
  catches: { runnerId: string; by: string; at: number }[];
  huntStartedAt: number;
  endedAt: number;
  allRunnersCaught: boolean;
  /** Durée d'une minute de jeu (ms). */
  minuteMs: number;
}

export function computeScores(input: ScoringInput): PlayerScore[] {
  const period = POINTS.survivalEveryMin * input.minuteMs;
  const caughtAt = new Map(input.catches.map((c) => [c.runnerId, c.at]));

  const scores = input.players.map((p): PlayerScore => {
    let survival = 0;
    let neverCaught = 0;
    if (p.startTeam === 'runner') {
      // Temps passé libre PENDANT la chasse (l'avance ne compte pas).
      const freeUntil = Math.min(caughtAt.get(p.id) ?? input.endedAt, input.endedAt);
      const freeMs = Math.max(0, freeUntil - input.huntStartedAt);
      survival = Math.floor(freeMs / period) * POINTS.survival;
      if (!caughtAt.has(p.id)) neverCaught = POINTS.neverCaught;
    }
    const catches = input.catches.filter((c) => c.by === p.id).length * POINTS.perCatch;
    const teamBonus = input.allRunnersCaught && p.endTeam === 'hunter' ? POINTS.allCaughtBonus : 0;
    return { playerId: p.id, total: survival + neverCaught + catches + teamBonus, survival, neverCaught, catches, teamBonus };
  });

  return scores.sort((a, b) => b.total - a.total);
}
