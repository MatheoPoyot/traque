import { useState, type CSSProperties } from 'react';
import { isInsideCircle, type GameStateView } from '@traque/shared';
import { APP } from '../config';
import { useCountdown } from '../hooks/useCountdown';
import { useLocationSharing } from '../hooks/useLocationSharing';
import { t } from '../i18n';
import { formatCountdown } from '../lib/format';
import { GameMap } from '../map/GameMap';
import { useGameStore } from '../store/gameStore';

/** Vue pendant la manche : carte plein écran + informations par-dessus. */
export function InGameView({ game }: { game: GameStateView }) {
  const me = game.players.find((p) => p.id === game.youId);
  const positions = useGameStore((s) => s.positions);
  const myFix = useGameStore((s) => s.myFix);
  const locationError = useGameStore((s) => s.locationError);
  const left = useCountdown(game.phaseEndsAt);
  const [recenter, setRecenter] = useState(0);

  const playing = me?.status === 'active';
  useLocationSharing(playing);

  const team = me?.team ?? 'runner';
  const teamColor = team === 'hunter' ? APP.colors.hunter : APP.colors.runner;
  const zone = game.settings.zone;
  // Indication locale seulement : c'est le serveur qui décidera des conséquences (étape 4).
  const outOfZone = playing && zone.enabled && zone.center && myFix && !isInsideCircle(myFix, zone.center, zone.diameterM);
  const hunterWaiting = game.phase === 'headstart' && team === 'hunter';

  return (
    <main className="map-screen" style={{ '--tc': teamColor } as CSSProperties}>
      <GameMap game={game} positions={positions} me={myFix} recenterSignal={recenter} />

      <header className="hud">
        <div className="hud-card">
          <span className="hud-team">
            <span className="team-dot" />
            {t('game.youAre', { team: t(`team.${team}`) })}
          </span>
          <span className="hud-phase">{game.phase === 'headstart' ? t('game.phaseHeadstart') : t('game.phaseHunt')}</span>
        </div>
        <div className="hud-card hud-timer" data-testid="hud-timer">
          {game.phaseEndsAt ? formatCountdown(left) : '--:--'}
        </div>
      </header>

      <div className="hud-alerts">
        {outOfZone && <div className="alert alert-danger">⚠️ {t('game.outOfZone')}</div>}
        {locationError && <div className="alert alert-warn">{t(`game.locationErrors.${locationError}`)}</div>}
        {!myFix && !locationError && playing && <div className="alert">{t('game.waitingGps')}</div>}
      </div>

      <button className="map-fab map-fab-bottom" onClick={() => setRecenter((n) => n + 1)} aria-label={t('game.recenter')}>
        ◎
      </button>

      {/* Les chasseurs attendent pendant que les fuyards se cachent. */}
      {hunterWaiting && (
        <div className="wait-overlay">
          <p className="label">{t('game.phaseHeadstart')}</p>
          <h1 className="screen-title">{t('game.headstartHunter')}</h1>
          <div className="countdown">{formatCountdown(left)}</div>
          <p className="muted">{t('game.headstartHunterSub')}</p>
        </div>
      )}
    </main>
  );
}
