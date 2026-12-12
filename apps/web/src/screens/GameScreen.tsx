import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { t } from '../i18n';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';
import { EndedView } from './EndedView';
import { InGameView } from './InGameView';
import { LobbyView } from './LobbyView';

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
  if (game.phase === 'lobby') return <LobbyView game={game} />;
  if (game.phase === 'ended') return <EndedView game={game} />;
  return <InGameView game={game} />;
}
