import { ArrowLeftRight, ChevronLeft, Pencil, X } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import type { GameStateView, PublicPlayer, Team } from '@traque/shared';
import { AlertSettings } from '../components/AlertSettings';
import { Avatar } from '../components/Avatar';
import { InviteCard } from '../components/InviteCard';
import { SettingsForm, settingsSummary } from '../components/SettingsForm';
import { toastError } from '../components/toast';
import { APP } from '../config';
import { t } from '../i18n';
import { setCurrentGame } from '../lib/device';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';

const TEAM_COLOR: Record<Team, string> = { hunter: APP.colors.hunter, runner: APP.colors.runner };
const other = (team: Team): Team => (team === 'hunter' ? 'runner' : 'hunter');

function PlayerRow({ p, me, canMove, onMove }: { p: PublicPlayer; me: boolean; canMove: boolean; onMove: () => void }) {
  return (
    <button
      type="button"
      className={`player-row ${canMove ? 'movable' : ''}`}
      disabled={!canMove}
      onClick={onMove}
      style={{ opacity: p.connected ? 1 : 0.5 }}
      data-testid={`player-${p.name}`}
    >
      <Avatar avatar={p.avatar} color={p.color} />
      <span className="stack" style={{ gap: 0, flex: 1, minWidth: 0 }}>
        <span className="player-name">
          {p.name} {me && <span className="muted">({t('lobby.you')})</span>}
        </span>
        {!p.connected && <span className="player-meta">{t('lobby.offline')}</span>}
      </span>
      {p.isHost && <span className="tag tag-host">{t('lobby.host')}</span>}
      {!p.isHost && <span className={`tag ${p.ready ? 'tag-ready' : ''}`}>{p.ready ? t('lobby.readyDone') : t('lobby.waiting')}</span>}
      {canMove && <ArrowLeftRight aria-hidden size={20} className="muted" />}
    </button>
  );
}

export function LobbyView({ game }: { game: GameStateView }) {
  const navigate = useNavigate();
  const setGame = useGameStore((s) => s.setGame);
  const [editing, setEditing] = useState(false);
  const me = game.players.find((p) => p.id === game.youId);
  const isHost = game.hostId === game.youId;

  // On envoie l'action au serveur ; c'est lui qui renverra le nouvel état à tout le monde.
  const act = async (promise: ReturnType<typeof call>) => {
    const res = await promise;
    if (!res.ok) toastError(res.error);
  };

  const leave = async () => {
    if (!window.confirm(t('lobby.leaveConfirm'))) return;
    await call('game:leave', {});
    setCurrentGame(null);
    setGame(null);
    navigate('/', { replace: true });
  };

  // Raisons pour lesquelles l'hôte ne peut pas encore lancer.
  const problems: string[] = game.teamProblems.map((p) => t(`lobby.problems.${p}`));
  if (game.players.some((p) => !p.ready)) problems.push(t('lobby.problems.not_ready'));
  if (game.settings.zone.enabled && !game.settings.zone.center) problems.push(t('lobby.problems.zone_missing'));

  const teams: Team[] = ['hunter', 'runner'];

  return (
    <main className="screen">
      <div className="screen-header">
        <button className="btn btn-icon" onClick={leave} aria-label={t('lobby.leave')}>
          <ChevronLeft aria-hidden size={26} strokeWidth={2.5} />
        </button>
        <h1 className="screen-title">{t('lobby.title')}</h1>
      </div>

      {!game.demo && <InviteCard code={game.code} />}

      <div className="teams">
        {teams.map((team) => {
          const members = game.players.filter((p) => p.team === team);
          return (
            <section key={team} className="team-block" style={{ '--tc': TEAM_COLOR[team] } as CSSProperties}>
              <div className="team-block-head">
                <h2>{t(`team.${team}s`)}</h2>
                <span className="spacer" />
                <span className="team-count">{members.length}</span>
              </div>
              {members.length === 0 && (
                <p className="muted small" style={{ padding: '4px 14px 14px', margin: 0 }}>{t('lobby.emptyTeam')}</p>
              )}
              {members.map((p) => (
                <PlayerRow
                  key={p.id}
                  p={p}
                  me={p.id === game.youId}
                  canMove={isHost}
                  onMove={() => act(call('lobby:movePlayer', { playerId: p.id, team: other(p.team) }))}
                />
              ))}
            </section>
          );
        })}
      </div>
      {isHost && <p className="muted small" style={{ margin: 0 }}>{t('lobby.moveHint')}</p>}

      <section className="card stack">
        <div className="row">
          <h2 className="section-title">{t('lobby.settingsTitle')}</h2>
          <span className="spacer" />
          {isHost && (
            <button className="btn btn-ghost" style={{ minHeight: 40 }} onClick={() => setEditing((e) => !e)} aria-label={editing ? t('common.close') : t('lobby.edit')}>
              {editing ? <X aria-hidden size={22} /> : <Pencil aria-hidden size={20} />}
            </button>
          )}
        </div>
        {isHost && editing ? (
          <SettingsForm value={game.settings} onChange={(settings) => act(call('lobby:updateSettings', { settings }))} />
        ) : (
          <p style={{ margin: 0 }}>{settingsSummary(game.settings)}</p>
        )}
      </section>

      {me && <AlertSettings team={me.team} />}

      {isHost && problems.length > 0 && (
        <ul className="problems">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <div className="bottom-bar">
        {me && (
          <button className="btn btn-secondary btn-block" onClick={() => act(call('lobby:setTeam', { team: other(me.team) }))}>
            {t('lobby.switchTo', { team: t(`team.${other(me.team)}s`).toLowerCase() })}
          </button>
        )}
        {isHost ? (
          <button className="btn btn-primary btn-block" disabled={problems.length > 0} onClick={() => act(call('game:start', {}))}>
            {t('lobby.start')}
          </button>
        ) : (
          me && (
            <button
              className={`btn btn-block ${me.ready ? 'btn-ready' : 'btn-primary'}`}
              onClick={() => act(call('lobby:setReady', { ready: !me.ready }))}
            >
              {me.ready ? t('lobby.readyDone') : t('lobby.ready')}
            </button>
          )
        )}
        {!isHost && me?.ready && <p className="muted small" style={{ textAlign: 'center', margin: 0 }}>{t('lobby.waitingHost')}</p>}
      </div>
    </main>
  );
}
