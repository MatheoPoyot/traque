import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { LeaderboardPeriod, LeaderboardView } from '@traque/shared';
import { Avatar } from '../components/Avatar';
import { t } from '../i18n';
import { knownGroups } from '../lib/groups';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Classement d'un groupe d'amis : total ou mois en cours, et dernières parties. */
export function LeaderboardScreen() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const sessionReady = useGameStore((s) => s.sessionReady);
  const groups = knownGroups();
  const groupId = params.get('groupe') ?? groups[0]?.id ?? null;
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const [view, setView] = useState<LeaderboardView | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!sessionReady || !groupId) return;
    setError(false);
    let cancelled = false;
    void call('leaderboard:get', { groupId, period }).then((res) => {
      if (cancelled) return;
      if (res.ok) setView(res.data);
      else setError(true);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionReady, groupId, period]);

  return (
    <main className="screen">
      <div className="screen-header">
        <button className="btn btn-icon" onClick={() => navigate('/')} aria-label={t('common.back')}>
          <ChevronLeft aria-hidden size={26} strokeWidth={2.5} />
        </button>
        <h1 className="screen-title">{t('leaderboard.title')}</h1>
      </div>

      {!groupId && <p className="muted">{t('leaderboard.none')}</p>}

      {groups.length > 1 && (
        <select
          className="input"
          aria-label={t('group.choose')}
          value={groupId ?? ''}
          onChange={(e) => setParams({ groupe: e.target.value }, { replace: true })}
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      )}

      {groupId && (
        <>
          {groups.length <= 1 && view && <h2 className="label" style={{ margin: 0 }}>{view.group.name}</h2>}
          <div className="segmented">
            {(['all', 'month'] as const).map((p) => (
              <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}>
                {t(`leaderboard.${p === 'all' ? 'total' : 'month'}`)}
              </button>
            ))}
          </div>

          {error && <p className="alert alert-warn">{t('leaderboard.error')}</p>}

          {view && view.period === period && (
            <>
              <section className="card stack" data-testid="leaderboard" style={{ gap: 6 }}>
                {view.rows.length === 0 && <p className="muted">{t('leaderboard.empty')}</p>}
                {view.rows.map((r, i) => (
                  <div key={i} className={`score-row${r.isYou ? ' score-me' : ''}`}>
                    <span className="score-rank">{i + 1}</span>
                    <Avatar avatar={r.avatar} color={r.color} />
                    <span className="stack" style={{ gap: 0, minWidth: 0 }}>
                      <span className="player-name">
                        {r.name}
                        {r.isYou && <span className="muted"> ({t('leaderboard.you')})</span>}
                      </span>
                      <span className="player-meta">{t('leaderboard.games', { n: r.games, w: r.wins })}</span>
                    </span>
                    <span className="score-total">
                      {r.points} {t('leaderboard.pts')}
                    </span>
                  </div>
                ))}
              </section>

              {view.recent.length > 0 && (
                <section className="stack" style={{ gap: 8 }}>
                  <h2 className="section-title">{t('leaderboard.recent')}</h2>
                  {view.recent.map((g) => (
                    <div key={g.resultId} className="card recent-game">
                      <span className="stack" style={{ gap: 2 }}>
                        <strong>{g.winner === 'hunters' ? t('leaderboard.winnerHunters') : t('leaderboard.winnerRunners')}</strong>
                        <span className="muted small">
                          {dateFormat.format(g.endedAt)}, {t('leaderboard.players', { n: g.playerCount })}
                        </span>
                      </span>
                      {g.youPlayed && g.replayAvailable ? (
                        <button className="btn btn-secondary" onClick={() => navigate(`/replay/${g.resultId}`)}>
                          {t('leaderboard.replay')}
                        </button>
                      ) : (
                        <span className="muted small">
                          {g.youPlayed ? t('leaderboard.replayGone') : t('leaderboard.notPlayed')}
                        </span>
                      )}
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
