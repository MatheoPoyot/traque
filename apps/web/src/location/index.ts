import { BrowserLocationProvider } from './BrowserLocationProvider';
import type { LocationProvider } from './LocationProvider';

export type { LocationErrorKind, LocationFix, LocationProvider } from './LocationProvider';

let provider: LocationProvider | null = null;

/** Le fournisseur de position utilisé par toute l'appli (un seul endroit à changer pour Capacitor). */
export function getLocationProvider(): LocationProvider {
  provider ??= new BrowserLocationProvider();
  return provider;
}

/** Permet de remplacer le fournisseur (tests, démo, future version native). */
export function setLocationProvider(p: LocationProvider): void {
  provider = p;
}
