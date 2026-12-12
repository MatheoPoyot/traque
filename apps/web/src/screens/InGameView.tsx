import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { GameStateView } from '@traque/shared';
import { CatchPanel, CatchPrompt } from '../components/CatchPanel';
import { HideoutMode } from '../components/HideoutMode';
import { RadioPanel } from '../components/RadioPanel';
import { ZoneAlert } from '../components/ZoneAlert';
import { APP } from '../config';
import { useCountdown } from '../hooks/useCountdown';
import { useLocationSharing } from '../hooks/useLocationSharing';
import { useWakeLock } from '../hooks/useWakeLock';
import { t } from '../i18n';
import { formatCountdown } from '../lib/format';
import { GameMap } from '../map/GameMap';
import { useGameStore } from '../store/gameStore';

/** Gros chiffres du temps restant (se met à jour tout seul). */
function Countdown({ endsAt, className, testId }: { endsAt: number | null; className?: string; testId?: string }) {
  const left = useCountdown(endsAt);
  return (
    <span className={className} data-testid={testId}>
      {endsAt ? formatCountdown(left) : '--:--'}
    </span>
  );
}

/** Bandeau « Ping ! » affiché quelques secondes à chaque nouveau ping. */
function usePingFlash(lastPingAt: number | null): boolean {
  const [flash, setFlash] = useState(false);
  const previous = useRef(lastPingAt);
  useEffect(() => {
    if (lastPingAt && lastPingAt !== previous.current) {
      setFlash(true);
      const id = setTimeout(() => setFlash(false), 5000);
      previous.current = lastPingAt;
      return () => clearTimeout(id);
    }
    previous.current = lastPingAt;
  }, [lastPingAt]);
  return flash;
}

/** Vue pendant la manche : carte plein écran + informations par-dessus. */
export function InGameView({ game }: { game: GameStateView }) {
  const me = game.players.find((p) => p.id === game.youId);
  const positions = useGameStore((s) => s.positions);
  const lastPing = useGameStore((s) => s.lastPing);
  const myFix = useGameStore((s) => s.myFix);
  const locationError = useGameStore((s) => s.locationError);
  const [recenter, setRecenter] = useState(0);
  const pingFlash = usePingFlash(game.lastPingAt);

  const playing = me?.status === 'active';
  useLocationSharing(playing);
  // Écran toujours allumé pendant la manche (sinon le GPS s'arrête).
  useWakeLock(true);

  // Mode cachette : on en sort automatiquement si quelque chose d'important arrive.
  const [hideout, setHideout] = useState(false);
  const claimedOnMe = game.pendingCatches.some((c) => c.targetId === game.youId);
  const mustWake = claimedOnMe || !!me?.outOfZoneSince || !playing;
  useEffect(() => {
    if (mustWake) setHideout(false);
  }, [mustWake]);

  const team = me?.team ?? 'runner';
  const teamColor = team === 'hunter' ? APP.colors.hunter : APP.colors.runner;
  const hunterWaiting = game.phase === 'headstart' && team === 'hunter';

  return (
    <main className="map-screen" style={{ '--tc': teamColor } as CSSProperties}>
      <GameMap game={game} positions={positions} ping={lastPing} me={myFix} recenterSignal={recenter} />

      <header className="hud">
        <div className="hud-card">
          <span className="hud-team">
            <span className="team-dot" />
            {t('game.youAre', { team: t(`team.${team}`) })}
          </span>
          <span className="hud-phase">
            {game.demo && <span className="demo-badge">{t('demo.badge')}</span>}
            {game.phase === 'headstart' ? t('game.phaseHeadstart') : t('game.phaseHunt')}
          </span>
        </div>
        <div className="hud-card hud-timer">
          <Countdown endsAt={game.phaseEndsAt} testId="hud-timer" />
        </div>
      </header>

      <div className="hud-alerts">
        {game.phase === 'hunt' && game.nextPingAt && (
          <div className="hud-chip" data-testid="next-ping">
            📡 {t('game.nextPing')} <Countdown endsAt={game.nextPingAt} className="hud-chip-time" />
          </div>
        )}
        {game.nextShrinkAt && (
          <div className="hud-chip" data-testid="next-shrink">
            ⭕ {t('game.nextShrink')} <Countdown endsAt={game.nextShrinkAt} className="hud-chip-time" />
          </div>
        )}
        {pingFlash && (
          <div className="alert alert-ping" role="status">
            📡 {team === 'hunter' ? t('game.pingHunter') : t('game.pingRunner')}
          </div>
        )}
        {me && <ZoneAlert game={game} me={me} fix={myFix} />}
        {me?.status === 'spectator' && <div className="alert">👀 {t('game.spectator')}</div>}
        {locationError && <div className="alert alert-warn">{t(`game.locationErrors.${locationError}`)}</div>}
        {!myFix && !locationError && playing && <div className="alert">{t('game.waitingGps')}</div>}
      </div>

      <button className="map-fab map-fab-bottom" onClick={() => setRecenter((n) => n + 1)} aria-label={t('game.recenter')}>
        ◎
      </button>

      {!mustWake && (
        <button className="map-fab hideout-fab" onClick={() => setHideout(true)} aria-label={t('hideout.button')} data-testid="hideout-fab">
          🌙
        </button>
      )}

      {/* Radio d'équipe (les chasseurs y ont accès même pendant l'attente). */}
      {me && <RadioPanel game={game} me={me} />}

      {/* Chasseurs : annoncer une prise. Fuyard visé : confirmer ou contester. */}
      {team === 'hunter' && playing && !hunterWaiting && <CatchPanel game={game} />}
      {team === 'runner' && playing && <CatchPrompt game={game} />}

      {/* Les chasseurs attendent pendant que les fuyards se cachent. */}
      {hunterWaiting && (
        <div className="wait-overlay">
          <p className="label">{t('game.phaseHeadstart')}</p>
          <h1 className="screen-title">{t('game.headstartHunter')}</h1>
          <Countdown endsAt={game.phaseEndsAt} className="countdown" />
          <p className="muted">{t('game.headstartHunterSub')}</p>
        </div>
      )}
      {hideout && <HideoutMode game={game} onExit={() => setHideout(false)} />}
    </main>
  );
}
