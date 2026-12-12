// Espace insécable (\u00A0) : « 840 m » ne sera jamais coupé en fin de ligne.
const NBSP = '\u00A0';

/** 45 → « 45 min », 90 → « 1 h 30 », 120 → « 2 h ». */
export function formatMinutes(min: number): string {
  if (min < 60) return `${min}${NBSP}min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}${NBSP}h${NBSP}${String(m).padStart(2, '0')}` : `${h}${NBSP}h`;
}

/** 840 → « 840 m », 1200 → « 1,2 km ». */
export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)}${NBSP}m`;
  return `${(m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}${NBSP}km`;
}

/** 125000 ms → « 2:05 » ; au-delà d'une heure → « 1:02:05 ». */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/** Âge lisible : « 12 s », « 3 min », « 1 h ». */
export function formatAgo(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}${NBSP}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}${NBSP}min`;
  return `${Math.round(m / 60)}${NBSP}h`;
}
