import type { LocationErrorKind, LocationFix, LocationProvider } from './LocationProvider';

const toFix = (p: GeolocationPosition): LocationFix => ({
  lat: p.coords.latitude,
  lng: p.coords.longitude,
  accuracy: p.coords.accuracy,
  timestamp: p.timestamp,
});

const toKind = (e: GeolocationPositionError): LocationErrorKind =>
  e.code === e.PERMISSION_DENIED ? 'denied' : e.code === e.TIMEOUT ? 'timeout' : 'unavailable';

/** Géolocalisation standard du navigateur (fonctionne seulement en HTTPS et écran allumé). */
export class BrowserLocationProvider implements LocationProvider {
  watch(onFix: (fix: LocationFix) => void, onError: (err: LocationErrorKind) => void): () => void {
    if (!('geolocation' in navigator)) {
      onError('unsupported');
      return () => {};
    }
    const id = navigator.geolocation.watchPosition(
      (p) => onFix(toFix(p)),
      (e) => onError(toKind(e)),
      // enableHighAccuracy : utilise le vrai GPS (plus précis, consomme un peu plus).
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }

  getCurrent(): Promise<LocationFix> {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) return reject('unsupported' satisfies LocationErrorKind);
      navigator.geolocation.getCurrentPosition(
        (p) => resolve(toFix(p)),
        (e) => reject(toKind(e)),
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 },
      );
    });
  }
}
