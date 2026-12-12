// ============================================================================
// Accès à la position GPS, isolé derrière une interface.
// ----------------------------------------------------------------------------
// Aujourd'hui : la géolocalisation du navigateur (BrowserLocationProvider).
// Plus tard : une version Capacitor (appli native) pourra suivre la position même
// écran verrouillé. Il suffira d'écrire une autre classe qui respecte cette
// interface et de la choisir dans `getLocationProvider()`, sans toucher au reste.
// ============================================================================

export interface LocationFix {
  lat: number;
  lng: number;
  /** Précision en mètres. */
  accuracy: number;
  /** Heure de la mesure (ms). */
  timestamp: number;
}

export type LocationErrorKind = 'denied' | 'unavailable' | 'timeout' | 'unsupported';

export interface LocationProvider {
  /** Suit la position en continu. Renvoie une fonction pour arrêter le suivi. */
  watch(onFix: (fix: LocationFix) => void, onError: (err: LocationErrorKind) => void): () => void;
  /** Une seule position (ex. pour centrer la carte). */
  getCurrent(): Promise<LocationFix>;
}
