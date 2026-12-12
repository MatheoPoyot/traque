import { useEffect, useState } from 'react';
import { serverNow } from '../store/gameStore';

/** Temps restant (ms) avant `endsAt` (heure du serveur), mis à jour 4 fois par seconde. */
export function useCountdown(endsAt: number | null): number {
  const [left, setLeft] = useState(() => (endsAt ? endsAt - serverNow() : 0));
  useEffect(() => {
    if (!endsAt) return;
    setLeft(endsAt - serverNow());
    const id = setInterval(() => setLeft(endsAt - serverNow()), 250);
    return () => clearInterval(id);
  }, [endsAt]);
  return left;
}

/** Heure du serveur, rafraîchie toutes les `everyMs` (pour afficher des âges : « il y a 2 min »). */
export function useServerNow(everyMs: number): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}
