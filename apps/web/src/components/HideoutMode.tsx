import { useEffect, useRef, useState } from 'react';
import type { GameStateView } from '@traque/shared';
import { useCountdown } from '../hooks/useCountdown';
import { t } from '../i18n';
import { formatCountdown } from '../lib/format';

/** Durée de l'appui long pour sortir du mode cachette (évite les sorties par erreur dans la poche). */
export const HIDEOUT_EXIT_MS = 1500;

/**
 * Mode cachette : écran presque noir par-dessus la carte.
 *  - l'appli reste au premier plan et l'écran allumé → le GPS continue de fonctionner ;
 *  - l'écran ne trahit pas la cachette (pas de lumière) et consomme très peu (écrans OLED) ;
 *  - on en sort par un appui long ; l'appli en sort toute seule si quelque chose d'important arrive.
 */
export function HideoutMode({ game, onExit }: { game: GameStateView; onExit: () => void }) {
  const left = useCountdown(game.phaseEndsAt);
  const [pressing, setPressing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const start = () => {
    setPressing(true);
    timer.current = setTimeout(onExit, HIDEOUT_EXIT_MS);
  };
  const stop = () => {
    setPressing(false);
    if (timer.current) clearTimeout(timer.current);
  };
  useEffect(() => stop, []);

  return (
    <div
      className="hideout"
      data-testid="hideout"
      role="button"
      aria-label={t('hideout.exitHint')}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="hideout-content">
        <span className="hideout-time">{game.phaseEndsAt ? formatCountdown(left) : ''}</span>
        <span className="hideout-label">🌙 {t('hideout.title')}</span>
        <div className={`hideout-ring${pressing ? ' pressing' : ''}`} style={{ animationDuration: `${HIDEOUT_EXIT_MS}ms` }} />
        <span className="hideout-hint">{t('hideout.exitHint')}</span>
      </div>
    </div>
  );
}
