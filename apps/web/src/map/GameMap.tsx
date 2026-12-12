import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Circle, Marker, Polygon, Tooltip, useMap } from 'react-leaflet';
import { circlePolygon, type Circle as Zone, type GameStateView, type PingSnapshot, type PositionView } from '@traque/shared';
import { t } from '../i18n';
import type { LocationFix } from '../location';
import { formatAgo } from '../lib/format';
import { useServerNow } from '../hooks/useCountdown';
import { BaseMap, FALLBACK_CENTER } from './BaseMap';
import { pingIcon, playerIcon } from './markers';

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
  zone: Zone | null;
  recenterSignal: number;
}) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    if (zone) {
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

/**
 * Assombrit tout ce qui est HORS de la zone : un grand rectangle percé d'un trou
 * circulaire (la zone). Ça rend la limite évidente d'un coup d'œil, même en courant.
 */
function OutsideMask({ zone }: { zone: Zone }) {
  const { lat, lng } = zone.center;
  const outer: [number, number][] = [
    [lat - 1, lng - 1.5],
    [lat - 1, lng + 1.5],
    [lat + 1, lng + 1.5],
    [lat + 1, lng - 1.5],
  ];
  const hole = circlePolygon(zone.center, zone.diameterM).map((p) => [p.lat, p.lng] as [number, number]);
  return (
    <Polygon
      positions={[outer, hole]}
      pathOptions={{ stroke: false, fillColor: '#121417', fillOpacity: 0.35, interactive: false }}
    />
  );
}

export function GameMap({
  game,
  positions,
  ping,
  me,
  recenterSignal,
}: {
  game: GameStateView;
  positions: Record<string, PositionView>;
  /** Dernier ping (reçu seulement par les chasseurs et spectateurs). */
  ping: PingSnapshot | null;
  me: LocationFix | null;
  recenterSignal: number;
}) {
  const zone = game.zone;
  const center: [number, number] = zone
    ? [zone.center.lat, zone.center.lng]
    : me
      ? [me.lat, me.lng]
      : (FALLBACK_CENTER as [number, number]);
  // Rafraîchi toutes les 5 s : suffisant pour les âges affichés (« il y a 2 min »).
  const now = useServerNow(5000);
  // Un ping s'estompe sur 2 intervalles de ping (minimum 35 % d'opacité).
  const fadeMs = (game.settings.pingIntervalMin ?? 5) * game.minuteMs * 2;
  const playersById = new Map(game.players.map((p) => [p.id, p]));

  return (
    <BaseMap center={center} zoom={16} className="game-map">
      <AutoCenter me={me} zone={zone} recenterSignal={recenterSignal} />
      {zone && <OutsideMask zone={zone} />}
      {zone && (
        <Circle
          center={[zone.center.lat, zone.center.lng]}
          radius={zone.diameterM / 2}
          pathOptions={{ color: '#FF2E1F', weight: 4, fillOpacity: 0, interactive: false }}
        />
      )}
      {/* Prochaine zone : cercle blanc en pointillés, annoncé avant le rétrécissement. */}
      {game.nextZone && (
        <Circle
          center={[game.nextZone.center.lat, game.nextZone.center.lng]}
          radius={game.nextZone.diameterM / 2}
          pathOptions={{ color: '#121417', weight: 3, dashArray: '10 10', fillOpacity: 0, interactive: false }}
        />
      )}

      {ping?.positions.map((pos) => {
        const p = playersById.get(pos.id);
        // Inutile d'afficher le ping d'un fuyard qu'on voit déjà en direct.
        if (!p || positions[pos.id]) return null;
        const age = now - pos.at;
        return (
          <Marker
            key={`ping-${pos.id}`}
            position={[pos.lat, pos.lng]}
            icon={pingIcon({
              avatar: p.avatar,
              color: p.color,
              name: p.name,
              ageLabel: age < 10_000 ? t('game.justNow') : t('game.ago', { time: formatAgo(age) }),
              opacity: Math.max(0.35, 1 - age / fadeMs),
            })}
          />
        );
      })}

      {game.players.map((p) => {
        const isMe = p.id === game.youId;
        // Pour moi : la position GPS locale (plus réactive) ; pour les autres : celle du serveur.
        const pos = isMe && me ? { lat: me.lat, lng: me.lng, at: now } : positions[p.id];
        if (!pos) return null;
        const age = now - pos.at;
        const stale = !isMe && (p.signalLost === true || !p.connected || age > STALE_MS);
        const exposed = 'exposed' in pos && pos.exposed === true;
        const out = !isMe && p.outOfZoneSince !== null;
        return (
          <Marker
            key={p.id}
            position={[pos.lat, pos.lng]}
            icon={playerIcon({ avatar: p.avatar, color: p.color, name: isMe ? t('lobby.you') : p.name, me: isMe, stale, exposed })}
            zIndexOffset={isMe ? 1000 : 0}
          >
            {(stale || out) && (
              <Tooltip direction="bottom" offset={[0, 18]} permanent className={`pin-tooltip ${out ? 'pin-tooltip-danger' : ''}`}>
                {out
                  ? t('game.teammateOut')
                  : p.signalLost
                    ? t('game.signalLost')
                    : t('game.ago', { time: formatAgo(age) })}
              </Tooltip>
            )}
          </Marker>
        );
      })}
    </BaseMap>
  );
}
