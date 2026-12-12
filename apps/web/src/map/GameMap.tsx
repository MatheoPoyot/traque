import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Circle, Marker, Tooltip, useMap } from 'react-leaflet';
import type { GameStateView, PositionView } from '@traque/shared';
import { t } from '../i18n';
import type { LocationFix } from '../location';
import { formatAgo } from '../lib/format';
import { serverNow } from '../store/gameStore';
import { BaseMap, FALLBACK_CENTER } from './BaseMap';
import { playerIcon } from './markers';

/** Au-delà de 30 s sans nouvelle position, un coéquipier est affiché en grisé. */
const STALE_MS = 30_000;

/**
 * Cadrage de la carte : au début, on montre toute la zone (ou ma position s'il n'y a
 * pas de zone) ; ensuite, le bouton « Me recentrer » ramène la carte sur moi.
 */
function AutoCenter({
  me,
  zone,
  recenterSignal,
}: {
  me: LocationFix | null;
  zone: GameStateView['settings']['zone'];
  recenterSignal: number;
}) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    if (zone.enabled && zone.center) {
      done.current = true;
      map.fitBounds(L.latLng(zone.center.lat, zone.center.lng).toBounds(zone.diameterM), { padding: [24, 24] });
    } else if (me) {
      done.current = true;
      map.setView([me.lat, me.lng], 17);
    }
  }, [me, zone, map]);
  useEffect(() => {
    if (recenterSignal && me) map.flyTo([me.lat, me.lng], Math.max(map.getZoom(), 16), { duration: 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);
  return null;
}

export function GameMap({
  game,
  positions,
  me,
  recenterSignal,
}: {
  game: GameStateView;
  positions: Record<string, PositionView>;
  me: LocationFix | null;
  recenterSignal: number;
}) {
  const zone = game.settings.zone;
  const center: [number, number] = zone.center
    ? [zone.center.lat, zone.center.lng]
    : me
      ? [me.lat, me.lng]
      : (FALLBACK_CENTER as [number, number]);
  const now = serverNow();

  return (
    <BaseMap center={center} zoom={16} className="game-map">
      <AutoCenter me={me} zone={zone} recenterSignal={recenterSignal} />
      {zone.enabled && zone.center && (
        <Circle
          center={[zone.center.lat, zone.center.lng]}
          radius={zone.diameterM / 2}
          pathOptions={{ color: '#FF2D2D', weight: 4, fillOpacity: 0, interactive: false }}
        />
      )}

      {game.players.map((p) => {
        const isMe = p.id === game.youId;
        // Pour moi : la position GPS locale (plus réactive) ; pour les autres : celle du serveur.
        const pos = isMe && me ? { lat: me.lat, lng: me.lng, at: now } : positions[p.id];
        if (!pos) return null;
        const age = now - pos.at;
        const stale = !isMe && (p.signalLost === true || !p.connected || age > STALE_MS);
        const exposed = 'exposed' in pos && pos.exposed === true;
        return (
          <Marker
            key={p.id}
            position={[pos.lat, pos.lng]}
            icon={playerIcon({ avatar: p.avatar, color: p.color, name: isMe ? t('lobby.you') : p.name, me: isMe, stale, exposed })}
            zIndexOffset={isMe ? 1000 : 0}
          >
            {stale && (
              <Tooltip direction="bottom" offset={[0, 18]} permanent className="pin-tooltip">
                {p.signalLost ? t('game.signalLost') : t('game.ago', { time: formatAgo(age) })}
              </Tooltip>
            )}
          </Marker>
        );
      })}
    </BaseMap>
  );
}
