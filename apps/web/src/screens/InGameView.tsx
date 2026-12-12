import { LocateFixed, Moon, Radar, Shrink } from 'lucide-react';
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
        <div className="hud-bar">
          <span className="hud-role">
            <span className="hud-team">
              <span className="team-dot" />
              {t('game.youAre', { team: t(`team.${team}`).toLowerCase() })}
            </span>
            <span className="hud-phase">
              {game.demo && <span className="demo-badge">{t('demo.badge')}</span>}
              {game.phase === 'headstart' ? t('game.phaseHeadstart') : t('game.phaseHunt')}
            </span>
          </span>
          <Countdown endsAt={game.phaseEndsAt} className="hud-time" testId="hud-timer" />
        </div>
        <div className="hud-chips">
          {game.phase === 'hunt' && game.nextPingAt && (
            <div className="hud-chip" data-testid="next-ping">
              <Radar aria-hidden size={18} strokeWidth={2.25} /> {t('game.nextPing')} <Countdown endsAt={game.nextPingAt} className="hud-chip-time" />
            </div>
          )}
          {game.nextShrinkAt && (
            <div className="hud-chip" data-testid="next-shrink">
              <Shrink aria-hidden size={18} strokeWidth={2.25} /> {t('game.nextShrink')} <Countdown endsAt={game.nextShrinkAt} className="hud-chip-time" />
            </div>
          )}
        </div>
      </header>

      <div className="hud-alerts">
        {pingFlash && (
          <div className="alert alert-ping" role="status">
            {team === 'hunter' ? t('game.pingHunter') : t('game.pingRunner')}
          </div>
        )}
        {me && <ZoneAlert game={game} me={me} fix={myFix} />}
        {me?.status === 'spectator' && <div className="alert">{t('game.spectator')}</div>}
        {locationError && <div className="alert alert-warn">{t(`game.locationErrors.${locationError}`)}</div>}
        {!myFix && !locationError && playing && <div className="alert">{t('game.waitingGps')}</div>}
      </div>

      {/* Dock du bas, à portée du pouce : radio, action principale, recentrer. */}
      <nav className="dock">
        {me && <RadioPanel game={game} me={me} />}
        <div className="dock-main">
          {/* Chasseurs : annoncer une prise. Fuyards : mode cachette. */}
          {team === 'hunter' && playing && !hunterWaiting && <CatchPanel game={game} />}
          {team === 'runner' && !mustWake && (
            <button className="btn btn-dark btn-block dock-action" onClick={() => setHideout(true)} data-testid="hideout-fab">
              <Moon aria-hidden size={22} strokeWidth={2.25} /> {t('hideout.button')}
            </button>
          )}
        </div>
        <button className="dock-btn" onClick={() => setRecenter((n) => n + 1)} aria-label={t('game.recenter')}>
          <LocateFixed aria-hidden size={26} strokeWidth={2.25} />
        </button>
      </nav>

      {/* Fuyard visé par une prise : confirmer ou contester. */}
      {team === 'runner' && playing && <CatchPrompt game={game} />}

      {/* Les chasseurs attendent pendant que les fuyards se cachent. */}
      {hunterWaiting && (
        <div className="wait-overlay">
          <p className="wait-kicker">{t('game.phaseHeadstart')}</p>
          <h1 className="screen-title">{t('game.headstartHunter')}</h1>
          <Countdown endsAt={game.phaseEndsAt} className="countdown" />
          <p className="muted">{t('game.headstartHunterSub')}</p>
        </div>
      )}
      {hideout && <HideoutMode game={game} onExit={() => setHideout(false)} />}
    </main>
  );
}
