import { ChevronLeft } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import type { LatLng, Team } from '@traque/shared';
import { toast, toastError } from '../components/toast';
import { APP } from '../config';
import { t } from '../i18n';
import { setCurrentGame } from '../lib/device';
import { getLocationProvider } from '../location';
import { FALLBACK_CENTER } from '../map/BaseMap';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';

/** Partie de démo contre des bots (jouée par le serveur), autour de ma position. */
export function DemoScreen() {
  const navigate = useNavigate();
  const sessionReady = useGameStore((s) => s.sessionReady);
  const [team, setTeam] = useState<Team>('hunter');
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    let center: LatLng;
    try {
      const fix = await getLocationProvider().getCurrent();
      center = { lat: fix.lat, lng: fix.lng };
    } catch {
      toast(t('demo.noLocation'));
      const [lat, lng] = FALLBACK_CENTER as [number, number];
      center = { lat, lng };
    }
    const res = await call('demo:start', { team, center });
    setBusy(false);
    if (!res.ok) return toastError(res.error);
    useGameStore.getState().setGame(res.data);
    setCurrentGame(res.data.code);
    navigate(`/partie/${res.data.code}`, { replace: true });
  };

  return (
    <main className="screen">
      <div className="screen-header">
        <button className="btn btn-icon" onClick={() => navigate('/')} aria-label={t('common.back')}>
          <ChevronLeft aria-hidden size={26} strokeWidth={2.5} />
        </button>
        <h1 className="screen-title">{t('demo.title')}</h1>
      </div>
      <p style={{ margin: 0 }}>{t('demo.intro')}</p>

      <div className="team-picker" role="radiogroup">
        {(['hunter', 'runner'] as const).map((tm) => (
          <button
            key={tm}
            type="button"
            className="team-option"
            aria-pressed={team === tm}
            style={{ '--tc': APP.colors[tm] } as CSSProperties}
            onClick={() => setTeam(tm)}
          >
            <span className="team-dot" />
            <span className="stack" style={{ gap: 4 }}>
              <span className="team-name">{tm === 'hunter' ? t('demo.asHunter') : t('demo.asRunner')}</span>
              <span className="muted small">{tm === 'hunter' ? t('demo.hunterHint') : t('demo.runnerHint')}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="bottom-bar">
        <button className="btn btn-primary btn-block" disabled={busy || !sessionReady} onClick={start}>
          {busy ? t('demo.locating') : t('demo.start')}
        </button>
      </div>
    </main>
  );
}
