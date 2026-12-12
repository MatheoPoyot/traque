import { useEffect } from 'react';
import { LOCATION_MAX_ACCURACY_M, LOCATION_MIN_INTERVAL_MS } from '@traque/shared';
import { getLocationProvider, type LocationFix } from '../location';
import { call, socket } from '../net/socket';
import { useGameStore } from '../store/gameStore';

/**
 * Partage la position du joueur avec le serveur pendant la manche.
 *
 *  - Le GPS est suivi en continu, mais on n'envoie qu'une position toutes les 3 s
 *    (la plus récente) : inutile de surcharger le réseau ni la batterie.
 *  - Quand l'appli passe en arrière-plan (écran verrouillé, autre appli), le navigateur
 *    coupe le GPS : on prévient le serveur pour que les coéquipiers voient « signal perdu ».
 *  - Au retour, la position est envoyée immédiatement.
 */
export function useLocationSharing(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const store = useGameStore.getState();
    let latest: LocationFix | null = null;
    let lastSentAt = 0;
    let lastSentFix: LocationFix | null = null;
    let sending = false;

    const trySend = async (force = false) => {
      if (!latest || sending || !socket.connected) return;
      if (latest === lastSentFix) return; // rien de nouveau
      if (!force && Date.now() - lastSentAt < LOCATION_MIN_INTERVAL_MS) return;
      // Inutile d'envoyer une position que le serveur refusera (trop imprécise).
      if (latest.accuracy > LOCATION_MAX_ACCURACY_M) return;
      sending = true;
      const fix = latest;
      lastSentAt = Date.now();
      await call('loc:update', { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy }, 5000);
      lastSentFix = fix;
      sending = false;
    };

    const stopWatching = getLocationProvider().watch(
      (fix) => {
        latest = fix;
        store.setMyFix(fix);
        store.setLocationError(null);
        void trySend();
      },
      (err) => store.setLocationError(err),
    );
    // Filet de sécurité : si le GPS ne renvoie rien de neuf pendant un moment,
    // on renvoie quand même la dernière position connue dès que possible.
    const timer = setInterval(() => void trySend(), 1000);

    const onVisibility = () => {
      const background = document.visibilityState === 'hidden';
      void call('loc:background', { background });
      if (!background) {
        lastSentFix = null; // force un nouvel envoi
        // Petit délai : le serveur refuse 2 positions à moins de 3 s d'intervalle.
        setTimeout(() => void trySend(true), Math.max(0, LOCATION_MIN_INTERVAL_MS - (Date.now() - lastSentAt)));
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    // À la reconnexion réseau, on renvoie la position tout de suite.
    const onConnect = () => {
      lastSentFix = null;
      void trySend(true);
    };
    socket.on('connect', onConnect);

    return () => {
      stopWatching();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      socket.off('connect', onConnect);
    };
  }, [active]);
}
