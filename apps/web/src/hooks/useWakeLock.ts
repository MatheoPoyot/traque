import { useEffect } from 'react';

/**
 * Garde l'écran allumé pendant la manche (Screen Wake Lock).
 * Indispensable : écran éteint, le navigateur coupe le GPS et le joueur « disparaît ».
 * Le navigateur relâche le verrou quand l'appli passe en arrière-plan :
 * on le redemande à chaque retour au premier plan.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        // Refusé (batterie faible, navigateur…) : tant pis, le mode cachette reste conseillé.
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}
