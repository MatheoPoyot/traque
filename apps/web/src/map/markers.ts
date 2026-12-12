import L from 'leaflet';

// Marqueurs en HTML (divIcon) : pas d'images à charger, et on peut les styler en CSS.

const cache = new Map<string, L.DivIcon>();

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface PinOptions {
  avatar: string;
  color: string;
  name: string;
  /** Mon propre marqueur (anneau pulsé). */
  me?: boolean;
  /** Signal perdu / position ancienne : marqueur grisé. */
  stale?: boolean;
  /** Fuyard exposé (hors zone) : halo rouge. */
  exposed?: boolean;
}

export function playerIcon(o: PinOptions): L.DivIcon {
  const key = JSON.stringify(o);
  let icon = cache.get(key);
  if (!icon) {
    const classes = ['pin', o.me && 'pin-me', o.stale && 'pin-stale', o.exposed && 'pin-exposed'].filter(Boolean).join(' ');
    icon = L.divIcon({
      className: 'pin-wrap',
      html: `<div class="${classes}" style="--c:${o.color}"><span class="pin-avatar">${escapeHtml(o.avatar)}</span><span class="pin-name">${escapeHtml(o.name)}</span></div>`,
      iconSize: [44, 44],
      iconAnchor: [22, 22],
    });
    cache.set(key, icon);
  }
  return icon;
}
