import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import type { GameStateView, PlayerScore } from '@traque/shared';
import { Avatar } from '../components/Avatar';
import { toastError } from '../components/toast';
import { APP } from '../config';
import { t } from '../i18n';
import { setCurrentGame } from '../lib/device';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';

/** « survie +5 · jamais attrapé +10 » : d'où viennent les points. */
function breakdown(s: PlayerScore): string {
  const parts: string[] = [];
  for (const key of ['survival', 'neverCaught', 'catches', 'teamBonus'] as const) {
    if (s[key] > 0) parts.push(t(`ended.breakdown.${key}`, { n: s[key] }));
  }
  return parts.join(' · ');
}

/** Écran de fin de manche : vainqueur, classement avec les points, rejouer. */
export function EndedView({ game }: { game: GameStateView }) {
  const navigate = useNavigate();
  const result = game.result;
  const me = game.players.find((p) => p.id === game.youId);
  const isHost = game.hostId === game.youId;
  const byId = new Map(game.players.map((p) => [p.id, p]));
  const color = result?.winner === 'hunters' ? APP.colors.hunter : APP.colors.runner;
  // A gagné : chasseur si les chasseurs gagnent ; fuyard encore libre si les fuyards gagnent.
  const iWon =
    me &&
    ((result?.winner === 'hunters' && me.team === 'hunter') ||
      (result?.winner === 'runners' && me.team === 'runner' && me.status === 'active'));

  const goHome = async () => {
    await call('game:leave', {});
    setCurrentGame(null);
    useGameStore.getState().setGame(null);
    navigate('/', { replace: true });
  };

  const rematch = async () => {
    const res = await call('game:rematch', {});
    if (!res.ok) toastError(res.error);
  };

  /** Comment s'est terminée la manche pour ce joueur (attrapé par qui ?). */
  const fate = (playerId: string): string | null => {
    const c = result?.catches.find((x) => x.runnerId === playerId);
    if (c) return c.by === 'zone' ? t('ended.caughtByZone') : t('ended.caughtBy', { name: byId.get(c.by)?.name ?? '?' });
    const p = byId.get(playerId);
    return p?.team === 'runner' ? t('ended.free') : null;
  };

  return (
    <main className="screen ended" style={{ '--tc': color } as CSSProperties}>
      <div className="ended-hero" style={{ marginTop: 24 }}>
        <p className="label">{t('ended.title')}</p>
        <h1 className="ended-winner" data-testid="winner">
          {result?.winner === 'hunters' ? t('ended.huntersWin') : t('ended.runnersWin')}
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          {result?.reason === 'all_caught' ? t('ended.reasonAllCaught') : t('ended.reasonTime')}
        </p>
        {me && <p className="ended-you">{iWon ? t('ended.youWon') : t('ended.youLost')}</p>}
      </div>

      {result && (
        <section className="stack">
          <h2 className="label" style={{ margin: 0 }}>{t('ended.scores')}</h2>
          <div className="scoreboard" data-testid="scoreboard">
            {result.scores.map((s, i) => {
              const p = byId.get(s.playerId);
              if (!p) return null;
              const teamColor = p.team === 'hunter' ? APP.colors.hunter : APP.colors.runner;
              return (
                <div key={s.playerId} className={`score-row ${p.id === game.youId ? 'score-me' : ''}`}>
                  <span className="score-rank">{i + 1}</span>
                  <Avatar avatar={p.avatar} color={p.color} />
                  <span className="stack" style={{ gap: 0, minWidth: 0 }}>
                    <span className="player-name">
                      {p.name} <span className="team-dot" style={{ '--tc': teamColor, display: 'inline-block', width: 10, height: 10 } as CSSProperties} />
                    </span>
                    <span className="player-meta">{[fate(p.id), breakdown(s)].filter(Boolean).join(' — ')}</span>
                  </span>
                  <span className="score-total">{t('ended.pts', { n: s.total })}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {(game.result?.resultId || game.group) && (
        <div className="row" style={{ gap: 8 }}>
          {game.result?.resultId && (
            <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => navigate(`/replay/${game.result!.resultId}`)}>
              {t('ended.replay')}
            </button>
          )}
          {game.group && (
            <button
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={() => navigate(`/classement?groupe=${game.group!.id}`)}
            >
              {t('ended.leaderboard')}
            </button>
          )}
        </div>
      )}

      <div className="bottom-bar">
        {isHost ? (
          <button className="btn btn-primary btn-block" onClick={rematch}>
            🔁 {t('ended.rematch')}
          </button>
        ) : (
          <p className="muted small" style={{ textAlign: 'center', margin: 0 }}>{t('ended.waitingRematch')}</p>
        )}
        <button className={`btn btn-block ${isHost ? 'btn-secondary' : 'btn-primary'}`} onClick={goHome}>
          {t('ended.home')}
        </button>
      </div>
    </main>
  );
}
