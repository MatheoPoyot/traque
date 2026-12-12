import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import type { GameStateView } from '@traque/shared';
import { t } from '../i18n';
import { formatCountdown } from '../lib/format';
import { call } from '../net/socket';
import { serverNow, useGameStore } from '../store/gameStore';
import { LobbyView } from './LobbyView';

/** Compte à rebours mis à jour plusieurs fois par seconde. */
function useCountdown(endsAt: number | null): number {
  const [left, setLeft] = useState(() => (endsAt ? endsAt - serverNow() : 0));
  useEffect(() => {
    if (!endsAt) return;
    const id = setInterval(() => setLeft(endsAt - serverNow()), 250);
    return () => clearInterval(id);
  }, [endsAt]);
  return left;
}

/** Écran provisoire de début de partie (la carte arrive à l'étape 2). */
function StartedView({ game }: { game: GameStateView }) {
  const me = game.players.find((p) => p.id === game.youId);
  const left = useCountdown(game.phaseEndsAt);
  return (
    <main className="screen" style={{ justifyContent: 'center', textAlign: 'center' }}>
      <h1 className="screen-title">
        {game.phase === 'headstart'
          ? me?.team === 'hunter'
            ? t('game.headstartHunter')
            : t('game.headstartRunner')
          : t('game.started')}
      </h1>
      {game.phaseEndsAt && <div className="countdown">{formatCountdown(left)}</div>}
      <p className="muted">{t('game.comingSoon')}</p>
    </main>
  );
}

/** Page /partie/:code : salle d'attente ou partie, selon la phase. */
export function GameScreen() {
  const { code } = useParams();
  const game = useGameStore((s) => s.game);
  const sessionReady = useGameStore((s) => s.sessionReady);
  const [notFound, setNotFound] = useState(false);

  // Ouverture directe de l'URL (ou rechargement) : on tente de reprendre la partie.
  useEffect(() => {
    if (!sessionReady || !code || game?.code === code) return;
    void call('game:resume', { code }).then((res) => {
      if (res.ok) useGameStore.getState().setGame(res.data);
      else if (res.error === 'game_not_found') setNotFound(true);
    });
  }, [sessionReady, code, game?.code]);

  if (notFound) return <Navigate to={`/j/${code}`} replace />;
  if (!game || game.code !== code) {
    return (
      <main className="screen" style={{ justifyContent: 'center', textAlign: 'center' }}>
        <p className="muted">{t('connection.connecting')}</p>
      </main>
    );
  }
  return game.phase === 'lobby' ? <LobbyView game={game} /> : <StartedView game={game} />;
}
