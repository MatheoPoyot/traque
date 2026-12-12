import { useEffect, useRef } from 'react';
import type { GameStateView } from '@traque/shared';
import { toast } from '../components/toast';
import { t } from '../i18n';
import { alertFor, type AlertKind } from '../lib/alerts';
import { serverNow } from '../store/gameStore';

/**
 * Déclenche les alertes (vibration / son) quand quelque chose d'important arrive :
 * début de chasse, ping, zone qui va rétrécir, sortie de zone, prise…
 * On compare l'état reçu avec le précédent pour ne vibrer qu'une fois par événement.
 */
export function useGameAlerts(game: GameStateView): void {
  const prev = useRef<GameStateView | null>(null);
  const warnedShrink = useRef<number | null>(null);
  const me = game.players.find((p) => p.id === game.youId);
  const team = me?.team;

  useEffect(() => {
    const before = prev.current;
    prev.current = game;
    if (!before || before.code !== game.code || !me) return;
    const was = before.players.find((p) => p.id === game.youId);
    const fire = (kind: AlertKind) => alertFor(kind, team);

    if (before.phase === 'headstart' && game.phase === 'hunt') fire('start');
    else if (before.phase !== 'ended' && game.phase === 'ended') fire('ended');
    else if (game.lastPingAt && game.lastPingAt !== before.lastPingAt) fire('ping');

    if (was?.status === 'active' && me.status === 'spectator') fire('caught');
    if (me.outOfZoneSince && !was?.outOfZoneSince) fire('outOfZone');

    const claimOnMe = (g: GameStateView) => g.pendingCatches.some((c) => c.targetId === g.youId);
    if (claimOnMe(game) && !claimOnMe(before)) fire('catchClaim');
  }, [game, me, team]);

  // Préavis : 30 s avant chaque rétrécissement de la zone.
  useEffect(() => {
    const at = game.nextShrinkAt;
    if (!at || game.phase !== 'hunt') return;
    const warnIn = at - game.outOfZoneExposeMs - serverNow();
    const id = setTimeout(
      () => {
        if (warnedShrink.current === at) return;
        warnedShrink.current = at;
        alertFor('shrinkSoon', team);
        toast(t('alerts.shrinkSoon'));
      },
      Math.max(0, warnIn),
    );
    return () => clearTimeout(id);
  }, [game.nextShrinkAt, game.phase, game.outOfZoneExposeMs, team]);
}
