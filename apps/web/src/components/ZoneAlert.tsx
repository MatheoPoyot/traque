import { isInsideCircle, type GameStateView, type PublicPlayer } from '@traque/shared';
import { useCountdown } from '../hooks/useCountdown';
import { t } from '../i18n';
import { formatCountdown } from '../lib/format';
import type { LocationFix } from '../location';

/**
 * Alerte « hors zone » pour un fuyard. Le SERVEUR décide (il nous envoie depuis quand
 * on est dehors) ; en attendant sa réponse, on se base sur le GPS local pour avertir
 * tout de suite.
 */
export function ZoneAlert({ game, me, fix }: { game: GameStateView; me: PublicPlayer; fix: LocationFix | null }) {
  const since = me.outOfZoneSince;
  const exposeAt = since !== null ? since + game.outOfZoneExposeMs : null;
  const catchAt = since !== null ? since + game.outOfZoneCatchMs : null;
  const toExpose = useCountdown(exposeAt);
  const toCatch = useCountdown(catchAt);

  if (me.status !== 'active' || !game.zone) return null;
  const locallyOut = fix !== null && !isInsideCircle(fix, game.zone.center, game.zone.diameterM);

  if (me.team === 'hunter') {
    // Pas de pénalité pour les chasseurs, juste une information.
    return locallyOut ? <div className="alert">{t('game.hunterOut')}</div> : null;
  }
  if (since === null) {
    return locallyOut ? <div className="alert alert-danger">⚠️ {t('game.outOfZone')}</div> : null;
  }
  if (toExpose > 0) {
    return (
      <div className="alert alert-danger" data-testid="zone-alert">
        ⚠️ {t('game.outVisibleIn', { time: formatCountdown(toExpose) })}
      </div>
    );
  }
  return (
    <div className="alert alert-danger alert-strong" data-testid="zone-alert">
      👁 {t('game.outCaughtIn', { time: formatCountdown(toCatch) })}
    </div>
  );
}
