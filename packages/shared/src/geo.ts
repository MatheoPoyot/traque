import turfDistance from '@turf/distance';
import { point } from '@turf/helpers';
import type { LatLng } from './settings';

// Calculs de géométrie avec Turf.js. Ces fonctions servent au serveur (qui décide)
// et au client (qui affiche seulement des indications, ex. « tu es hors zone »).

/** Distance en mètres entre deux points GPS. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  // Turf attend [longitude, latitude] (dans cet ordre !).
  return turfDistance(point([a.lng, a.lat]), point([b.lng, b.lat]), { units: 'meters' });
}

/** Le point est-il dans le cercle (centre + diamètre en mètres) ? */
export function isInsideCircle(pos: LatLng, center: LatLng, diameterM: number): boolean {
  return distanceMeters(pos, center) <= diameterM / 2;
}
