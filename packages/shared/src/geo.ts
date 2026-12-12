import turfCircle from '@turf/circle';
import turfDestination from '@turf/destination';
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

/** Point situé à `distanceM` mètres de `from`, dans la direction `bearingDeg` (0 = nord, 90 = est). */
export function destinationPoint(from: LatLng, distanceM: number, bearingDeg: number): LatLng {
  const [lng, lat] = turfDestination(point([from.lng, from.lat]), distanceM, bearingDeg, { units: 'meters' })
    .geometry.coordinates as [number, number];
  return { lat, lng };
}

/** Cercle approché par un polygone (liste de points), pour le dessiner sur la carte. */
export function circlePolygon(center: LatLng, diameterM: number, steps = 64): LatLng[] {
  const ring = turfCircle(point([center.lng, center.lat]), diameterM / 2, { units: 'meters', steps }).geometry
    .coordinates[0] as [number, number][];
  return ring.map(([lng, lat]) => ({ lat, lng }));
}

/** Zone circulaire : centre + diamètre en mètres. */
export interface Circle {
  center: LatLng;
  diameterM: number;
}
