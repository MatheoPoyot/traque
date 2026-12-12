import {
  LOCATION_MAX_ACCURACY_M,
  LOCATION_MAX_SPEED_MS,
  LOCATION_MIN_INTERVAL_MS,
  LOCATION_TELEPORT_MIN_JUMP_M,
  distanceMeters,
} from '@traque/shared';

export interface Fix {
  lat: number;
  lng: number;
  accuracy: number;
  /** Heure de RÉCEPTION par le serveur (on ne fait pas confiance à l'heure du téléphone). */
  at: number;
}

export type FixVerdict = 'ok' | 'too_soon' | 'inaccurate' | 'teleport';

/** Petite tolérance pour les messages qui arrivent un peu en avance (gigue réseau). */
export const INTERVAL_TOLERANCE_MS = 250;

/**
 * Décide si une nouvelle position GPS est acceptable, par rapport à la précédente.
 * Fonction pure (sans effet de bord) : facile à tester.
 */
export function checkFix(next: Fix, previous: Fix | undefined): FixVerdict {
  if (next.accuracy > LOCATION_MAX_ACCURACY_M) return 'inaccurate';
  if (!previous) return 'ok';
  const dt = next.at - previous.at;
  if (dt < LOCATION_MIN_INTERVAL_MS - INTERVAL_TOLERANCE_MS) return 'too_soon';
  const jump = distanceMeters(previous, next);
  // On n'applique la règle de vitesse qu'aux grands sauts : les petits écarts
  // sont souvent de simples imprécisions du GPS.
  if (jump > LOCATION_TELEPORT_MIN_JUMP_M && jump / (dt / 1000) > LOCATION_MAX_SPEED_MS) return 'teleport';
  return 'ok';
}
