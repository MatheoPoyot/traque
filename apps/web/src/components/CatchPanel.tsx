import { Hand } from 'lucide-react';
import { useState } from 'react';
import type { GameStateView } from '@traque/shared';
import { useCountdown } from '../hooks/useCountdown';
import { t } from '../i18n';
import { formatCountdown } from '../lib/format';
import { call } from '../net/socket';
import { Avatar } from './Avatar';
import { toast, toastError } from './toast';

/** Une prise en attente, vue par le chasseur qui l'a annoncée. */
function MyPendingCatch({ id, name, expiresAt }: { id: string; name: string; expiresAt: number }) {
  const left = useCountdown(expiresAt);
  return (
    <div className="alert pending-catch" data-testid="pending-catch">
      <span>⏳ {t('catch.waitingConfirm', { name, time: formatCountdown(left) })}</span>
      <button
        className="btn btn-ghost"
        style={{ minHeight: 36, padding: '0 8px', fontSize: '0.95rem' }}
        onClick={async () => {
          const res = await call('catch:cancel', { catchId: id });
          if (!res.ok) toastError(res.error);
        }}
      >
        {t('common.cancel')}
      </button>
    </div>
  );
}

/**
 * Chasseurs : gros bouton « J'ai attrapé… » → liste des fuyards encore en jeu →
 * second appui pour confirmer (évite les erreurs en courant).
 */
export function CatchPanel({ game }: { game: GameStateView }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const byId = new Map(game.players.map((p) => [p.id, p]));
  const pendingTargets = new Set(game.pendingCatches.map((c) => c.targetId));
  const runners = game.players.filter((p) => p.team === 'runner' && p.status === 'active');
  const mine = game.pendingCatches.filter((c) => c.hunterId === game.youId);

  const claim = async (targetId: string) => {
    const res = await call('catch:claim', { targetId });
    setOpen(false);
    setSelected(null);
    if (!res.ok) return toastError(res.error);
    toast(t('catch.sent', { name: byId.get(targetId)?.name ?? '?' }));
  };

  return (
    <>
      <div className="catch-pending-list">
        {mine.map((c) => (
          <MyPendingCatch key={c.id} id={c.id} name={byId.get(c.targetId)?.name ?? '?'} expiresAt={c.expiresAt} />
        ))}
      </div>

      <button className="btn btn-primary btn-block dock-action" onClick={() => setOpen(true)} disabled={game.phase !== 'hunt'}>
        <Hand aria-hidden size={22} strokeWidth={2.25} /> {t('catch.button')}
      </button>

      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('catch.who')}>
            <h2 className="screen-title" style={{ fontSize: '1.6rem' }}>{t('catch.who')}</h2>
            <p className="muted small" style={{ margin: 0 }}>{t('catch.hint')}</p>
            <div className="stack" style={{ gap: 8 }}>
              {runners.length === 0 && <p className="muted">{t('catch.none')}</p>}
              {runners.map((p) =>
                selected === p.id ? (
                  <button key={p.id} className="btn btn-primary btn-block" onClick={() => claim(p.id)}>
                    {t('catch.confirm', { name: p.name })}
                  </button>
                ) : (
                  <button
                    key={p.id}
                    className="player-row movable sheet-row"
                    disabled={pendingTargets.has(p.id)}
                    onClick={() => setSelected(p.id)}
                  >
                    <Avatar avatar={p.avatar} color={p.color} />
                    <span className="player-name" style={{ flex: 1 }}>{p.name}</span>
                    {pendingTargets.has(p.id) && <span className="tag">{t('catch.alreadyPending')}</span>}
                  </button>
                ),
              )}
            </div>
            <button className="btn btn-secondary btn-block" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Fuyard visé par une annonce : confirmer ou contester (sinon validée au bout d'1 min). */
export function CatchPrompt({ game }: { game: GameStateView }) {
  const pending = game.pendingCatches.find((c) => c.targetId === game.youId);
  const left = useCountdown(pending?.expiresAt ?? null);
  const [busy, setBusy] = useState(false);
  if (!pending) return null;
  const hunter = game.players.find((p) => p.id === pending.hunterId);

  const respond = async (accept: boolean) => {
    setBusy(true);
    const res = await call('catch:respond', { catchId: pending.id, accept });
    setBusy(false);
    if (!res.ok) toastError(res.error);
  };

  return (
    <div className="catch-prompt" role="alertdialog" data-testid="catch-prompt">
      {hunter && <Avatar avatar={hunter.avatar} color={hunter.color} large />}
      <h2 className="screen-title">{t('catch.promptTitle', { name: hunter?.name ?? '?' })}</h2>
      <p className="muted">{t('catch.promptAuto', { time: formatCountdown(left) })}</p>
      <div className="stack" style={{ width: '100%' }}>
        <button className="btn btn-primary btn-block" disabled={busy} onClick={() => respond(true)}>
          {t('catch.accept')}
        </button>
        <button className="btn btn-secondary btn-block" disabled={busy} onClick={() => respond(false)}>
          {t('catch.contest')}
        </button>
      </div>
    </div>
  );
}
