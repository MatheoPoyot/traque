import type { ReactNode } from 'react';
import { MapContainer, TileLayer } from 'react-leaflet';
import type { LatLngExpression } from 'leaflet';
import 'leaflet/dist/leaflet.css';

/** Paris, utilisé seulement si on ne connaît aucune position. */
export const FALLBACK_CENTER: LatLngExpression = [48.8566, 2.3522];

/**
 * Carte de base : tuiles OpenStreetMap (gratuites).
 * ⚠️ L'attribution « © OpenStreetMap » est OBLIGATOIRE (conditions d'utilisation d'OSM).
 */
export function BaseMap({
  center,
  zoom = 16,
  className,
  children,
}: {
  center: LatLngExpression;
  zoom?: number;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <MapContainer center={center} zoom={zoom} zoomControl={false} className={className} attributionControl>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        maxZoom={19}
        // Demande les tuiles en CORS : le service worker peut alors les garder en cache proprement.
        crossOrigin
      />
      {children}
    </MapContainer>
  );
}
