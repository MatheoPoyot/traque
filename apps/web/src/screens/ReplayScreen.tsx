import { ChevronLeft, Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router';
import L from 'leaflet';
import { Circle, Marker, Polyline, useMap } from 'react-leaflet';
import type { ReplayData, ReplayPlayer } from '@traque/shared';
import { APP } from '../config';
import { t } from '../i18n';
import { formatCountdown } from '../lib/format';
import { BaseMap, FALLBACK_CENTER } from '../map/BaseMap';
import { playerIcon } from '../map/markers';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';

/** Position d'un joueur à l'instant `at`, en interpolant entre deux points du trajet. */
function positionAt(p: ReplayPlayer, at: number): [number, number] | null {
  const tr = p.track;
  if (!tr.length) return null;
  // Avant son premier point : on le montre à sa première position connue.
  if (at < tr[0]!.at) return [tr[0]!.lat, tr[0]!.lng];
  for (let i = tr.length - 1; i >= 0; i--) {
    const a = tr[i]!;
    if (a.at <= at) {
      const b = tr[i + 1];
      if (!b) return [a.lat, a.lng];
      const f = (at - a.at) / (b.at - a.at);
      return [a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f];
    }
  }
  return null;
}

/** Cadre la carte sur la zone de départ (ou sur les trajets). */
function FitReplay({ data }: { data: ReplayData }) {
  const map = useMap();
  useEffect(() => {
    const z = data.zones[0];
    const points = data.players.flatMap((p) => p.track.map((q) => [q.lat, q.lng] as [number, number]));
    if (z) map.fitBounds(L.latLng(z.center.lat, z.center.lng).toBounds(z.diameterM), { padding: [16, 16] });
    else if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [24, 24] });
  }, [map, data]);
  return null;
}

const SPEEDS = [10, 30, 60];

/**
 * Replay simplifié : les trajets de chacun sur la carte, avec une barre de temps.
 * (Données envoyées seulement aux joueurs de la partie, et effacées au bout de 7 jours.)
 */
export function ReplayScreen() {
  const navigate = useNavigate();
  const { id } = useParams();
  const sessionReady = useGameStore((s) => s.sessionReady);
  const [data, setData] = useState<ReplayData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(30);

  useEffect(() => {
    if (!sessionReady || !id) return;
    void call('replay:get', { resultId: id }).then((res) => {
      if (res.ok) {
        setData(res.data);
        setTime(res.data.startedAt);
      } else setError(res.error === 'not_allowed' ? 'forbidden' : 'gone');
    });
  }, [sessionReady, id]);

  // Lecture : `speed` secondes de partie par seconde réelle.
  useEffect(() => {
    if (!playing || !data) return;
    const tick = setInterval(() => {
      setTime((tm) => {
        const next = tm + speed * 100;
        if (next >= data.endedAt) {
          setPlaying(false);
          return data.endedAt;
        }
        return next;
      });
    }, 100);
    return () => clearInterval(tick);
  }, [playing, speed, data]);

  const names = useMemo(() => new Map(data?.players.map((p) => [p.id, p.name]) ?? []), [data]);

  if (!data) {
    return (
      <main className="screen">
        <div className="screen-header">
          <button className="btn btn-icon" onClick={() => navigate(-1)} aria-label={t('common.back')}>
            <ChevronLeft aria-hidden size={26} strokeWidth={2.5} />
          </button>
          <h1 className="screen-title">{t('replay.title')}</h1>
        </div>
        <p className="muted">{error ? t(`replay.${error}`) : t('replay.loading')}</p>
      </main>
    );
  }

  const zone = [...data.zones].reverse().find((z) => z.at <= time) ?? data.zones[0];
  const recentCatches = data.catches.filter((c) => c.at <= time && time - c.at < 60_000);

  return (
    <main className="map-screen" data-testid="replay">
      <BaseMap center={FALLBACK_CENTER} className="game-map">
        <FitReplay data={data} />
        {zone && (
          <Circle
            center={[zone.center.lat, zone.center.lng]}
            radius={zone.diameterM / 2}
            pathOptions={{ color: APP.colors.primary, weight: 3, fill: false }}
          />
        )}
        {data.players.map((p) => {
          // Trajet parcouru jusqu'à l'instant affiché.
          const done = p.track.filter((q) => q.at <= time).map((q) => [q.lat, q.lng] as [number, number]);
          const pos = positionAt(p, Math.min(time, p.caughtAt ?? Infinity));
          const teamColor = p.team === 'hunter' ? APP.colors.hunter : APP.colors.runner;
          return (
            <div key={p.id}>
              {done.length > 1 && <Polyline positions={done} pathOptions={{ color: teamColor, weight: 3, opacity: 0.7 }} />}
              {pos && (
                <Marker
                  position={pos}
                  icon={playerIcon({
                    avatar: p.avatar,
                    color: p.color,
                    name: p.name,
                    stale: p.caughtAt !== null && p.caughtAt <= time,
                  })}
                />
              )}
            </div>
          );
        })}
      </BaseMap>

      <header className="hud">
        <div className="hud-bar">
          <button className="btn btn-ghost" style={{ minHeight: 48, borderRadius: 0 }} onClick={() => navigate(-1)} aria-label={t('common.back')}>
            <ChevronLeft aria-hidden size={26} strokeWidth={2.5} />
          </button>
          <span className="hud-role">
            <span className="hud-team">{t('replay.title')}</span>
            <span className="hud-phase">{data.groupName}</span>
          </span>
          <span className="hud-time" data-testid="replay-time">
            {formatCountdown(time - data.startedAt)}
          </span>
        </div>
      </header>

      <div className="hud-alerts">
        {recentCatches.map((c, i) => (
          <div key={i} className="alert">
            {t('replay.caught', { runner: names.get(c.runnerId) ?? '?' })}
          </div>
        ))}
      </div>

      <div className="replay-controls" style={{ '--tc': APP.colors.primary } as CSSProperties}>
        <input
          type="range"
          min={data.startedAt}
          max={data.endedAt}
          step={1000}
          value={time}
          onChange={(e) => setTime(Number(e.target.value))}
          aria-label={t('replay.title')}
        />
        <div className="row" style={{ gap: 8 }}>
          <button
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={() => {
              if (time >= data.endedAt) setTime(data.startedAt);
              setPlaying(!playing);
            }}
          >
            {playing ? <Pause aria-hidden size={20} /> : <Play aria-hidden size={20} />}
            {playing ? t('replay.pause') : t('replay.play')}
          </button>
          <div className="segmented" style={{ flex: 1 }} aria-label={t('replay.speed')}>
            {SPEEDS.map((s) => (
              <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)}>
                ×{s}
              </button>
            ))}
          </div>
        </div>
        <p className="muted small" style={{ margin: 0 }}>{t('replay.privacy')}</p>
      </div>
    </main>
  );
}
