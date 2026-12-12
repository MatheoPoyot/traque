import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import type { GameStateView } from '@traque/shared';
import { useGameAlerts } from '../hooks/useGameAlerts';
import { t } from '../i18n';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';
import { EndedView } from './EndedView';
import { InGameView } from './InGameView';
import { LobbyView } from './LobbyView';

/** Composant invisible : vibrations / sons aux moments importants de la partie. */
function GameAlerts({ game }: { game: GameStateView }) {
  useGameAlerts(game);
  return null;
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
  return (
    <>
      <GameAlerts game={game} />
      {game.phase === 'lobby' ? (
        <LobbyView game={game} />
      ) : game.phase === 'ended' ? (
        <EndedView game={game} />
      ) : (
        <InGameView game={game} />
      )}
    </>
  );
}
