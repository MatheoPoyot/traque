import { LocateFixed } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Circle, useMap, useMapEvents } from 'react-leaflet';
import type { LatLng } from '@traque/shared';
import { t } from '../i18n';
import { getLocationProvider } from '../location';
import { BaseMap, FALLBACK_CENTER } from './BaseMap';

/** Écoute les appuis sur la carte : l'hôte touche la carte pour placer le centre de la zone. */
function ClickToPlace({ onPick }: { onPick: (c: LatLng) => void }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** Recentre la carte quand le centre change depuis l'extérieur (ex. bouton « Ma position »). */
function FollowCenter({ center }: { center: LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (center) map.panTo([center.lat, center.lng]);
  }, [center, map]);
  return null;
}

export function ZonePicker({
  center,
  diameterM,
  onChange,
}: {
  center: LatLng | null;
  diameterM: number;
  onChange: (c: LatLng) => void;
}) {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState(false);
  // Centre initial de la carte : la zone si elle existe, sinon Paris en attendant le GPS.
  const [initial] = useState(() => (center ? [center.lat, center.lng] : FALLBACK_CENTER) as [number, number]);

  const useMyPosition = async () => {
    setLocating(true);
    setError(false);
    try {
      const fix = await getLocationProvider().getCurrent();
      onChange({ lat: fix.lat, lng: fix.lng });
    } catch {
      setError(true);
    } finally {
      setLocating(false);
    }
  };

  // Pas encore de zone : on propose automatiquement la position de l'hôte.
  useEffect(() => {
    if (!center) void useMyPosition();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="zone-picker">
        <BaseMap center={initial} zoom={15} className="zone-picker-map">
          <ClickToPlace onPick={onChange} />
          <FollowCenter center={center} />
          {center && (
            <Circle
              center={[center.lat, center.lng]}
              radius={diameterM / 2}
              pathOptions={{ color: '#FF2E1F', weight: 3, fillColor: '#FF2E1F', fillOpacity: 0.12 }}
            />
          )}
        </BaseMap>
        <button type="button" className="map-fab" onClick={useMyPosition} disabled={locating} aria-label={t('settings.zoneUseMyPosition')}>
          {locating ? '…' : <LocateFixed aria-hidden size={22} />}
        </button>
      </div>
      <span className="small" style={{ color: center ? 'var(--muted)' : 'var(--warn)' }}>
        {center ? t('settings.zoneTapHint') : t('settings.zoneCenterMissing')}
      </span>
      {error && <span className="small" style={{ color: 'var(--warn)' }}>{t('settings.zoneLocateError')}</span>}
    </div>
  );
}
