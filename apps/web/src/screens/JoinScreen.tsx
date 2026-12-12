import { ChevronLeft } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { CODE_LENGTH, isValidGameCode, normalizeGameCode, type TeamChoice } from '@traque/shared';
import { TeamPicker } from '../components/TeamPicker';
import { toastError } from '../components/toast';
import { t } from '../i18n';
import { setCurrentGame } from '../lib/device';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';

/** Rejoindre avec un code tapé à la main, ou via un lien d'invitation /j/ABC123. */
export function JoinScreen() {
  const navigate = useNavigate();
  const params = useParams();
  const sessionReady = useGameStore((s) => s.sessionReady);
  const setGame = useGameStore((s) => s.setGame);
  const [code, setCode] = useState(normalizeGameCode(params.code ?? ''));
  const [team, setTeam] = useState<TeamChoice>('random');
  const [busy, setBusy] = useState(false);

  const join = async () => {
    setBusy(true);
    const res = await call('game:join', { code, team });
    setBusy(false);
    if (!res.ok) return toastError(res.error);
    setGame(res.data);
    setCurrentGame(res.data.code);
    navigate(`/partie/${res.data.code}`, { replace: true });
  };

  return (
    <form
      className="screen"
      onSubmit={(e) => {
        e.preventDefault();
        if (isValidGameCode(code)) void join();
      }}
    >
      <div className="screen-header">
        <button type="button" className="btn btn-icon" onClick={() => navigate('/')} aria-label={t('common.back')}>
          <ChevronLeft aria-hidden size={26} strokeWidth={2.5} />
        </button>
        <h1 className="screen-title">{t('join.title')}</h1>
      </div>

      <label className="stack" style={{ gap: 6 }}>
        <span className="label">{t('join.codeLabel')}</span>
        <input
          className="input code-input"
          value={code}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={CODE_LENGTH + 4}
          placeholder="ABC234"
          onChange={(e) => setCode(normalizeGameCode(e.target.value))}
        />
        <span className="muted small">{t('join.codeHint')}</span>
      </label>

      <section className="stack">
        <h2 className="label" style={{ margin: 0 }}>{t('join.chooseTeam')}</h2>
        <TeamPicker value={team} onChange={setTeam} />
      </section>

      <div className="bottom-bar">
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || !sessionReady || !isValidGameCode(code)}>
          {t('join.submit')}
        </button>
      </div>
    </form>
  );
}
