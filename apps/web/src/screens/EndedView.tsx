import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import type { GameStateView } from '@traque/shared';
import { APP } from '../config';
import { t } from '../i18n';
import { setCurrentGame } from '../lib/device';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';

/** Écran de fin de manche (version simple ; points et replay arrivent à l'étape 5). */
export function EndedView({ game }: { game: GameStateView }) {
  const navigate = useNavigate();
  const result = game.result;
  const me = game.players.find((p) => p.id === game.youId);
  const winnerTeam = result?.winner === 'hunters' ? 'hunter' : 'runner';
  const color = winnerTeam === 'hunter' ? APP.colors.hunter : APP.colors.runner;
  const iWon = me && ((result?.winner === 'hunters' && me.team === 'hunter') || (result?.winner === 'runners' && me.team === 'runner' && me.status === 'active'));

  const goHome = async () => {
    await call('game:leave', {});
    setCurrentGame(null);
    useGameStore.getState().setGame(null);
    navigate('/', { replace: true });
  };

  return (
    <main className="screen ended" style={{ '--tc': color } as CSSProperties}>
      <div className="ended-hero">
        <p className="label">{t('ended.title')}</p>
        <h1 className="ended-winner" data-testid="winner">
          {result?.winner === 'hunters' ? t('ended.huntersWin') : t('ended.runnersWin')}
        </h1>
        <p className="muted">{result?.reason === 'all_caught' ? t('ended.reasonAllCaught') : t('ended.reasonTime')}</p>
        {me && <p className="ended-you">{iWon ? t('ended.youWon') : t('ended.youLost')}</p>}
      </div>
      <div className="bottom-bar">
        <button className="btn btn-primary btn-block" onClick={goHome}>
          {t('ended.home')}
        </button>
      </div>
    </main>
  );
}
